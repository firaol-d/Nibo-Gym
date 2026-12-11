import { env } from "../../config/env.js";
import { buildStarterRoutines } from "../../data/seedCatalog.js";
import type { NiboStore } from "../../services/datastore/types.js";
import type {
  ActivityLevel,
  FitnessGoal,
  Sex,
  UnitSystem,
  UserProfile,
} from "../../types/domain.js";
import type { TelegramUser } from "../auth/telegramAuth.js";

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const GOAL_CALORIE_DELTAS: Record<FitnessGoal, number> = {
  cut: -450,
  maintain: 0,
  bulk: 300,
};

export interface CalculatedTargets {
  bmr: number;
  tdee: number;
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  waterTargetMl: number;
}

export function calculateNutritionTargets(params: {
  age: number;
  sex: Sex;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: FitnessGoal;
}): CalculatedTargets {
  const base = 10 * params.weightKg + 6.25 * params.heightCm - 5 * params.age;
  const bmr = Math.round(params.sex === "male" ? base + 5 : base - 161);
  const tdee = Math.round(bmr * ACTIVITY_MULTIPLIERS[params.activityLevel]);
  const calorieTarget = Math.max(1200, tdee + GOAL_CALORIE_DELTAS[params.goal]);

  const proteinMultiplier = params.goal === "cut" ? 2.1 : params.goal === "bulk" ? 1.85 : 1.9;
  const proteinTargetG = Math.round(params.weightKg * proteinMultiplier);
  const fatTargetG = Math.max(40, Math.round((calorieTarget * 0.27) / 9));
  const remainingCalories = Math.max(200, calorieTarget - proteinTargetG * 4 - fatTargetG * 9);
  const carbsTargetG = Math.round(remainingCalories / 4);
  const waterTargetMl = Math.round(Math.max(2000, params.weightKg * 35));

  return {
    bmr,
    tdee,
    calorieTarget,
    proteinTargetG,
    carbsTargetG,
    fatTargetG,
    waterTargetMl,
  };
}

export function parseAdminIds(raw = env.TELEGRAM_ADMIN_CHAT_IDS): number[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n));
}

export function isAdminTelegramId(telegramId: number): boolean {
  return parseAdminIds().includes(telegramId);
}

export function isUserPremiumActive(user: UserProfile): boolean {
  if (user.plan !== "premium") return false;
  if (!user.proExpiresAt) return true;
  return new Date(user.proExpiresAt).getTime() > Date.now();
}

export function isUserProActive(user: UserProfile): boolean {
  if (user.plan !== "pro" && user.plan !== "premium") return false;
  if (!user.proExpiresAt) return true;
  return new Date(user.proExpiresAt).getTime() > Date.now();
}

export interface UserAccessState {
  isAdmin: boolean;
  isPro: boolean;
  isPremium: boolean;
  trialActive: boolean;
  trialExpired: boolean;
  trialDaysLeft: number;
  trialEndsAt: string;
  hasAccess: boolean;
  showAds: boolean;
  effectiveTier: "admin" | "premium" | "pro" | "trial" | "locked";
}

export function getUserAccessState(user: UserProfile): UserAccessState {
  const isAdmin = isAdminTelegramId(user.telegramId);
  const isPremium = isUserPremiumActive(user);
  const isPro = isUserProActive(user);
  const createdMs = new Date(user.createdAt).getTime();
  const baseMs = Number.isFinite(createdMs) && createdMs > 0 ? createdMs : Date.now();
  const trialMs = env.TRIAL_DAYS * 86400 * 1000;
  const trialEndMs = baseMs + trialMs;
  const msLeft = trialEndMs - Date.now();
  const trialActive = !isPro && msLeft > 0;
  const trialDaysLeft = Math.max(0, Math.ceil(msLeft / 86400000));
  const hasAccess = isAdmin || isPro || trialActive;

  return {
    isAdmin,
    isPro,
    isPremium,
    trialActive,
    trialExpired: !hasAccess,
    trialDaysLeft,
    trialEndsAt: new Date(trialEndMs).toISOString(),
    hasAccess,
    showAds: !isAdmin && !isPremium,
    effectiveTier: isAdmin
      ? "admin"
      : isPremium
        ? "premium"
        : isPro
          ? "pro"
          : trialActive
            ? "trial"
            : "locked",
  };
}

export class UserService {
  constructor(private store: NiboStore) {}

  clearCache(telegramId: number) {
    this.store.clearUserCache?.(telegramId);
  }

