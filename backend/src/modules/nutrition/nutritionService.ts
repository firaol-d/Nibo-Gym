import * as crypto from "crypto";
import type { NiboStore } from "../../services/datastore/types.js";
import type {
  DailyTargetSnapshot,
  FoodItem,
  MealType,
  NutritionLog,
  SavedMeal,
  SavedMealIngredient,
} from "../../types/domain.js";
import type { TelegramUser } from "../auth/telegramAuth.js";
import { isUserProActive, type UserService } from "../users/userService.js";
import { parseNaturalFoodInput } from "./foodParser.js";
import { lookupOpenFoodFactsBarcode, searchOpenFoodFacts } from "./openFoodFacts.js";

export const FREE_SAVED_MEALS_LIMIT = 2;

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export class NutritionService {
  constructor(private store: NiboStore, private userService: UserService) {}

  private async listAllAvailableFoods(telegramId: number): Promise<FoodItem[]> {
    const [personalAndSeeded, approvedCommunity] = await Promise.all([
      this.store.listFoods(telegramId),
      this.store.listCommunityFoods("Approved").catch(() => []),
    ]);

    const seenNames = new Set(personalAndSeeded.map((f) => f.name.trim().toLowerCase()));
    const publicExtras: FoodItem[] = [];
    for (const cf of approvedCommunity) {
      const key = cf.name.trim().toLowerCase();
      if (!key || seenNames.has(key)) continue;
      seenNames.add(key);
      publicExtras.push({
        id: `cf-${cf.id}`,
        telegramId: null,
        name: cf.name,
        brand: cf.brand || "Community Verified",
        servingSize: cf.servingSize,
        servingUnit: cf.servingUnit,
        calories: cf.calories,
        proteinG: cf.proteinG,
        carbsG: cf.carbsG,
        fatG: cf.fatG,
        isCustom: false,
      });
    }

    return [...personalAndSeeded, ...publicExtras];
  }

  async searchFoods(telegramId: number, query?: string, includeExternal = false): Promise<FoodItem[]> {
    const foods = await this.listAllAvailableFoods(telegramId);
    const localMatches =
      !query || !query.trim()
        ? foods
        : foods.filter(
            (f) =>
              f.name.toLowerCase().includes(query.trim().toLowerCase()) ||
              (f.brand && f.brand.toLowerCase().includes(query.trim().toLowerCase()))
          );

    if (includeExternal && query && query.trim().length >= 2) {
      const external = await searchOpenFoodFacts(query.trim());
      return [...localMatches, ...external];
    }
    return localMatches;
  }

  async lookupBarcode(barcode: string): Promise<FoodItem | null> {
    return lookupOpenFoodFactsBarcode(barcode);
  }

  async logNaturalText(tgUser: TelegramUser, text: string, date = todayIsoDate()) {
    const foods = await this.listAllAvailableFoods(tgUser.id);
    const parsed = parseNaturalFoodInput(text, foods);
    const logged: NutritionLog[] = [];
    for (const item of parsed.items) {
      const entry = await this.logFoodEntry(tgUser, {
        loggedDate: date,
        mealType: parsed.mealType,
        foodId: item.food.id,
        name: item.food.name,
        servings: item.servings,
        servingLabel: item.servingLabel,
        calories: item.calories,
        proteinG: item.proteinG,
        carbsG: item.carbsG,
        fatG: item.fatG,
      });
      logged.push(entry);
    }
    return { mealType: parsed.mealType, logged, unmatched: parsed.unmatched };
  }

  private async recordCommunityReference(entry: {
    name: string;
    brand?: string | undefined;
    submittedByName: string;
    submittedByTelegramId: number;
    servingSize: number;
    servingUnit: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    source: "Custom Food" | "Quick Add";
  }) {
    try {
      const existingRefs = await this.store.listCommunityFoods();
      const duplicate = existingRefs.find(
        (cf) =>
          cf.name.trim().toLowerCase() === entry.name.trim().toLowerCase() &&
          cf.calories === entry.calories &&
          cf.proteinG === entry.proteinG &&
          cf.carbsG === entry.carbsG &&
          cf.fatG === entry.fatG &&
          (cf.status === "Approved" || cf.submittedByTelegramId === entry.submittedByTelegramId)
      );
      if (!duplicate) {
        await this.store.upsertCommunityFood({
          id: `cf_${crypto.randomUUID().slice(0, 8)}`,
          name: entry.name.trim(),
          brand: entry.brand,
          submittedByName: entry.submittedByName,
          submittedByTelegramId: entry.submittedByTelegramId,
          servingSize: entry.servingSize,
          servingUnit: entry.servingUnit,
          calories: entry.calories,
          proteinG: entry.proteinG,
          carbsG: entry.carbsG,
          fatG: entry.fatG,
          source: entry.source,
          status: "Pending Review",
          createdAt: new Date().toISOString(),
        });
      }
    } catch {
      // Never block user's personal food creation/logging if reference log fails
    }
  }

  async createCustomFood(
    telegramId: number,
    input: {
      name: string;
      brand?: string | undefined;
      servingSize: number;
      servingUnit: string;
      calories: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
      submittedByName?: string | undefined;
    }
  ): Promise<FoodItem> {
    const food: FoodItem = {
      id: `food-custom-${crypto.randomUUID().slice(0, 8)}`,
      telegramId,
      name: input.name.trim(),
      brand: input.brand?.trim() || undefined,
      servingSize: input.servingSize,
      servingUnit: input.servingUnit.trim(),
      calories: Math.round(input.calories),
      proteinG: Math.round(input.proteinG * 10) / 10,
      carbsG: Math.round(input.carbsG * 10) / 10,
      fatG: Math.round(input.fatG * 10) / 10,
      isCustom: true,
    };
    const saved = await this.store.createFood(food);

    await this.recordCommunityReference({
      name: saved.name,
      brand: saved.brand,
      submittedByName: input.submittedByName?.trim() || `User ${telegramId}`,
      submittedByTelegramId: telegramId,
      servingSize: saved.servingSize,
      servingUnit: saved.servingUnit,
      calories: saved.calories,
      proteinG: saved.proteinG,
      carbsG: saved.carbsG,
      fatG: saved.fatG,
      source: "Custom Food",
    });

    return saved;
  }

  async listSavedMeals(telegramId: number): Promise<SavedMeal[]> {
    return this.store.listSavedMeals(telegramId);
  }

  async createSavedMeal(
    tgUser: TelegramUser,
    input: { name: string; items: SavedMealIngredient[] }
  ): Promise<SavedMeal> {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const existing = await this.store.listSavedMeals(tgUser.id);
    if (!isUserProActive(profile) && existing.length >= FREE_SAVED_MEALS_LIMIT) {
      const err = new Error(
        `Free plan supports up to ${FREE_SAVED_MEALS_LIMIT} saved meals. Upgrade to NiboGym Pro for unlimited saved meals.`
      );
      (err as any).statusCode = 403;
      (err as any).code = "PRO_REQUIRED";
      throw err;
    }

    const totals = input.items.reduce(
      (acc, item) => ({
        calories: acc.calories + item.calories,
        proteinG: acc.proteinG + item.proteinG,
        carbsG: acc.carbsG + item.carbsG,
        fatG: acc.fatG + item.fatG,
      }),
      { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }
    );

    const meal: SavedMeal = {
      id: `meal-${crypto.randomUUID().slice(0, 8)}`,
      telegramId: tgUser.id,
      name: input.name.trim(),
      items: input.items,
      totalCalories: Math.round(totals.calories),
      totalProteinG: Math.round(totals.proteinG * 10) / 10,
      totalCarbsG: Math.round(totals.carbsG * 10) / 10,
      totalFatG: Math.round(totals.fatG * 10) / 10,
      createdAt: new Date().toISOString(),
    };
    return this.store.createSavedMeal(meal);
  }

  async deleteSavedMeal(telegramId: number, mealId: string): Promise<boolean> {
    return this.store.deleteSavedMeal(telegramId, mealId);
  }

  async getDailySummary(tgUser: TelegramUser, date = todayIsoDate()) {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const logs = await this.store.listNutritionLogs(tgUser.id, date);
    let snapshot = await this.store.getDailySnapshot(tgUser.id, date);

    if (!snapshot) {
      snapshot = {
        id: `snap-${tgUser.id}-${date}`,
        telegramId: tgUser.id,
        loggedDate: date,
        calorieTarget: profile.calorieTarget,
        proteinTargetG: profile.proteinTargetG,
        carbsTargetG: profile.carbsTargetG,
        fatTargetG: profile.fatTargetG,
        waterMl: 0,
      };
    }

    const totals = logs.reduce(
      (acc, l) => ({
        calories: acc.calories + l.calories,
        proteinG: acc.proteinG + l.proteinG,
        carbsG: acc.carbsG + l.carbsG,
        fatG: acc.fatG + l.fatG,
      }),
      { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }
    );

    return {
      date,
      targets: {
        calories: snapshot.calorieTarget,
        proteinG: snapshot.proteinTargetG,
        carbsG: snapshot.carbsTargetG,
        fatG: snapshot.fatTargetG,
        waterMl: profile.waterTargetMl,
      },
      consumed: {
        calories: Math.round(totals.calories),
        proteinG: Math.round(totals.proteinG * 10) / 10,
        carbsG: Math.round(totals.carbsG * 10) / 10,
        fatG: Math.round(totals.fatG * 10) / 10,
        waterMl: snapshot.waterMl,
      },
      logs,
    };
  }

  async getRecentFoods(telegramId: number): Promise<NutritionLog[]> {
    const logs = await this.store.listNutritionLogs(telegramId);
    const seen = new Set<string>();
    const recent: NutritionLog[] = [];
    for (const log of logs) {
      const key = log.name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        recent.push(log);
      }
      if (recent.length >= 12) break;
    }
    return recent;
  }

  async logFoodEntry(
    tgUser: TelegramUser,
    input: {
      loggedDate?: string | undefined;
      mealType: MealType;
      foodId?: string | null | undefined;
      name: string;
      servings: number;
      servingLabel: string;
      calories: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
    }
  ): Promise<NutritionLog> {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const date = input.loggedDate || todayIsoDate();

    // Ensure daily target snapshot exists so future goal changes don't rewrite historical targets
    const existingSnapshot = await this.store.getDailySnapshot(tgUser.id, date);
    if (!existingSnapshot) {
      await this.store.upsertDailySnapshot({
        id: `snap-${tgUser.id}-${date}`,
        telegramId: tgUser.id,
        loggedDate: date,
        calorieTarget: profile.calorieTarget,
        proteinTargetG: profile.proteinTargetG,
        carbsTargetG: profile.carbsTargetG,
        fatTargetG: profile.fatTargetG,
        waterMl: 0,
      });
    }

    const log: NutritionLog = {
      id: `nlog-${crypto.randomUUID().slice(0, 8)}`,
      telegramId: tgUser.id,
      loggedDate: date,
      mealType: input.mealType,
      foodId: input.foodId ?? null,
      name: input.name.trim(),
      servings: input.servings,
      servingLabel: input.servingLabel.trim(),
      calories: Math.round(input.calories),
      proteinG: Math.round(input.proteinG * 10) / 10,
      carbsG: Math.round(input.carbsG * 10) / 10,
      fatG: Math.round(input.fatG * 10) / 10,
      createdAt: new Date().toISOString(),
    };

    const savedLog = await this.store.createNutritionLog(log);

    // Also capture named Quick Add entries with macros into Custom Foods Reference for data collection
    if (
      !input.foodId &&
      log.name.toLowerCase() !== "quick calorie entry" &&
      log.servingLabel.toLowerCase() === "quick add" &&
      log.calories > 0
    ) {
      await this.recordCommunityReference({
        name: log.name,
        submittedByName: `${profile.firstName}${profile.lastName ? ` ${profile.lastName}` : ""}`.trim(),
        submittedByTelegramId: tgUser.id,
        servingSize: 1,
        servingUnit: "serving",
        calories: log.calories,
        proteinG: log.proteinG,
        carbsG: log.carbsG,
        fatG: log.fatG,
        source: "Quick Add",
      });
    }

    return savedLog;
  }

  async deleteFoodEntry(telegramId: number, logId: string): Promise<boolean> {
    return this.store.deleteNutritionLog(telegramId, logId);
  }

  async copyYesterday(tgUser: TelegramUser, targetDate = todayIsoDate()): Promise<NutritionLog[]> {
    const yesterday = shiftIsoDate(targetDate, -1);
    const prevLogs = await this.store.listNutritionLogs(tgUser.id, yesterday);
    if (prevLogs.length === 0) return [];

    const created: NutritionLog[] = [];
    for (const item of prevLogs) {
      const copy = await this.logFoodEntry(tgUser, {
        loggedDate: targetDate,
        mealType: item.mealType,
        foodId: item.foodId,
        name: item.name,
        servings: item.servings,
        servingLabel: item.servingLabel,
        calories: item.calories,
        proteinG: item.proteinG,
        carbsG: item.carbsG,
        fatG: item.fatG,
      });
      created.push(copy);
    }
    return created;
  }

  async addWater(tgUser: TelegramUser, date = todayIsoDate(), deltaMl: number): Promise<DailyTargetSnapshot> {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const existing = await this.store.getDailySnapshot(tgUser.id, date);
    const nextWater = Math.max(0, (existing?.waterMl ?? 0) + deltaMl);

    const snapshot: DailyTargetSnapshot = {
      id: existing?.id ?? `snap-${tgUser.id}-${date}`,
      telegramId: tgUser.id,
      loggedDate: date,
      calorieTarget: existing?.calorieTarget ?? profile.calorieTarget,
      proteinTargetG: existing?.proteinTargetG ?? profile.proteinTargetG,
      carbsTargetG: existing?.carbsTargetG ?? profile.carbsTargetG,
      fatTargetG: existing?.fatTargetG ?? profile.fatTargetG,
      waterMl: nextWater,
    };

    return this.store.upsertDailySnapshot(snapshot);
  }
}
