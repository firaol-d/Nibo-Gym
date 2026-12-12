import { InputFile } from "grammy";
import { env } from "../../config/env.js";
import type { NiboStore } from "../../services/datastore/types.js";
import type { AdCampaign, AdminAnnouncement, PromoCode } from "../../types/domain.js";
import { isSafeHttpUrl } from "../../utils/urlValidation.js";
import { isUserPremiumActive } from "../users/userService.js";

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000; // East African Time (UTC+3, Africa/Addis_Ababa)

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function getEatParts(utcMs = Date.now()) {
  const d = new Date(utcMs + EAT_OFFSET_MS);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const hour = String(d.getUTCHours()).padStart(2, "0");
  const minute = String(d.getUTCMinutes()).padStart(2, "0");
  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${hour}:${minute}`,
    minutesOfDay: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function eatDateTimeToUtcIso(dateStr: string, timeStr = "09:00"): string {
  const [y, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
  const [hh, mm] = timeStr.split(":").map((n) => parseInt(n, 10));
  const utcMs =
    Date.UTC(y || 2026, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0) - EAT_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

export function getDefaultDailyTimes(timesPerDay: number): string[] {
  const n = Math.max(1, Math.min(12, Math.round(timesPerDay)));
  const presets: Record<number, string[]> = {
    1: ["09:00"],
    2: ["09:00", "18:00"],
    3: ["09:00", "13:00", "19:00"],
    4: ["08:00", "12:00", "16:00", "20:00"],
    5: ["08:00", "11:00", "14:00", "17:00", "20:00"],
    6: ["07:00", "10:00", "13:00", "16:00", "19:00", "21:00"],
  };
  if (presets[n]) return [...presets[n]];

  const startMin = 7 * 60;
  const endMin = 21 * 60;
  const step = Math.floor((endMin - startMin) / (n - 1));
  return Array.from({ length: n }, (_, i) => {
    const mins = startMin + i * step;
    const h = String(Math.floor(mins / 60)).padStart(2, "0");
    const m = String(mins % 60).padStart(2, "0");
    return `${h}:${m}`;
  });
}

export function normalizeDailyTimes(timesPerDay: number, provided?: string[]): string[] {
  const n = Math.max(1, Math.min(12, Math.round(timesPerDay)));
  const defaults = getDefaultDailyTimes(n);
  const cleaned = (provided || [])
    .map((t) => t.trim())
    .filter((t) => /^\d{2}:\d{2}$/.test(t));

  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.push(cleaned[i] || defaults[i] || "09:00");
  }
  return Array.from(new Set(out)).sort();
}

export function extractGoogleDriveFileId(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const url = rawUrl.trim();
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch?.[1]) return fileMatch[1];
  const queryMatch = url.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i);
  if (queryMatch?.[1]) return queryMatch[1];
  return null;
}

export function resolveGoogleDriveImageUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl) return undefined;
  const url = rawUrl.trim();
  if (!url) return undefined;

  const driveId = extractGoogleDriveFileId(url);
  if (driveId) {
    return `https://drive.google.com/uc?export=view&id=${driveId}`;
  }
  return url;
}

export class AdService {
  private cronRunning = false;
  private adClickLocks = new Map<string, Promise<unknown>>();

  constructor(
    private store: NiboStore,
    private bot?: any
  ) {}

  private async withAdClickLock<T>(adId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.adClickLocks.get(adId) ?? Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    this.adClickLocks.set(adId, run);
    try {
      return await run;
    } finally {
      if (this.adClickLocks.get(adId) === run) {
        this.adClickLocks.delete(adId);
      }
    }
  }

