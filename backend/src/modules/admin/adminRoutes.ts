import * as crypto from "crypto";
import { Router, type NextFunction, type Response } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import type { NiboStore } from "../../services/datastore/types.js";
import type {
  AdCampaign,
  AdminAnnouncement,
  CommunityFoodSubmission,
  PromoCode,
} from "../../types/domain.js";
import {
  addDaysToDateStr,
  eatDateTimeToUtcIso,
  getEatParts,
  normalizeDailyTimes,
  type AdService,
} from "../ads/adService.js";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import { getUserAccessState, isAdminTelegramId } from "../users/userService.js";
import { optionalSafeHttpUrl, requiredSafeHttpUrl } from "../../utils/urlValidation.js";

const optionalUrl = optionalSafeHttpUrl;

const createPromoSchema = z.object({
  code: z.string().trim().min(2).max(40),
  effect: z.enum(["discount_pct", "free_days"]),
  value: z.number().min(1).max(365),
  targetPlan: z.enum(["pro", "premium", "both"]).default("both"),
  maxUses: z.number().int().min(1).max(10000),
  promoterName: z.string().trim().max(80).optional(),
  payoutPerUseEtb: z.number().min(0).max(10000).optional(),
  validDays: z.number().min(1).max(365).optional(),
  expiresAt: z.string().optional(),
  notes: z.string().max(300).optional(),
  broadcastNow: z.boolean().optional(),
});

const patchPromoStatusSchema = z.object({
  active: z.boolean(),
});

const createAdSchema = z.object({
  title: z.string().trim().min(2).max(120),
  sponsorName: z.string().trim().max(80).optional(),
  adText: z.string().trim().min(2).max(2000),
  imageUrl: optionalUrl,
  ctaUrl: requiredSafeHttpUrl,
  contractUrl: optionalUrl,
  placement: z.enum(["both", "webapp_banner", "telegram_broadcast"]).default("both"),
  showcase: z.boolean().optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  durationDays: z.number().int().min(1).max(365).default(3),
  timesPerDay: z.number().int().min(1).max(12).default(1),
  dailyTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).max(12).optional(),
  deployNow: z.boolean().optional(),
});

const patchAdStatusSchema = z.object({
  status: z.enum(["Scheduled", "Active", "Paused", "Sent", "Archived"]),
});

const patchAdShowcaseSchema = z.object({
  showcase: z.boolean(),
});

const createAnnouncementSchema = z.object({
  title: z.string().trim().max(120).optional(),
  message: z.string().trim().min(1, "Announcement message is required").max(1500),
  linkUrl: optionalUrl,
  broadcastTelegram: z.boolean().optional(),
});

const patchAnnouncementStatusSchema = z.object({
  active: z.boolean(),
});

const adminCreateFoodSchema = z.object({
  name: z.string().trim().min(1).max(120),
  brand: z.string().trim().max(80).optional(),
  servingSize: z.number().positive().max(2000).default(100),
  servingUnit: z.string().trim().min(1).max(30).default("g"),
  calories: z.number().min(0).max(5000),
  proteinG: z.number().min(0).max(500),
  carbsG: z.number().min(0).max(500),
  fatG: z.number().min(0).max(500),
});

const patchCommunityFoodSchema = z.object({
  status: z.enum(["Pending Review", "Approved", "Rejected"]),
  name: z.string().trim().min(1).max(120).optional(),
  servingSize: z.number().positive().max(2000).optional(),
  servingUnit: z.string().trim().min(1).max(30).optional(),
  calories: z.number().min(0).max(5000).optional(),
  proteinG: z.number().min(0).max(500).optional(),
  carbsG: z.number().min(0).max(500).optional(),
  fatG: z.number().min(0).max(500).optional(),
});

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.telegramUser) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }
  if (!isAdminTelegramId(req.telegramUser.id)) {
    return res.status(403).json({ success: false, error: "Admin access required." });
  }
  next();
}

