import { Router } from "express";
import { z } from "zod";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import type { MetricsService } from "./metricsService.js";

const logWeightSchema = z.object({
  recordedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  weightKg: z.number().min(25).max(350),
  bodyFatPct: z.number().min(2).max(70).nullable().optional(),
  waistCm: z.number().min(40).max(220).nullable().optional(),
  notes: z.string().max(240).optional(),
});

export function createMetricsRouter(metricsService: MetricsService) {
  const router = Router();
  router.use(verifyTelegramAuth);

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

  return router;
}