  private appendClickActor(existingSummary: string | undefined, actorLabel?: string): string {
    const clean = (actorLabel || "").trim();
    if (!clean) return existingSummary || "";
    const parts = (existingSummary || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const idMatch = clean.match(/\[#\d+\]/);
    const dedupeKey = idMatch?.[0] || clean;
    if (parts.some((p) => p.includes(dedupeKey))) {
      return parts.join(", ");
    }
    const next = [clean, ...parts];
    let joined = next.join(", ");
    while (joined.length > 1800 && next.length > 1) {
      next.pop();
      joined = `${next.join(", ")} (+more)`;
    }
    return joined;
  }

  async recordCtaClick(adId: string, actorLabel?: string): Promise<AdCampaign | null> {
    return this.withAdClickLock(adId, async () => {
      const ads = await this.store.listAds();
      const ad = ads.find((a) => a.id === adId);
      if (!ad) return null;
      return this.store.upsertAd({
        ...ad,
        ctaClicks: (ad.ctaClicks ?? 0) + 1,
        ctaClickedBySummary: this.appendClickActor(ad.ctaClickedBySummary, actorLabel),
      });
    });
  }

  setBot(bot: any) {
    this.bot = bot;
  }

  async getActiveBannerAds(hideAds: boolean) {
    if (hideAds) return [];
    const now = Date.now();
    const ads = await this.store.listAds();
    return ads
      .filter((ad) => {
        if (ad.status !== "Active") return false;
        if (ad.placement !== "both" && ad.placement !== "webapp_banner") return false;
        if (ad.expiresAt && new Date(ad.expiresAt).getTime() <= now) return false;
        return true;
      })
      .map((ad) => ({
        id: ad.id,
        title: ad.title,
        adText: ad.adText,
        imageUrl: resolveGoogleDriveImageUrl(ad.imageUrl),
        ctaUrl: ad.ctaUrl,
        expiresAt: ad.expiresAt ?? null,
      }));
  }

  private async fetchImagePayload(url: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    if (!isSafeHttpUrl(url)) return null;
    const driveId = extractGoogleDriveFileId(url);
    const candidates = driveId
      ? [
          `https://drive.google.com/thumbnail?id=${driveId}&sz=w1600`,
          `https://drive.google.com/uc?export=download&id=${driveId}`,
        ]
      : [url];

    for (const candidate of candidates) {
      if (!isSafeHttpUrl(candidate)) continue;
      try {
        const res = await fetch(candidate, { redirect: "follow" });
        const contentType = res.headers.get("content-type") || "";
        if (res.ok && contentType.startsWith("image/")) {
          const arr = await res.arrayBuffer();
          if (arr.byteLength > 256) {
            return {
              buffer: Buffer.from(arr),
              contentType: contentType.split(";")[0]?.trim() || "image/jpeg",
            };
          }
        }
      } catch {
        // try next candidate
      }
    }
    return null;
  }

  private async fetchImageBufferIfNeeded(url: string): Promise<Buffer | null> {
    const payload = await this.fetchImagePayload(url);
    return payload?.buffer ?? null;
  }

  isShowcaseEligible(ad: AdCampaign): boolean {
    if (ad.showcase === false) return false;
    if (ad.status === "Active" || ad.status === "Sent" || ad.status === "Archived") {
      return true;
    }
    return Boolean(
      ad.lastDeployedAt || (ad.totalBroadcastsSent ?? 0) > 0 || (ad.sentSlots?.length ?? 0) > 0
    );
  }

  async getPublicShowcase() {
    const [allAds, allUsers] = await Promise.all([
      this.store.listAds(),
      this.store.listAllUsers(),
    ]);
    const publishedAds = allAds.filter((ad) => this.isShowcaseEligible(ad));
    const totalBlastsSent = publishedAds.reduce(
      (sum, ad) => sum + Math.max(0, ad.totalBroadcastsSent ?? (ad.sentSlots?.length ? 1 : 0)),
      0
    );

    return {
      stats: {
        totalAthletes: allUsers.length,
        campaignsDelivered: publishedAds.length,
        totalBlastsSent,
      },
      botUsername: env.TELEGRAM_BOT_USERNAME || "NiboGymBot",
      ads: publishedAds.map((ad) => ({
        id: ad.id,
        title: ad.title,
        sponsorName: ad.sponsorName || "",
        adText: ad.adText,
        hasImage: Boolean(ad.imageUrl && isSafeHttpUrl(ad.imageUrl)),
        ctaUrl: ad.ctaUrl && isSafeHttpUrl(ad.ctaUrl) ? ad.ctaUrl : "",
        placement: ad.placement,
        status: ad.status,
        startDate: ad.startDate,
        durationDays: ad.durationDays,
        totalBroadcastsSent: ad.totalBroadcastsSent ?? 0,
        ctaClicks: ad.ctaClicks ?? 0,
        lastDeployedAt: ad.lastDeployedAt ?? null,
      })),
    };
  }

  async getShowcaseAdImage(adId: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    const allAds = await this.store.listAds();
    const ad = allAds.find((a) => a.id === adId && this.isShowcaseEligible(a));
    if (!ad || !ad.imageUrl || !isSafeHttpUrl(ad.imageUrl)) return null;
    return this.fetchImagePayload(ad.imageUrl);
  }

  async broadcastAdToUsers(
    ad: AdCampaign
  ): Promise<{ sentCount: number; skippedPremiumCount: number; failedCount: number; lastError?: string }> {
    const users = await this.store.listAllUsers();
    let sentCount = 0;
    let skippedPremiumCount = 0;
    let failedCount = 0;
    let lastError: string | undefined;

    if (!this.bot?.api) {
      return {
        sentCount: 0,
        skippedPremiumCount: 0,
        failedCount: 0,
        lastError: "Telegram Bot API is not initialized.",
      };
    }

    const caption = `📣 <b>${escapeHtml(ad.title)}</b>\n\n${escapeHtml(ad.adText)}`;
    const resolvedImage = resolveGoogleDriveImageUrl(ad.imageUrl);
    const publicBaseUrl =
      env.WEBAPP_URL && env.WEBAPP_URL.startsWith("https://")
        ? env.WEBAPP_URL.replace(/\/+$/, "")
        : null;

    // Pre-download Google Drive image buffer once so Telegram doesn't fail on Drive redirects
    let photoBuffer: Buffer | null = null;
    if (resolvedImage && extractGoogleDriveFileId(ad.imageUrl)) {
      photoBuffer = await this.fetchImageBufferIfNeeded(ad.imageUrl);
    }

    for (const user of users) {
      // Only skip active Premium (Ad-Free) subscribers; Admins receive broadcasts too unless on Premium
      if (isUserPremiumActive(user)) {
        skippedPremiumCount++;
        continue;
      }

      const trackedCtaUrl =
        ad.ctaUrl && isSafeHttpUrl(ad.ctaUrl)
          ? publicBaseUrl
            ? `${publicBaseUrl}/api/ads/go/${encodeURIComponent(ad.id)}?uid=${user.telegramId}`
            : ad.ctaUrl
          : "";
      const replyMarkup = trackedCtaUrl
        ? { inline_keyboard: [[{ text: "🔗 Open Offer", url: trackedCtaUrl }]] }
        : undefined;

      try {
        if (photoBuffer) {
          await this.bot.api.sendPhoto(user.telegramId, new InputFile(photoBuffer, "nibogym-ad.jpg"), {
            caption,
            parse_mode: "HTML",
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          });
        } else if (resolvedImage) {
          await this.bot.api.sendPhoto(user.telegramId, resolvedImage, {
            caption,
            parse_mode: "HTML",
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          });
        } else {
          await this.bot.api.sendMessage(user.telegramId, caption, {
            parse_mode: "HTML",
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          });
        }
        sentCount++;
      } catch (err: any) {
        if (resolvedImage) {
          try {
            await this.bot.api.sendMessage(user.telegramId, caption, {
              parse_mode: "HTML",
              ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
            });
            sentCount++;
            continue;
          } catch (fallbackErr: any) {
            failedCount++;
            lastError = fallbackErr?.message || err?.message;
          }
        } else {
          failedCount++;
          lastError = err?.message;
        }
      }
    }

    return {
      sentCount,
      skippedPremiumCount,
      failedCount,
      ...(lastError ? { lastError } : {}),
    };
  }

  async deployAd(adId: string, slotKey?: string) {
    const ads = await this.store.listAds();
    const ad = ads.find((a) => a.id === adId);
    if (!ad) {
      const err = new Error("Ad campaign not found.");
      (err as any).statusCode = 404;
      throw err;
    }

    let broadcastResult: {
      sentCount: number;
      skippedPremiumCount: number;
      failedCount: number;
      lastError?: string;
    } = { sentCount: 0, skippedPremiumCount: 0, failedCount: 0 };

    if (ad.placement === "both" || ad.placement === "telegram_broadcast") {
      broadcastResult = await this.broadcastAdToUsers(ad);
    }

    const nowIso = new Date().toISOString();
    const nowEat = getEatParts(Date.now());
    const finalSlotKey = slotKey || `manual:${nowEat.dateStr}@${nowEat.timeStr}`;
    const sentSlots = Array.from(new Set([...(ad.sentSlots || []), finalSlotKey]));

    // Stay Active while inside multi-day window so daily slots & web banner keep running until expiresAt
    const expired = ad.expiresAt ? new Date(ad.expiresAt).getTime() <= Date.now() : false;
    const nextStatus: AdCampaign["status"] = expired ? "Sent" : "Active";

    const updated = await this.store.upsertAd({
      ...ad,
      status: nextStatus,
      sentSlots,
      lastDeployedAt: nowIso,
      totalBroadcastsSent: (ad.totalBroadcastsSent ?? 0) + (broadcastResult.sentCount > 0 ? 1 : 0),
    });

    return { ad: updated, ...broadcastResult };
  }

  async processScheduledAds(nowMs = Date.now()) {
    if (this.cronRunning) return;
    this.cronRunning = true;
    try {
      const ads = await this.store.listAds();
      const eatNow = getEatParts(nowMs);

      for (const ad of ads) {
        if (ad.status === "Paused" || ad.status === "Sent" || ad.status === "Archived") continue;

        const startDate = ad.startDate || getEatParts(new Date(ad.scheduledAt).getTime()).dateStr;
        const durationDays = Math.max(1, ad.durationDays || 1);
        const endDate = addDaysToDateStr(startDate, durationDays - 1);
        const expiryMs = ad.expiresAt
          ? new Date(ad.expiresAt).getTime()
          : new Date(eatDateTimeToUtcIso(addDaysToDateStr(endDate, 1), "00:00")).getTime();

        if (nowMs > expiryMs) {
          await this.store.upsertAd({ ...ad, status: "Sent" }).catch(() => {});
          continue;
        }

        if (eatNow.dateStr < startDate || eatNow.dateStr > endDate) {
          continue;
        }

        const dailyTimes =
          ad.dailyTimes && ad.dailyTimes.length > 0
            ? ad.dailyTimes
            : getDefaultDailyTimes(ad.timesPerDay || 1);

        // If web-only banner and first slot reached (or past startDate), activate banner
        const firstSlotMs = new Date(eatDateTimeToUtcIso(startDate, dailyTimes[0] || "09:00")).getTime();
        if (ad.placement === "webapp_banner" && ad.status === "Scheduled" && nowMs >= firstSlotMs) {
          await this.store.upsertAd({ ...ad, status: "Active", lastDeployedAt: new Date(nowMs).toISOString() }).catch(() => {});
          continue;
        }

        const createdMs = new Date(ad.createdAt).getTime();
        let currentAd = ad;
        let activatedBannerToday = false;

        for (const timeSlot of dailyTimes) {
          const slotKey = `${eatNow.dateStr}@${timeSlot}`;
          if ((currentAd.sentSlots || []).includes(slotKey)) continue;

          const slotUtcMs = new Date(eatDateTimeToUtcIso(eatNow.dateStr, timeSlot)).getTime();
          // Fire only if slot time has arrived (nowMs >= slotUtcMs) and wasn't hours before ad creation
          if (slotUtcMs <= nowMs && slotUtcMs >= createdMs - 5 * 60 * 1000) {
            console.log(`📣 Auto-deploying EAT ad slot [${slotKey}]: "${currentAd.title}"`);
            const res = await this.deployAd(currentAd.id, slotKey).catch((err) => {
              console.warn(`⚠️ Failed to auto-deploy ad ${currentAd.id}:`, err.message);
              return null;
            });
            if (res?.ad) {
              currentAd = res.ad;
              activatedBannerToday = true;
            }
          }
        }

        // If placement is 'both' and startDate window already began before any remaining slots, ensure banner goes Active
        if (
          !activatedBannerToday &&
          currentAd.status === "Scheduled" &&
          currentAd.placement === "both" &&
          nowMs >= firstSlotMs
        ) {
          await this.store.upsertAd({ ...currentAd, status: "Active" }).catch(() => {});
        }
      }
    } finally {
      this.cronRunning = false;
    }
  }

  async broadcastPromoToUsers(promo: PromoCode): Promise<{ sentCount: number; totalUsers: number }> {
    const users = await this.store.listAllUsers();
    if (!this.bot?.api?.sendMessage) {
      return { sentCount: 0, totalUsers: users.length };
    }

    const rewardLabel =
      promo.effect === "discount_pct"
        ? `${promo.value}% OFF`
        : `${promo.value} FREE DAY${promo.value === 1 ? "" : "S"}`;
    const planLabel =
      promo.targetPlan === "both"
        ? "Pro or Premium"
        : promo.targetPlan === "premium"
          ? "Premium (Ad-Free)"
          : "Pro";
    const spotsLeft = Math.max(0, promo.maxUses - promo.currentUses);
    const expiryDate = promo.expiresAt.slice(0, 10);

    const html =
      `🎟️ <b>Limited NiboGym Promo Code Drop!</b>\n\n` +
      `Use code: <code>${escapeHtml(promo.code)}</code>\n` +
      `• <b>Reward:</b> ${escapeHtml(rewardLabel)} on <b>${escapeHtml(planLabel)}</b>\n` +
      `• <b>Spots Available:</b> ${spotsLeft} of ${promo.maxUses} athletes only!\n` +
      `• <b>Expires:</b> ${escapeHtml(expiryDate)}\n` +
      (promo.notes ? `• <b>Note:</b> ${escapeHtml(promo.notes)}\n` : "") +
      `\nOpen <b>NiboGym</b> → tap <b>Upgrade</b> → paste <code>${escapeHtml(promo.code)}</code> before spots run out!`;

    let sentCount = 0;
    for (const user of users) {
      try {
        await this.bot.api.sendMessage(user.telegramId, html, { parse_mode: "HTML" });
        sentCount++;
      } catch {
        // user blocked bot
      }
    }

    return { sentCount, totalUsers: users.length };
  }

  async broadcastAnnouncementToAllUsers(
    announcement: AdminAnnouncement
  ): Promise<{ sentCount: number; failedCount: number; totalUsers: number }> {
    const users = await this.store.listAllUsers();
    if (!this.bot?.api?.sendMessage) {
      return { sentCount: 0, failedCount: 0, totalUsers: users.length };
    }

    const cleanTitle = (announcement.title || "").replace(/[📢📣]/g, "").trim();
    const customTitle =
      cleanTitle && cleanTitle.toLowerCase() !== "admin announcement"
        ? `\n<b>${escapeHtml(cleanTitle)}</b>`
        : "";
    const html =
      `📢 <b>Admin Announcement</b> 📣${customTitle}\n\n` +
      `${escapeHtml(announcement.message)}`;
    const replyMarkup =
      announcement.linkUrl && isSafeHttpUrl(announcement.linkUrl)
        ? { inline_keyboard: [[{ text: "🔗 Open Link", url: announcement.linkUrl }]] }
        : undefined;

    let sentCount = 0;
    let failedCount = 0;
    for (const user of users) {
      try {
        await this.bot.api.sendMessage(user.telegramId, html, {
          parse_mode: "HTML",
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        });
        sentCount++;
      } catch {
        failedCount++;
      }
    }

    return { sentCount, failedCount, totalUsers: users.length };
  }
}
