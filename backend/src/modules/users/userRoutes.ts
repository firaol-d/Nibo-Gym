import { Router } from "express";
import { z } from "zod";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import {
  calculateNutritionTargets,
  getUserAccessState,
  isUserProActive,
  type UserService,
} from "./userService.js";

const updateProfileSchema = z.object({
  age: z.number().int().min(13).max(100).optional(),
  sex: z.enum(["male", "female"]).optional(),
  heightCm: z.number().min(100).max(250).optional(),
  currentWeightKg: z.number().min(25).max(350).optional(),
  targetWeightKg: z.number().min(25).max(350).optional(),
  activityLevel: z.enum(["sedentary", "light", "moderate", "active", "very_active"]).optional(),
  goal: z.enum(["cut", "maintain", "bulk"]).optional(),
  units: z.enum(["metric", "imperial"]).optional(),
  calorieTarget: z.number().int().min(1000).max(8000).optional(),
  proteinTargetG: z.number().int().min(20).max(500).optional(),
  carbsTargetG: z.number().int().min(0).max(1000).optional(),
  fatTargetG: z.number().int().min(15).max(400).optional(),
  waterTargetMl: z.number().int().min(500).max(8000).optional(),
  remindersEnabled: z.boolean().optional(),
  recalculateTargets: z.boolean().optional(),
});

export function createUserRouter(userService: UserService) {
  const router = Router();
  router.use(verifyTelegramAuth);

  router.get("/me", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const profile = await userService.getOrCreateUser(req.telegramUser);
      const calculated = calculateNutritionTargets({
        age: profile.age,
        sex: profile.sex,
        heightCm: profile.heightCm,
        weightKg: profile.currentWeightKg,
        activityLevel: profile.activityLevel,
        goal: profile.goal,
      });
      res.json({
        success: true,
        profile,
        isPro: isUserProActive(profile),
        access: getUserAccessState(profile),
        calculated,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.patch("/profile", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid profile data", details: parsed.error.issues });
      }
      // Strip undefined values for exactOptionalPropertyTypes compatibility
      const patch = Object.fromEntries(
        Object.entries(parsed.data).filter(([, v]) => v !== undefined)
      ) as any;
      const profile = await userService.updateProfile(req.telegramUser, patch);
      const calculated = calculateNutritionTargets({
        age: profile.age,
        sex: profile.sex,
        heightCm: profile.heightCm,
        weightKg: profile.currentWeightKg,
        activityLevel: profile.activityLevel,
        goal: profile.goal,
      });
      res.json({
        success: true,
        profile,
        isPro: isUserProActive(profile),
        access: getUserAccessState(profile),
        calculated,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/sync", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      userService.clearCache(req.telegramUser.id);
      const profile = await userService.getOrCreateUser(req.telegramUser);
      res.json({
        success: true,
        profile,
        isPro: isUserProActive(profile),
        access: getUserAccessState(profile),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