export function createAdminRouter(store: NiboStore, adService: AdService) {
  const router = Router();
  router.use(verifyTelegramAuth);
  router.use(requireAdmin);

  router.get("/overview", async (_req, res) => {
    try {
      const [users, promos, ads, communityFoods, announcements] = await Promise.all([
        store.listAllUsers(),
        store.listPromos(),
        store.listAds(),
        store.listCommunityFoods(),
        store.listAnnouncements(),
      ]);

      const stats = {
        totalUsers: users.length,
        proUsers: 0,
        premiumUsers: 0,
        trialUsers: 0,
        lockedUsers: 0,
      };

      for (const u of users) {
        const access = getUserAccessState(u);
        if (access.effectiveTier === "premium") stats.premiumUsers++;
        else if (access.effectiveTier === "pro") stats.proUsers++;
        else if (access.effectiveTier === "trial") stats.trialUsers++;
        else if (access.effectiveTier === "locked") stats.lockedUsers++;
      }

      res.json({
        success: true,
        botUsername: env.TELEGRAM_BOT_USERNAME || "NiboGymBot",
        eatNow: getEatParts(Date.now()),
        stats,
        promos,
        ads,
        communityFoods,
        announcements,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Promo Codes CRUD + Broadcast
  router.get("/promos", async (_req, res) => {
    try {
      const promos = await store.listPromos();
      res.json({ success: true, promos });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/promos", async (req, res) => {
    try {
      const parsed = createPromoSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: "Invalid promo code fields",
          details: parsed.error.issues,
        });
      }

      const d = parsed.data;
      const codeUpper = d.code.trim().toUpperCase();
      const existing = await store.getPromoByCode(codeUpper);
      if (existing) {
        return res.status(409).json({
          success: false,
          error: `Promo code "${codeUpper}" already exists. Delete it first to recreate.`,
        });
      }

      const expiresAt = d.expiresAt
        ? new Date(d.expiresAt).toISOString()
        : new Date(Date.now() + (d.validDays ?? 7) * 86400 * 1000).toISOString();

      const promo: PromoCode = {
        id: `promo_${crypto.randomUUID().slice(0, 8)}`,
        code: codeUpper,
        effect: d.effect,
        value: d.value,
        targetPlan: d.targetPlan,
        maxUses: d.maxUses,
        currentUses: 0,
        promoterName: d.promoterName?.trim() || "",
        payoutPerUseEtb: Math.max(0, d.payoutPerUseEtb ?? 0),
        paidConversions: 0,
        totalOwedEtb: 0,
        usedBySummary: "",
        expiresAt,
        active: true,
        notes: d.notes?.trim() || "",
        createdAt: new Date().toISOString(),
      };

      const saved = await store.upsertPromo(promo);
      let broadcast: { sentCount: number; totalUsers: number } | undefined;
      if (d.broadcastNow) {
        broadcast = await adService.broadcastPromoToUsers(saved);
      }

      res.status(201).json({ success: true, promo: saved, broadcast });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/promos/:id/broadcast", async (req, res) => {
    try {
      const promos = await store.listPromos();
      const promo = promos.find((p) => p.id === req.params.id);
      if (!promo) {
        return res.status(404).json({ success: false, error: "Promo code not found." });
      }
      const result = await adService.broadcastPromoToUsers(promo);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.patch("/promos/:id/status", async (req, res) => {
    try {
      const parsed = patchPromoStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid active boolean" });
      }
      const promos = await store.listPromos();
      const promo = promos.find((p) => p.id === req.params.id);
      if (!promo) {
        return res.status(404).json({ success: false, error: "Promo code not found." });
      }
      const updated = await store.upsertPromo({ ...promo, active: parsed.data.active });
      res.json({ success: true, promo: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete("/promos/:id", async (req, res) => {
    try {
      const deleted = await store.deletePromo(req.params.id);
      if (!deleted) {
        return res.status(404).json({ success: false, error: "Promo code not found." });
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Ads CRUD + EAT Multi-Slot Schedule + Deploy
  router.get("/ads", async (_req, res) => {
    try {
      const ads = await store.listAds();
      res.json({ success: true, eatNow: getEatParts(Date.now()), ads });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/ads", async (req, res) => {
    try {
      const parsed = createAdSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid ad campaign data",
          details: parsed.error.issues,
        });
      }

      const d = parsed.data;
      const nowIso = new Date().toISOString();
      const eatToday = getEatParts(Date.now()).dateStr;
      const startDate = d.startDate || eatToday;
      const durationDays = Math.max(1, d.durationDays);
      const timesPerDay = Math.max(1, d.timesPerDay);
      const dailyTimes = normalizeDailyTimes(timesPerDay, d.dailyTimes);

      const endDate = addDaysToDateStr(startDate, durationDays - 1);
      const scheduledAt = eatDateTimeToUtcIso(startDate, dailyTimes[0] || "09:00");
      const expiresAt = eatDateTimeToUtcIso(addDaysToDateStr(endDate, 1), "00:00");

      const ad: AdCampaign = {
        id: `ad_${crypto.randomUUID().slice(0, 8)}`,
        title: d.title,
        sponsorName: d.sponsorName?.trim() || "",
        adText: d.adText,
        imageUrl: d.imageUrl?.trim() || "",
        ctaUrl: d.ctaUrl?.trim() || "",
        contractUrl: d.contractUrl?.trim() || "",
        placement: d.placement,
        status: d.deployNow ? "Active" : "Scheduled",
        showcase: d.showcase ?? true,
        startDate,
        durationDays,
        timesPerDay,
        dailyTimes,
        sentSlots: [],
        lastDeployedAt: null,
        totalBroadcastsSent: 0,
        ctaClicks: 0,
        ctaClickedBySummary: "",
        scheduledAt,
        expiresAt,
        createdAt: nowIso,
      };

      const saved = await store.upsertAd(ad);
      if (d.deployNow) {
        const deployed = await adService.deployAd(saved.id);
        return res.status(201).json({ success: true, ...deployed });
      }

      // Immediately process in case the first slot falls right now
      await adService.processScheduledAds().catch(() => {});
      const refreshed = (await store.listAds()).find((a) => a.id === saved.id) ?? saved;
      res.status(201).json({ success: true, ad: refreshed });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.patch("/ads/:id/status", async (req, res) => {
    try {
      const parsed = patchAdStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid status" });
      }
      const ads = await store.listAds();
      const ad = ads.find((a) => a.id === req.params.id);
      if (!ad) {
        return res.status(404).json({ success: false, error: "Ad campaign not found." });
      }
      const updated = await store.upsertAd({ ...ad, status: parsed.data.status });
      res.json({ success: true, ad: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.patch("/ads/:id/showcase", async (req, res) => {
    try {
      const parsed = patchAdShowcaseSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid showcase flag" });
      }
      const ads = await store.listAds();
      const ad = ads.find((a) => a.id === req.params.id);
      if (!ad) {
        return res.status(404).json({ success: false, error: "Ad campaign not found." });
      }
      const updated = await store.upsertAd({ ...ad, showcase: parsed.data.showcase });
      res.json({ success: true, ad: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/ads/:id/deploy", async (req, res) => {
    try {
      const id = String(req.params.id || "");
      const result = await adService.deployAd(id);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  });

  router.delete("/ads/:id", async (req, res) => {
    try {
      const deleted = await store.deleteAd(req.params.id);
      if (!deleted) {
        return res.status(404).json({ success: false, error: "Ad campaign not found." });
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Community Custom Foods Reference Catalog (Review / Publish / Add / Delete)
  router.get("/foods", async (_req, res) => {
    try {
      const communityFoods = await store.listCommunityFoods();
      res.json({ success: true, communityFoods });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/foods", async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = adminCreateFoodSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: "Invalid food fields",
          details: parsed.error.issues,
        });
      }
      const d = parsed.data;
      const entry: CommunityFoodSubmission = {
        id: `cf_${crypto.randomUUID().slice(0, 8)}`,
        name: d.name,
        brand: d.brand || undefined,
        submittedByName: `Admin (${req.telegramUser?.firstName || "Owner"})`,
        submittedByTelegramId: req.telegramUser?.id || 0,
        servingSize: d.servingSize,
        servingUnit: d.servingUnit,
        calories: Math.round(d.calories),
        proteinG: Math.round(d.proteinG * 10) / 10,
        carbsG: Math.round(d.carbsG * 10) / 10,
        fatG: Math.round(d.fatG * 10) / 10,
        source: "Admin",
        status: "Approved",
        createdAt: new Date().toISOString(),
      };
      const saved = await store.upsertCommunityFood(entry);
      res.status(201).json({ success: true, food: saved });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.patch("/foods/:id", async (req, res) => {
    try {
      const parsed = patchCommunityFoodSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid food update" });
      }
      const list = await store.listCommunityFoods();
      const existing = list.find((f) => f.id === req.params.id);
      if (!existing) {
        return res.status(404).json({ success: false, error: "Custom food submission not found." });
      }
      const d = parsed.data;
      const updated = await store.upsertCommunityFood({
        ...existing,
        status: d.status,
        name: d.name ?? existing.name,
        servingSize: d.servingSize ?? existing.servingSize,
        servingUnit: d.servingUnit ?? existing.servingUnit,
        calories: d.calories !== undefined ? Math.round(d.calories) : existing.calories,
        proteinG: d.proteinG !== undefined ? Math.round(d.proteinG * 10) / 10 : existing.proteinG,
        carbsG: d.carbsG !== undefined ? Math.round(d.carbsG * 10) / 10 : existing.carbsG,
        fatG: d.fatG !== undefined ? Math.round(d.fatG * 10) / 10 : existing.fatG,
      });
      res.json({ success: true, food: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete("/foods/:id", async (req, res) => {
    try {
      const deleted = await store.deleteCommunityFood(req.params.id);
      if (!deleted) {
        return res.status(404).json({ success: false, error: "Custom food submission not found." });
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Header Admin Announcements (visible to all Free, Trial, Pro, Premium, and Admin users)
  router.get("/announcements", async (_req, res) => {
    try {
      const announcements = await store.listAnnouncements();
      res.json({ success: true, announcements });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/announcements", async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = createAnnouncementSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid announcement payload",
        });
      }
      const d = parsed.data;
      const item: AdminAnnouncement = {
        id: `ann_${crypto.randomUUID().slice(0, 8)}`,
        title: d.title?.trim() || "Admin Announcement",
        message: d.message,
        linkUrl: d.linkUrl?.trim() || undefined,
        active: true,
        postedByName: req.telegramUser?.firstName || "Admin",
        postedByTelegramId: req.telegramUser?.id || 0,
        createdAt: new Date().toISOString(),
      };
      const saved = await store.upsertAnnouncement(item);
      let broadcast: { sentCount: number; failedCount: number; totalUsers: number } | undefined;
      if (d.broadcastTelegram) {
        broadcast = await adService.broadcastAnnouncementToAllUsers(saved);
      }
      res.status(201).json({ success: true, announcement: saved, broadcast });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.patch("/announcements/:id/status", async (req, res) => {
    try {
      const parsed = patchAnnouncementStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid active boolean" });
      }
      const list = await store.listAnnouncements();
      const existing = list.find((a) => a.id === req.params.id);
      if (!existing) {
        return res.status(404).json({ success: false, error: "Announcement not found." });
      }
      const updated = await store.upsertAnnouncement({ ...existing, active: parsed.data.active });
      res.json({ success: true, announcement: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete("/announcements/:id", async (req, res) => {
    try {
      const deleted = await store.deleteAnnouncement(req.params.id);
      if (!deleted) {
        return res.status(404).json({ success: false, error: "Announcement not found." });
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
