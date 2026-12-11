import { Router } from "express";
import { InputFile } from "grammy";
import { z } from "zod";
import { createRateLimiter } from "../auth/rateLimitMiddleware.js";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import { resolveCanonicalOrigin } from "../../utils/urlValidation.js";
import type { MetricsService } from "./metricsService.js";
import { saveTempSnapshot } from "./snapshotStore.js";

const logWeightSchema = z.object({
  recordedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  weightKg: z.number().min(25).max(350),
  bodyFatPct: z.number().min(2).max(70).nullable().optional(),
  waistCm: z.number().min(40).max(220).nullable().optional(),
  notes: z.string().max(240).optional(),
});

const shareSnapshotSchema = z.object({
  imageDataUrl: z.string().min(50).max(5_000_000),
  caption: z.string().max(1000).optional(),
});

export function createMetricsRouter(metricsService: MetricsService, getBotFn?: () => any) {
  const router = Router();
  router.use(verifyTelegramAuth);
  const snapshotLimiter = createRateLimiter({
    windowMs: 5 * 60_000,
    max: 25,
    keyBy: "userOrIp",
    message: "Snapshot share limit reached. Please wait a few minutes.",
  });

  router.post("/weight", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = logWeightSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid weight entry", details: parsed.error.issues });
      }
      const metric = await metricsService.logWeight(req.telegramUser, parsed.data);
      res.status(201).json({ success: true, metric });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete("/weight/:id", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const ok = await metricsService.deleteMetric(req.telegramUser.id, String(req.params.id));
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/analytics", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const days = Math.min(90, Math.max(7, parseInt(String(req.query.days || "30"), 10) || 30));
      const analytics = await metricsService.getAnalytics(req.telegramUser, days);
      res.json({ success: true, ...analytics });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/share-snapshot", snapshotLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = shareSnapshotSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid snapshot payload" });
      }
      const match = parsed.data.imageDataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
      const format = match?.[1];
      const base64Body = match?.[2];
      if (!format || !base64Body) {
        return res.status(400).json({ success: false, error: "Unsupported image format" });
      }
      const bot = getBotFn?.();
      if (!bot?.api?.sendPhoto) {
        return res.status(503).json({
          success: false,
          error: "Telegram Bot is not active on this server.",
        });
      }
      const ext = format.toLowerCase() === "png" ? "png" : "jpg";
      const buf = Buffer.from(base64Body, "base64");
      await bot.api.sendPhoto(
        req.telegramUser.id,
        new InputFile(buf, `nibogym-snapshot.${ext}`),
        {
          caption: parsed.data.caption || "🔥 My NiboGym Daily Progress",
        }
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/host-snapshot", snapshotLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = shareSnapshotSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid snapshot payload" });
      }
      const match = parsed.data.imageDataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
      const format = match?.[1];
      const base64Body = match?.[2];
      if (!format || !base64Body) {
        return res.status(400).json({ success: false, error: "Unsupported image format" });
      }
      const ext = format.toLowerCase() === "png" ? "png" : "jpg";
      const mime = ext === "png" ? "image/png" : "image/jpeg";
      const buf = Buffer.from(base64Body, "base64");
      const id = saveTempSnapshot(buf, mime, ext);
      const baseOrigin = resolveCanonicalOrigin(req);
      res.json({
        success: true,
        id,
        downloadUrl: `${baseOrigin}/api/snapshot/${id}`,
        sharePageUrl: `${baseOrigin}/api/snapshot/${id}/view`,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