  async getOrCreateUser(tgUser: TelegramUser): Promise<UserProfile> {
    const existing = await this.store.getUser(tgUser.id);
    if (existing) {
      let current = existing;
      // Keep Telegram identity fresh if user had placeholder name
      if (
        (current.firstName === "Athlete" && tgUser.firstName && tgUser.firstName !== "Athlete") ||
        (!current.username && tgUser.username)
      ) {
        current = await this.store.upsertUser({
          ...current,
          firstName: tgUser.firstName || current.firstName,
          lastName: tgUser.lastName ?? current.lastName,
          username: tgUser.username ?? current.username,
          updatedAt: new Date().toISOString(),
        });
      }
      // Auto-downgrade expired Pro subscriptions cleanly
      if (current.plan === "pro" && !isUserProActive(current)) {
        const downgraded: UserProfile = {
          ...current,
          plan: "free",
          updatedAt: new Date().toISOString(),
        };
        return this.store.upsertUser(downgraded);
      }
      return current;
    }

    const now = new Date().toISOString();
    const defaults = calculateNutritionTargets({
      age: 26,
      sex: "male",
      heightCm: 175,
      weightKg: 75,
      activityLevel: "moderate",
      goal: "maintain",
    });

    const profile: UserProfile = {
      telegramId: tgUser.id,
      firstName: tgUser.firstName || "Athlete",
      lastName: tgUser.lastName,
      username: tgUser.username,
      age: 26,
      sex: "male",
      heightCm: 175,
      currentWeightKg: 75,
      targetWeightKg: 75,
      activityLevel: "moderate",
      goal: "maintain",
      units: "metric",
      calorieTarget: defaults.calorieTarget,
      proteinTargetG: defaults.proteinTargetG,
      carbsTargetG: defaults.carbsTargetG,
      fatTargetG: defaults.fatTargetG,
      waterTargetMl: defaults.waterTargetMl,
      remindersEnabled: true,
      plan: "free",
      proExpiresAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const created = await this.store.upsertUser(profile);

    // Seed starter PPL routines on first login
    const starterRoutines = buildStarterRoutines(tgUser.id);
    for (const routine of starterRoutines) {
      await this.store.saveRoutine(routine);
    }

    return created;
  }

  async updateProfile(
    tgUser: TelegramUser,
    patch: Partial<{
      age: number;
      sex: Sex;
      heightCm: number;
      currentWeightKg: number;
      targetWeightKg: number;
      activityLevel: ActivityLevel;
      goal: FitnessGoal;
      units: UnitSystem;
      calorieTarget: number;
      proteinTargetG: number;
      carbsTargetG: number;
      fatTargetG: number;
      waterTargetMl: number;
      remindersEnabled: boolean;
      recalculateTargets: boolean;
    }>
  ): Promise<UserProfile> {
    const current = await this.getOrCreateUser(tgUser);

    const nextAge = patch.age ?? current.age;
    const nextSex = patch.sex ?? current.sex;
    const nextHeight = patch.heightCm ?? current.heightCm;
    const nextWeight = patch.currentWeightKg ?? current.currentWeightKg;
    const nextActivity = patch.activityLevel ?? current.activityLevel;
    const nextGoal = patch.goal ?? current.goal;

    let targets = {
      calorieTarget: patch.calorieTarget ?? current.calorieTarget,
      proteinTargetG: patch.proteinTargetG ?? current.proteinTargetG,
      carbsTargetG: patch.carbsTargetG ?? current.carbsTargetG,
      fatTargetG: patch.fatTargetG ?? current.fatTargetG,
      waterTargetMl: patch.waterTargetMl ?? current.waterTargetMl,
    };

    if (patch.recalculateTargets) {
      const calc = calculateNutritionTargets({
        age: nextAge,
        sex: nextSex,
        heightCm: nextHeight,
        weightKg: nextWeight,
        activityLevel: nextActivity,
        goal: nextGoal,
      });
      targets = {
        calorieTarget: calc.calorieTarget,
        proteinTargetG: calc.proteinTargetG,
        carbsTargetG: calc.carbsTargetG,
        fatTargetG: calc.fatTargetG,
        waterTargetMl: calc.waterTargetMl,
      };
    }

    const updated: UserProfile = {
      ...current,
      age: nextAge,
      sex: nextSex,
      heightCm: nextHeight,
      currentWeightKg: nextWeight,
      targetWeightKg: patch.targetWeightKg ?? current.targetWeightKg,
      activityLevel: nextActivity,
      goal: nextGoal,
      units: patch.units ?? current.units,
      calorieTarget: targets.calorieTarget,
      proteinTargetG: targets.proteinTargetG,
      carbsTargetG: targets.carbsTargetG,
      fatTargetG: targets.fatTargetG,
      waterTargetMl: targets.waterTargetMl,
      remindersEnabled: patch.remindersEnabled ?? current.remindersEnabled,
      updatedAt: new Date().toISOString(),
    };

    return this.store.upsertUser(updated);
  }

  async setPhoneAndIdentity(tgUser: TelegramUser, phone: string): Promise<UserProfile> {
    const current = await this.getOrCreateUser(tgUser);
    const updated: UserProfile = {
      ...current,
      firstName: tgUser.firstName || current.firstName,
      lastName: tgUser.lastName ?? current.lastName,
      username: tgUser.username ?? current.username,
      phone: phone.trim(),
      updatedAt: new Date().toISOString(),
    };
    return this.store.upsertUser(updated);
  }
}
