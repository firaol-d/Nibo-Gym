import type { NiboStore } from "../../services/datastore/types.js";
import type { AdCampaign, PromoCode } from "../../types/domain.js";
import { isAdminTelegramId, isUserPremiumActive } from "../users/userService.js";

export function resolveGoogleDriveImageUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl) return undefined;
  const url = rawUrl.trim();
  if (!url) return undefined;

  // Match https://drive.google.com/file/d/<ID>/view...
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${fileMatch[1]}`;
  }

  // Match https://drive.google.com/open?id=<ID> or uc?id=<ID>
  const queryMatch = url.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i);
  if (queryMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${queryMatch[1]}`;
  }

  return url;
}

export class AdService {
  private cronRunning = false;

  constructor(
    private store: NiboStore,
    private bot?: any
  ) {}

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

  async broadcastAdToUsers(ad: AdCampaign): Promise<{ sentCount: number; skippedPremiumCount: number }> {
    const users = await this.store.listAllUsers();
    let sentCount = 0;
    let skippedPremiumCount = 0;

    if (!this.bot?.api) {
      return { sentCount: 0, skippedPremiumCount: 0 };
    }

    const caption = `📣 *${ad.title}*\n\n${ad.adText}`;
    const replyMarkup = ad.ctaUrl
      ? { inline_keyboard: [[{ text: "🔗 Open Offer", url: ad.ctaUrl }]] }
      : undefined;
    const resolvedImage = resolveGoogleDriveImageUrl(ad.imageUrl);

    for (const user of users) {
      // Never send ads to Premium (Ad-Free) members or Admins
      if (isUserPremiumActive(user) || isAdminTelegramId(user.telegramId)) {
        skippedPremiumCount++;
        continue;
      }

      try {
        if (resolvedImage) {
          await this.bot.api.sendPhoto(user.telegramId, resolvedImage, {
            caption,
            parse_mode: "Markdown",
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          });
        } else {
          await this.bot.api.sendMessage(user.telegramId, caption, {
            parse_mode: "Markdown",
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          });
        }
        sentCount++;
      } catch {
        // Fallback if Telegram cannot fetch an external photo URL -> send text with link
        if (resolvedImage) {
          try {
            await this.bot.api.sendMessage(
              user.telegramId,
              `${caption}\n\n🖼️ ${resolvedImage}`,
              {
                parse_mode: "Markdown",
                ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
              }
            );
            sentCount++;
          } catch {
            // user blocked bot or unreachable
          }
        }
      }
    }

    return { sentCount, skippedPremiumCount };
  }

  async deployAd(adId: string) {
    const ads = await this.store.listAds();
    const ad = ads.find((a) => a.id === adId);
    if (!ad) {
      const err = new Error("Ad campaign not found.");
      (err as any).statusCode = 404;
      throw err;
    }

    let broadcastResult = { sentCount: 0, skippedPremiumCount: 0 };
    if (ad.placement === "both" || ad.placement === "telegram_broadcast") {
      broadcastResult = await this.broadcastAdToUsers(ad);
    }

    const nextStatus: AdCampaign["status"] =
      ad.placement === "telegram_broadcast" ? "Sent" : "Active";

    const updated = await this.store.upsertAd({
      ...ad,
      status: nextStatus,
    });

    return { ad: updated, ...broadcastResult };
  }

  async processScheduledAds() {
    if (this.cronRunning) return;
    this.cronRunning = true;
    try {
      const now = Date.now();
      const ads = await this.store.listAds();

      for (const ad of ads) {
        if (ad.status === "Scheduled" && new Date(ad.scheduledAt).getTime() <= now) {
          console.log(`📣 Auto-deploying scheduled ad: "${ad.title}" (${ad.id})`);
          await this.deployAd(ad.id).catch((err) =>
            console.warn(`⚠️ Failed to auto-deploy ad ${ad.id}:`, err.message)
          );
        } else if (
          ad.status === "Active" &&
          ad.expiresAt &&
          new Date(ad.expiresAt).getTime() <= now
        ) {
          await this.store.upsertAd({ ...ad, status: "Sent" }).catch(() => {});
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

    const text =
      `🎟️ *Limited NiboGym Promo Code Drop!*\n\n` +
      `Use code: \`${promo.code}\`\n` +
      `• *Reward:* ${rewardLabel} on *${planLabel}*\n` +
      `• *Spots Available:* ${spotsLeft} of ${promo.maxUses} athletes only!\n` +
      `• *Expires:* ${expiryDate}\n` +
      (promo.notes ? `• *Note:* ${promo.notes}\n` : "") +
      `\nOpen *NiboGym* → tap *Upgrade* → paste \`${promo.code}\` before spots run out!`;

    let sentCount = 0;
    for (const user of users) {
      try {
        await this.bot.api.sendMessage(user.telegramId, text, { parse_mode: "Markdown" });
        sentCount++;
      } catch {
        // user blocked bot
      }
    }

    return { sentCount, totalUsers: users.length };
  }
}
