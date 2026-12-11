import { Router } from "express";
import { z } from "zod";
import { createRateLimiter } from "../auth/rateLimitMiddleware.js";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import type { NutritionService } from "./nutritionService.js";

const createFoodSchema = z.object({
  name: z.string().min(1).max(100),
  brand: z.string().max(60).optional(),
  servingSize: z.number().positive(),
  servingUnit: z.string().min(1).max(30),
  calories: z.number().min(0).max(5000),
  proteinG: z.number().min(0).max(500),
  carbsG: z.number().min(0).max(500),
  fatG: z.number().min(0).max(500),
});

const createSavedMealSchema = z.object({
  name: z.string().min(1).max(80),
  items: z
    .array(
      z.object({
        foodId: z.string().min(1),
        name: z.string().min(1),
        servings: z.number().positive(),
        calories: z.number().min(0),
        proteinG: z.number().min(0),
        carbsG: z.number().min(0),
        fatG: z.number().min(0),
      })
    )
    .min(1),
});

const logEntrySchema = z.object({
  loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  foodId: z.string().nullable().optional(),
  name: z.string().min(1).max(120),
  servings: z.number().positive().max(100),
  servingLabel: z.string().min(1).max(60),
  calories: z.number().min(0).max(10000),
  proteinG: z.number().min(0).max(1000),
  carbsG: z.number().min(0).max(1000),
  fatG: z.number().min(0).max(1000),
});

const waterSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  deltaMl: z.number().int().min(-3000).max(3000),
});

export function createNutritionRouter(nutritionService: NutritionService) {
  const router = Router();
  router.use(verifyTelegramAuth);
  const foodCreateLimiter = createRateLimiter({
    windowMs: 5 * 60_000,
    max: 30,
    keyBy: "userOrIp",
    message: "Too many custom foods created recently. Please wait a few minutes.",
  });

  router.get("/foods", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const q = typeof req.query.q === "string" ? req.query.q : undefined;
      const external = req.query.external === "true";
      const foods = await nutritionService.searchFoods(req.telegramUser.id, q, external);
      res.json({ success: true, foods });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/barcode/:code", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const food = await nutritionService.lookupBarcode(String(req.params.code));
      if (!food) {
        return res.status(404).json({ success: false, error: "Product not found in Open Food Facts" });
      }
      res.json({ success: true, food });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/foods", foodCreateLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = createFoodSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid food", details: parsed.error.issues });
      }
      const food = await nutritionService.createCustomFood(req.telegramUser.id, {
        ...parsed.data,
        submittedByName: `${req.telegramUser.firstName}${req.telegramUser.lastName ? ` ${req.telegramUser.lastName}` : ""}`,
      });
      res.status(201).json({ success: true, food });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/recent", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const recent = await nutritionService.getRecentFoods(req.telegramUser.id);
      res.json({ success: true, recent });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/meals", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const meals = await nutritionService.listSavedMeals(req.telegramUser.id);
      res.json({ success: true, meals });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/meals", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = createSavedMealSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid saved meal", details: parsed.error.issues });
      }
      const meal = await nutritionService.createSavedMeal(req.telegramUser, parsed.data);
      res.status(201).json({ success: true, meal });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({ success: false, error: err.message, code: err.code });
    }
  });

  router.delete("/meals/:id", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const ok = await nutritionService.deleteSavedMeal(req.telegramUser.id, String(req.params.id));
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/daily", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const date = typeof req.query.date === "string" ? req.query.date : undefined;
      const summary = await nutritionService.getDailySummary(req.telegramUser, date);
      res.json({ success: true, ...summary });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/logs", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = logEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid log entry", details: parsed.error.issues });
      }
      const log = await nutritionService.logFoodEntry(req.telegramUser, parsed.data);
      res.status(201).json({ success: true, log });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete("/logs/:id", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const ok = await nutritionService.deleteFoodEntry(req.telegramUser.id, String(req.params.id));
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/copy-yesterday", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const date = typeof req.body?.date === "string" ? req.body.date : undefined;
      const copied = await nutritionService.copyYesterday(req.telegramUser, date);
      res.json({ success: true, copiedCount: copied.length, logs: copied });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/water", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = waterSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid water update", details: parsed.error.issues });
      }
      const snapshot = await nutritionService.addWater(req.telegramUser, parsed.data.date, parsed.data.deltaMl);
      res.json({ success: true, waterMl: snapshot.waterMl });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
