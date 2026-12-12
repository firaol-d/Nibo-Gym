import { SEEDED_EXERCISES, SEEDED_FOODS } from "../../data/seedCatalog.js";
import { ResilientNotionClient } from "../../modules/notion/notionClient.js";
import type {
  AdCampaign,
  AdminAnnouncement,
  BodyMetric,
  CommunityFoodSource,
  CommunityFoodStatus,
  CommunityFoodSubmission,
  DailyTargetSnapshot,
  Exercise,
  FoodItem,
  NutritionLog,
  PaidPlanTier,
  PromoCode,
  ProPayment,
  Routine,
  SavedMeal,
  UserProfile,
  WorkoutSession,
} from "../../types/domain.js";
import type { NiboStore } from "./types.js";

export interface NotionDatabaseIds {
  usersDbId: string;
  exercisesDbId: string;
  routinesDbId: string;
  workoutsDbId: string;
  foodsDbId: string;
  nutritionDbId: string;
  metricsDbId: string;
  paymentsDbId: string;
  promosDbId?: string | undefined;
  adsDbId?: string | undefined;
  customFoodsRefDbId?: string | undefined;
  announcementsDbId?: string | undefined;
  parentPageId?: string | undefined;
}

const DEFAULT_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes so manual Notion edits sync quickly

interface CachedEntry<T> {
  fetchedAt: number;
  value: T;
}

function getTitle(prop: any): string {
  return Array.isArray(prop?.title) ? prop.title.map((t: any) => t.plain_text || "").join("") : "";
}

function getText(prop: any): string {
  return Array.isArray(prop?.rich_text) ? prop.rich_text.map((t: any) => t.plain_text || "").join("") : "";
}

function getNum(prop: any, fallback = 0): number {
  return typeof prop?.number === "number" ? prop.number : fallback;
}

function getSelect(prop: any, fallback = ""): string {
  return prop?.select?.name ?? fallback;
}

function getDate(prop: any): string | null {
  return prop?.date?.start ?? null;
}

function getCheckbox(prop: any): boolean {
  return Boolean(prop?.checkbox);
}

function toRichTextChunks(value: string): Array<{ type: "text"; text: { content: string } }> {
  if (!value) return [];
  const chunks: Array<{ type: "text"; text: { content: string } }> = [];
  const chunkSize = 1900;
  for (let i = 0; i < value.length; i += chunkSize) {
    chunks.push({ type: "text", text: { content: value.slice(i, i + chunkSize) } });
  }
  return chunks;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class NotionStore implements NiboStore {
  readonly kind = "notion" as const;
  private notion: ResilientNotionClient;
  private dbs: NotionDatabaseIds;
  private ttlMs: number;

  private userCache = new Map<number, CachedEntry<{ pageId: string; data: UserProfile }>>();
  private routinesCache = new Map<number, CachedEntry<Routine[]>>();
  private sessionsCache = new Map<number, CachedEntry<WorkoutSession[]>>();
  private customExercisesCache = new Map<number, CachedEntry<Exercise[]>>();
  private customFoodsCache = new Map<number, CachedEntry<FoodItem[]>>();
  private savedMealsCache = new Map<number, CachedEntry<SavedMeal[]>>();
  private metricsCache = new Map<number, CachedEntry<BodyMetric[]>>();
  private nutritionCache = new Map<string, CachedEntry<NutritionLog[]>>();
  private snapshotCache = new Map<string, CachedEntry<{ pageId: string; data: DailyTargetSnapshot }>>();
  private promosCache: CachedEntry<PromoCode[]> | null = null;
  private adsCache: CachedEntry<AdCampaign[]> | null = null;
  private communityFoodsCache: CachedEntry<CommunityFoodSubmission[]> | null = null;
  private announcementsCache: CachedEntry<AdminAnnouncement[]> | null = null;
  private fallbackPromos: PromoCode[] = [];
  private fallbackAds: AdCampaign[] = [];
  private fallbackCommunityFoods: CommunityFoodSubmission[] = [];
  private fallbackAnnouncements: AdminAnnouncement[] = [];

  constructor(notion: ResilientNotionClient, dbs: NotionDatabaseIds, ttlMs = DEFAULT_CACHE_TTL_MS) {
    this.notion = notion;
    this.dbs = dbs;
    this.ttlMs = ttlMs;
  }

  private getFresh<K, T>(map: Map<K, CachedEntry<T>>, key: K): T | null {
    const entry = map.get(key);
    if (!entry) return null;
    if (Date.now() - entry.fetchedAt > this.ttlMs) {
      map.delete(key);
      return null;
    }
    return entry.value;
  }

  private setFresh<K, T>(map: Map<K, CachedEntry<T>>, key: K, value: T): T {
    map.set(key, { fetchedAt: Date.now(), value });
    return value;
  }

  clearUserCache(telegramId: number): void {
    this.userCache.delete(telegramId);
    this.routinesCache.delete(telegramId);
    this.sessionsCache.delete(telegramId);
    this.customExercisesCache.delete(telegramId);
    this.customFoodsCache.delete(telegramId);
    this.savedMealsCache.delete(telegramId);
    this.metricsCache.delete(telegramId);
    for (const key of this.nutritionCache.keys()) {
      if (key.startsWith(`${telegramId}:`)) this.nutritionCache.delete(key);
    }
    for (const key of this.snapshotCache.keys()) {
      if (key.startsWith(`${telegramId}:`)) this.snapshotCache.delete(key);
    }
  }

  private mapUserPage(page: any): UserProfile {
    const p = page.properties || {};
    const extra = safeJsonParse<Record<string, any>>(getText(p["Profile JSON"]), {});
    return {
      telegramId: Number(getTitle(p["Telegram ID"])) || 0,
      firstName: getText(p["Name"]) || "Athlete",
      lastName: extra.lastName ?? undefined,
      username: getText(p["Username"]) || undefined,
      phone: p["Phone"]?.phone_number || extra.phone || undefined,
      age: getNum(p["Age"], 26),
      sex: (getSelect(p["Sex"], "male") as UserProfile["sex"]) || "male",
      heightCm: getNum(p["Height (cm)"], 175),
      currentWeightKg: getNum(p["Weight (kg)"], 75),
      targetWeightKg: getNum(p["Target Weight (kg)"], 75),
      activityLevel: (getSelect(p["Activity"], "moderate") as UserProfile["activityLevel"]) || "moderate",
      goal: (getSelect(p["Goal"], "maintain") as UserProfile["goal"]) || "maintain",
      units: (getSelect(p["Units"], "metric") as UserProfile["units"]) || "metric",
      calorieTarget: getNum(p["Calorie Target"], 2400),
      proteinTargetG: getNum(p["Protein Target (g)"], 160),
      carbsTargetG: getNum(p["Carbs Target (g)"], 250),
      fatTargetG: getNum(p["Fat Target (g)"], 75),
      waterTargetMl: getNum(p["Water Target (ml)"], 2500),
      remindersEnabled: getCheckbox(p["Reminders"]),
      plan: (getSelect(p["Plan"], "free") as UserProfile["plan"]) || "free",
      proExpiresAt: getDate(p["Pro Expires At"]),
      activeDiscountPct: typeof extra.activeDiscountPct === "number" ? extra.activeDiscountPct : undefined,
      activePromoCode: typeof extra.activePromoCode === "string" ? extra.activePromoCode : undefined,
      referredByPromoCode:
        typeof extra.referredByPromoCode === "string" ? extra.referredByPromoCode : undefined,
      redeemedPromos: Array.isArray(extra.redeemedPromos) ? extra.redeemedPromos : undefined,
      lastMissedReminderDate:
        typeof extra.lastMissedReminderDate === "string" ? extra.lastMissedReminderDate : undefined,
      createdAt: page.created_time || new Date().toISOString(),
      updatedAt: page.last_edited_time || new Date().toISOString(),
    };
  }

  async getUser(telegramId: number): Promise<UserProfile | null> {
    const cached = this.getFresh(this.userCache, telegramId);
    if (cached) return cached.data;

    const pages = await this.notion.queryAllPages(this.dbs.usersDbId, {
      filter: { property: "Telegram ID", title: { equals: String(telegramId) } },
    });
    if (pages.length === 0) return null;
    const profile = this.mapUserPage(pages[0]);
    this.setFresh(this.userCache, telegramId, { pageId: pages[0].id, data: profile });
    return profile;
  }

  async upsertUser(profile: UserProfile): Promise<UserProfile> {
    const existing =
      this.getFresh(this.userCache, profile.telegramId) ??
      (await this.findUserPage(profile.telegramId));

    const properties: any = {
      "Telegram ID": { title: toRichTextChunks(String(profile.telegramId)) },
      Name: { rich_text: toRichTextChunks(profile.firstName) },
      Username: { rich_text: toRichTextChunks(profile.username || "") },
      Phone: { phone_number: profile.phone || null },
      Goal: { select: { name: profile.goal } },
      Activity: { select: { name: profile.activityLevel } },
      Sex: { select: { name: profile.sex } },
      Age: { number: profile.age },
      "Height (cm)": { number: profile.heightCm },
      "Weight (kg)": { number: profile.currentWeightKg },
      "Target Weight (kg)": { number: profile.targetWeightKg },
      Units: { select: { name: profile.units } },
      "Calorie Target": { number: profile.calorieTarget },
      "Protein Target (g)": { number: profile.proteinTargetG },
      "Carbs Target (g)": { number: profile.carbsTargetG },
      "Fat Target (g)": { number: profile.fatTargetG },
      "Water Target (ml)": { number: profile.waterTargetMl },
      Reminders: { checkbox: profile.remindersEnabled },
      Plan: { select: { name: profile.plan } },
      "Pro Expires At": profile.proExpiresAt ? { date: { start: profile.proExpiresAt } } : { date: null },
      "Profile JSON": {
        rich_text: toRichTextChunks(
          JSON.stringify({
            lastName: profile.lastName ?? null,
            phone: profile.phone ?? null,
            activeDiscountPct: profile.activeDiscountPct ?? null,
            activePromoCode: profile.activePromoCode ?? null,
            referredByPromoCode: profile.referredByPromoCode ?? null,
            redeemedPromos: profile.redeemedPromos ?? null,
            lastMissedReminderDate: profile.lastMissedReminderDate ?? null,
          })
        ),
      },
    };

    if (existing) {
      await this.notion.updatePage({ page_id: existing.pageId, properties });
      this.setFresh(this.userCache, profile.telegramId, { pageId: existing.pageId, data: profile });
    } else {
      const created = await this.notion.createPage({
        parent: { database_id: this.dbs.usersDbId },
        properties,
      });
      this.setFresh(this.userCache, profile.telegramId, { pageId: created.id, data: profile });
    }

    return profile;
  }

  private async findUserPage(telegramId: number): Promise<{ pageId: string; data: UserProfile } | null> {
    const pages = await this.notion.queryAllPages(this.dbs.usersDbId, {
      filter: { property: "Telegram ID", title: { equals: String(telegramId) } },
    });
    if (pages.length === 0) return null;
    const data = this.mapUserPage(pages[0]);
    const entry = { pageId: pages[0].id, data };
    this.setFresh(this.userCache, telegramId, entry);
    return entry;
  }

  async listUsersWithReminders(): Promise<UserProfile[]> {
    const pages = await this.notion.queryAllPages(this.dbs.usersDbId, {
      filter: { property: "Reminders", checkbox: { equals: true } },
    });
    return pages.map((p) => this.mapUserPage(p));
  }

  async listAllUsers(): Promise<UserProfile[]> {
    const pages = await this.notion.queryAllPages(this.dbs.usersDbId, {});
    return pages.map((p) => this.mapUserPage(p));
  }

  async listExercises(telegramId: number): Promise<Exercise[]> {
    let custom = this.getFresh(this.customExercisesCache, telegramId);
    if (!custom) {
      const pages = await this.notion.queryAllPages(this.dbs.exercisesDbId, {
        filter: { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
      });
      custom = pages.map((page: any) => {
        const p = page.properties || {};
        return {
          id: page.id,
          telegramId,
          name: getTitle(p["Name"]) || "Custom Exercise",
          muscleGroup: (getSelect(p["Muscle Group"], "Chest") as Exercise["muscleGroup"]) || "Chest",
          equipment: (getSelect(p["Equipment"], "Barbell") as Exercise["equipment"]) || "Barbell",
          instructions: getText(p["Instructions"]),
          isCustom: true,
        };
      });
      this.setFresh(this.customExercisesCache, telegramId, custom);
    }
    return [...SEEDED_EXERCISES, ...custom];
  }

  async createExercise(exercise: Exercise): Promise<Exercise> {
    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.exercisesDbId },
      properties: {
        Name: { title: toRichTextChunks(exercise.name) },
        "Telegram ID": { rich_text: toRichTextChunks(String(exercise.telegramId ?? "")) },
        "Muscle Group": { select: { name: exercise.muscleGroup } },
        Equipment: { select: { name: exercise.equipment } },
        Instructions: { rich_text: toRichTextChunks(exercise.instructions) },
      },
    });
    const saved: Exercise = { ...exercise, id: created.id };
    if (exercise.telegramId) {
      this.customExercisesCache.delete(exercise.telegramId);
    }
    return saved;
  }

  private async verifyOwnedPage(
    pageId: string,
    expectedDatabaseId: string,
    telegramId: number
  ): Promise<boolean> {
    if (!pageId || !expectedDatabaseId) return false;
    try {
      const page: any = await this.notion.execute((c) => c.pages.retrieve({ page_id: pageId }));
      const parentDb = String(page?.parent?.database_id || "").replace(/-/g, "").toLowerCase();
      const targetDb = expectedDatabaseId.replace(/-/g, "").toLowerCase();
      if (parentDb && parentDb !== targetDb) return false;

      const prop = page?.properties?.["Telegram ID"];
      if (!prop) return false;
      const ownerStr =
        prop.type === "title" ? getTitle(prop).trim() : getText(prop).trim();
      return ownerStr === String(telegramId);
    } catch {
      return false;
    }
  }

  async deleteExercise(telegramId: number, exerciseId: string): Promise<boolean> {
    if (!(await this.verifyOwnedPage(exerciseId, this.dbs.exercisesDbId, telegramId))) {
      return false;
    }
    try {
      await this.notion.updatePage({ page_id: exerciseId, archived: true });
      this.customExercisesCache.delete(telegramId);
      return true;
    } catch {
      return false;
    }
  }

  async listRoutines(telegramId: number): Promise<Routine[]> {
    const cached = this.getFresh(this.routinesCache, telegramId);
    if (cached) return cached;

    const pages = await this.notion.queryAllPages(this.dbs.routinesDbId, {
      filter: { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
    });
    const routines: Routine[] = pages
      .map((page: any) => {
        const p = page.properties || {};
        return {
          id: page.id,
          telegramId,
          name: getTitle(p["Routine Name"]) || "Workout Routine",
          description: getText(p["Description"]),
          exercises: safeJsonParse(getText(p["Exercises JSON"]), []),
          createdAt: page.created_time || new Date().toISOString(),
          updatedAt: getDate(p["Updated At"]) || page.last_edited_time || new Date().toISOString(),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return this.setFresh(this.routinesCache, telegramId, routines);
  }

  async saveRoutine(routine: Routine): Promise<Routine> {
    const userRef = await this.findUserPage(routine.telegramId);
    const properties: any = {
      "Routine Name": { title: toRichTextChunks(routine.name) },
      "Telegram ID": { rich_text: toRichTextChunks(String(routine.telegramId)) },
      Description: { rich_text: toRichTextChunks(routine.description) },
      "Exercises JSON": { rich_text: toRichTextChunks(JSON.stringify(routine.exercises)) },
      "Updated At": { date: { start: routine.updatedAt } },
      ...(userRef ? { User: { relation: [{ id: userRef.pageId }] } } : {}),
    };

    const existingList = await this.listRoutines(routine.telegramId);
    const matchesPageId = existingList.some((r) => r.id === routine.id);

    let savedId = routine.id;
    if (matchesPageId) {
      await this.notion.updatePage({ page_id: routine.id, properties });
    } else {
      const created = await this.notion.createPage({
        parent: { database_id: this.dbs.routinesDbId },
        properties,
      });
      savedId = created.id;
    }

    this.routinesCache.delete(routine.telegramId);
    return { ...routine, id: savedId };
  }

  async deleteRoutine(telegramId: number, routineId: string): Promise<boolean> {
    if (!(await this.verifyOwnedPage(routineId, this.dbs.routinesDbId, telegramId))) {
      return false;
    }
    try {
      await this.notion.updatePage({ page_id: routineId, archived: true });
      this.routinesCache.delete(telegramId);
      return true;
    } catch {
      return false;
    }
  }

  async listSessions(telegramId: number, limit = 50): Promise<WorkoutSession[]> {
    let sessions = this.getFresh(this.sessionsCache, telegramId);
    if (!sessions) {
      const pages = await this.notion.queryAllPages(this.dbs.workoutsDbId, {
        filter: { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
        sorts: [{ property: "Started At", direction: "descending" }],
      });
      sessions = pages.map((page: any) => {
        const p = page.properties || {};
        return {
          id: page.id,
          telegramId,
          routineId: getText(p["Routine ID"]) || null,
          name: getTitle(p["Session Title"]) || "Workout Session",
          startedAt: getDate(p["Started At"]) || page.created_time,
          endedAt: getDate(p["Ended At"]) || page.last_edited_time,
          durationSeconds: getNum(p["Duration (sec)"], 0),
          notes: getText(p["Notes"]),
          totalVolumeKg: getNum(p["Total Volume (kg)"], 0),
          prsAchieved: getNum(p["PRs Achieved"], 0),
          exercises: safeJsonParse(getText(p["Exercises JSON"]), []),
        };
      });
      this.setFresh(this.sessionsCache, telegramId, sessions);
    }
    return sessions.slice(0, limit);
  }

  async createSession(session: WorkoutSession): Promise<WorkoutSession> {
    const userRef = await this.findUserPage(session.telegramId);
    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.workoutsDbId },
      properties: {
        "Session Title": { title: toRichTextChunks(session.name) },
        "Telegram ID": { rich_text: toRichTextChunks(String(session.telegramId)) },
        "Routine ID": { rich_text: toRichTextChunks(session.routineId || "") },
        "Started At": { date: { start: session.startedAt } },
        "Ended At": { date: { start: session.endedAt } },
        "Duration (sec)": { number: session.durationSeconds },
        "Total Volume (kg)": { number: session.totalVolumeKg },
        "PRs Achieved": { number: session.prsAchieved },
        Notes: { rich_text: toRichTextChunks(session.notes) },
        "Exercises JSON": { rich_text: toRichTextChunks(JSON.stringify(session.exercises)) },
        ...(userRef ? { User: { relation: [{ id: userRef.pageId }] } } : {}),
      },
    });
    this.sessionsCache.delete(session.telegramId);
    return { ...session, id: created.id };
  }

  async deleteSession(telegramId: number, sessionId: string): Promise<boolean> {
    if (!(await this.verifyOwnedPage(sessionId, this.dbs.workoutsDbId, telegramId))) {
      return false;
    }
    try {
      await this.notion.updatePage({ page_id: sessionId, archived: true });
      this.sessionsCache.delete(telegramId);
      return true;
    } catch {
      return false;
    }
  }

  async listFoods(telegramId: number): Promise<FoodItem[]> {
    let custom = this.getFresh(this.customFoodsCache, telegramId);
    if (!custom) {
      const pages = await this.notion.queryAllPages(this.dbs.foodsDbId, {
        filter: {
          and: [
            { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
            { property: "Item Type", select: { equals: "Food" } },
          ],
        },
      });
      custom = pages.map((page: any) => {
        const p = page.properties || {};
        return {
          id: page.id,
          telegramId,
          name: getTitle(p["Name"]) || "Custom Food",
          servingSize: getNum(p["Serving Size"], 100),
          servingUnit: getText(p["Serving Unit"]) || "g",
          calories: getNum(p["Calories"], 0),
          proteinG: getNum(p["Protein (g)"], 0),
          carbsG: getNum(p["Carbs (g)"], 0),
          fatG: getNum(p["Fat (g)"], 0),
          isCustom: true,
        };
      });
      this.setFresh(this.customFoodsCache, telegramId, custom);
    }
    return [...custom, ...SEEDED_FOODS];
  }

  async createFood(food: FoodItem): Promise<FoodItem> {
    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.foodsDbId },
      properties: {
        Name: { title: toRichTextChunks(food.name) },
        "Telegram ID": { rich_text: toRichTextChunks(String(food.telegramId ?? "")) },
        "Item Type": { select: { name: "Food" } },
        "Serving Size": { number: food.servingSize },
        "Serving Unit": { rich_text: toRichTextChunks(food.servingUnit) },
        Calories: { number: food.calories },
        "Protein (g)": { number: food.proteinG },
        "Carbs (g)": { number: food.carbsG },
        "Fat (g)": { number: food.fatG },
      },
    });
    if (food.telegramId) this.customFoodsCache.delete(food.telegramId);
    return { ...food, id: created.id };
  }

  async deleteFood(telegramId: number, foodId: string): Promise<boolean> {
    if (!(await this.verifyOwnedPage(foodId, this.dbs.foodsDbId, telegramId))) {
      return false;
    }
    try {
      await this.notion.updatePage({ page_id: foodId, archived: true });
      this.customFoodsCache.delete(telegramId);
      return true;
    } catch {
      return false;
    }
  }

  async listSavedMeals(telegramId: number): Promise<SavedMeal[]> {
    const cached = this.getFresh(this.savedMealsCache, telegramId);
    if (cached) return cached;

    const pages = await this.notion.queryAllPages(this.dbs.foodsDbId, {
      filter: {
        and: [
          { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
          { property: "Item Type", select: { equals: "Saved Meal" } },
        ],
      },
    });
    const meals: SavedMeal[] = pages.map((page: any) => {
      const p = page.properties || {};
      return {
        id: page.id,
        telegramId,
        name: getTitle(p["Name"]) || "Saved Meal",
        items: safeJsonParse(getText(p["Items JSON"]), []),
        totalCalories: getNum(p["Calories"], 0),
        totalProteinG: getNum(p["Protein (g)"], 0),
        totalCarbsG: getNum(p["Carbs (g)"], 0),
        totalFatG: getNum(p["Fat (g)"], 0),
        createdAt: page.created_time || new Date().toISOString(),
      };
    });
    return this.setFresh(this.savedMealsCache, telegramId, meals);
  }

  async createSavedMeal(meal: SavedMeal): Promise<SavedMeal> {
    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.foodsDbId },
      properties: {
        Name: { title: toRichTextChunks(meal.name) },
        "Telegram ID": { rich_text: toRichTextChunks(String(meal.telegramId)) },
        "Item Type": { select: { name: "Saved Meal" } },
        "Serving Size": { number: 1 },
        "Serving Unit": { rich_text: toRichTextChunks("meal") },
        Calories: { number: meal.totalCalories },
        "Protein (g)": { number: meal.totalProteinG },
        "Carbs (g)": { number: meal.totalCarbsG },
        "Fat (g)": { number: meal.totalFatG },
        "Items JSON": { rich_text: toRichTextChunks(JSON.stringify(meal.items)) },
      },
    });
    this.savedMealsCache.delete(meal.telegramId);
    return { ...meal, id: created.id };
  }

  async deleteSavedMeal(telegramId: number, mealId: string): Promise<boolean> {
    if (!(await this.verifyOwnedPage(mealId, this.dbs.foodsDbId, telegramId))) {
      return false;
    }
    try {
      await this.notion.updatePage({ page_id: mealId, archived: true });
      this.savedMealsCache.delete(telegramId);
      return true;
    } catch {
      return false;
    }
  }

  private mapNutritionPage(page: any, telegramId: number): NutritionLog {
    const p = page.properties || {};
    return {
      id: page.id,
      telegramId,
      loggedDate: getDate(p["Logged Date"]) || new Date().toISOString().slice(0, 10),
      mealType: (getSelect(p["Meal Type"], "snack") as NutritionLog["mealType"]) || "snack",
      foodId: getText(p["Food ID"]) || null,
      name: getTitle(p["Food Name"]) || "Food",
      servings: getNum(p["Servings"], 1),
      servingLabel: getText(p["Serving Label"]) || "1 serving",
      calories: getNum(p["Calories"], 0),
      proteinG: getNum(p["Protein (g)"], 0),
      carbsG: getNum(p["Carbs (g)"], 0),
      fatG: getNum(p["Fat (g)"], 0),
      createdAt: page.created_time || new Date().toISOString(),
    };
  }

  async listNutritionLogs(telegramId: number, date?: string): Promise<NutritionLog[]> {
    if (date) {
      const key = `${telegramId}:${date}`;
      const cached = this.getFresh(this.nutritionCache, key);
      if (cached) return cached;

      const pages = await this.notion.queryAllPages(this.dbs.nutritionDbId, {
        filter: {
          and: [
            { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
            { property: "Entry Type", select: { equals: "Food" } },
            { property: "Logged Date", date: { equals: date } },
          ],
        },
      });
      const logs = pages.map((pg) => this.mapNutritionPage(pg, telegramId));
      return this.setFresh(this.nutritionCache, key, logs);
    }

    const pages = await this.notion.queryAllPages(this.dbs.nutritionDbId, {
      filter: {
        and: [
          { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
          { property: "Entry Type", select: { equals: "Food" } },
        ],
      },
      sorts: [{ property: "Logged Date", direction: "descending" }],
    });
    return pages.map((pg) => this.mapNutritionPage(pg, telegramId));
  }

  async listNutritionLogsRange(
    telegramId: number,
    fromDate: string,
    toDate: string
  ): Promise<NutritionLog[]> {
    const pages = await this.notion.queryAllPages(this.dbs.nutritionDbId, {
      filter: {
        and: [
          { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
          { property: "Entry Type", select: { equals: "Food" } },
          { property: "Logged Date", date: { on_or_after: fromDate } },
          { property: "Logged Date", date: { on_or_before: toDate } },
        ],
      },
      sorts: [{ property: "Logged Date", direction: "ascending" }],
    });
    return pages.map((pg) => this.mapNutritionPage(pg, telegramId));
  }

  async createNutritionLog(log: NutritionLog): Promise<NutritionLog> {
    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.nutritionDbId },
      properties: {
        "Food Name": { title: toRichTextChunks(log.name) },
        "Telegram ID": { rich_text: toRichTextChunks(String(log.telegramId)) },
        "Entry Type": { select: { name: "Food" } },
        "Logged Date": { date: { start: log.loggedDate } },
        "Meal Type": { select: { name: log.mealType } },
        "Food ID": { rich_text: toRichTextChunks(log.foodId || "") },
        Servings: { number: log.servings },
        "Serving Label": { rich_text: toRichTextChunks(log.servingLabel) },
        Calories: { number: log.calories },
        "Protein (g)": { number: log.proteinG },
        "Carbs (g)": { number: log.carbsG },
        "Fat (g)": { number: log.fatG },
      },
    });
    this.nutritionCache.delete(`${log.telegramId}:${log.loggedDate}`);
    return { ...log, id: created.id };
  }

  async deleteNutritionLog(telegramId: number, logId: string): Promise<boolean> {
    if (!(await this.verifyOwnedPage(logId, this.dbs.nutritionDbId, telegramId))) {
      return false;
    }
    try {
      await this.notion.updatePage({ page_id: logId, archived: true });
      for (const key of this.nutritionCache.keys()) {
        if (key.startsWith(`${telegramId}:`)) this.nutritionCache.delete(key);
      }
      return true;
    } catch {
      return false;
    }
  }

  async getDailySnapshot(
    telegramId: number,
    date: string
  ): Promise<DailyTargetSnapshot | null> {
    const key = `${telegramId}:${date}`;
    const cached = this.getFresh(this.snapshotCache, key);
    if (cached) return cached.data;

    const pages = await this.notion.queryAllPages(this.dbs.nutritionDbId, {
      filter: {
        and: [
          { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
          { property: "Entry Type", select: { equals: "Daily Snapshot" } },
          { property: "Logged Date", date: { equals: date } },
        ],
      },
    });
    if (pages.length === 0) return null;
    const page = pages[0];
    const p = page.properties || {};
    const snapshot: DailyTargetSnapshot = {
      id: page.id,
      telegramId,
      loggedDate: date,
      calorieTarget: getNum(p["Calories"], 2400),
      proteinTargetG: getNum(p["Protein (g)"], 160),
      carbsTargetG: getNum(p["Carbs (g)"], 250),
      fatTargetG: getNum(p["Fat (g)"], 75),
      waterMl: getNum(p["Water (ml)"], 0),
    };
    this.setFresh(this.snapshotCache, key, { pageId: page.id, data: snapshot });
    return snapshot;
  }

  async upsertDailySnapshot(
    snapshot: DailyTargetSnapshot
  ): Promise<DailyTargetSnapshot> {
    const key = `${snapshot.telegramId}:${snapshot.loggedDate}`;
    let existing = this.getFresh(this.snapshotCache, key);
    if (!existing) {
      await this.getDailySnapshot(snapshot.telegramId, snapshot.loggedDate);
      existing = this.getFresh(this.snapshotCache, key);
    }

    const properties: any = {
      "Food Name": { title: toRichTextChunks(`Daily Targets · ${snapshot.loggedDate}`) },
      "Telegram ID": { rich_text: toRichTextChunks(String(snapshot.telegramId)) },
      "Entry Type": { select: { name: "Daily Snapshot" } },
      "Logged Date": { date: { start: snapshot.loggedDate } },
      "Meal Type": { select: { name: "snapshot" } },
      Calories: { number: snapshot.calorieTarget },
      "Protein (g)": { number: snapshot.proteinTargetG },
      "Carbs (g)": { number: snapshot.carbsTargetG },
      "Fat (g)": { number: snapshot.fatTargetG },
      "Water (ml)": { number: snapshot.waterMl },
    };

    if (existing) {
      await this.notion.updatePage({ page_id: existing.pageId, properties });
      const updated = { ...snapshot, id: existing.pageId };
      this.setFresh(this.snapshotCache, key, { pageId: existing.pageId, data: updated });
      return updated;
    }

    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.nutritionDbId },
      properties,
    });
    const saved = { ...snapshot, id: created.id };
    this.setFresh(this.snapshotCache, key, { pageId: created.id, data: saved });
    return saved;
  }

  async listBodyMetrics(telegramId: number, limit = 120): Promise<BodyMetric[]> {
    let metrics = this.getFresh(this.metricsCache, telegramId);
    if (!metrics) {
      const pages = await this.notion.queryAllPages(this.dbs.metricsDbId, {
        filter: { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
        sorts: [{ property: "Recorded Date", direction: "descending" }],
      });
      metrics = pages.map((page: any) => {
        const p = page.properties || {};
        return {
          id: page.id,
          telegramId,
          recordedDate: getDate(p["Recorded Date"]) || new Date().toISOString().slice(0, 10),
          weightKg: getNum(p["Weight (kg)"], 75),
          bodyFatPct: typeof p["Body Fat (%)"]?.number === "number" ? p["Body Fat (%)"].number : null,
          waistCm: typeof p["Waist (cm)"]?.number === "number" ? p["Waist (cm)"].number : null,
          notes: getText(p["Notes"]) || "",
          createdAt: page.created_time || new Date().toISOString(),
        };
      });
      this.setFresh(this.metricsCache, telegramId, metrics);
    }
    return metrics.slice(0, limit);
  }

  async createBodyMetric(metric: BodyMetric): Promise<BodyMetric> {
    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.metricsDbId },
      properties: {
        "Entry Title": { title: toRichTextChunks(`${metric.weightKg} kg · ${metric.recordedDate}`) },
        "Telegram ID": { rich_text: toRichTextChunks(String(metric.telegramId)) },
        "Recorded Date": { date: { start: metric.recordedDate } },
        "Weight (kg)": { number: metric.weightKg },
        "Body Fat (%)": { number: metric.bodyFatPct ?? null },
        "Waist (cm)": { number: metric.waistCm ?? null },
        Notes: { rich_text: toRichTextChunks(metric.notes || "") },
      },
    });
    this.metricsCache.delete(metric.telegramId);
    return { ...metric, id: created.id };
  }

  async deleteBodyMetric(telegramId: number, metricId: string): Promise<boolean> {
    if (!(await this.verifyOwnedPage(metricId, this.dbs.metricsDbId, telegramId))) {
      return false;
    }
    try {
      await this.notion.updatePage({ page_id: metricId, archived: true });
      this.metricsCache.delete(telegramId);
      return true;
    } catch {
      return false;
    }
  }

  private mapPaymentPage(page: any): ProPayment {
    const p = page.properties || {};
    return {
      id: page.id,
      telegramId: Number(getText(p["Telegram ID"])) || 0,
      plan: (getSelect(p["Plan"], "pro") as PaidPlanTier) || "pro",
      provider: (getSelect(p["Provider"], "telegram_stars") as ProPayment["provider"]) || "telegram_stars",
      amount: getText(p["Amount"]) || "0",
      currency: getText(p["Currency"]) || "XTR",
      status: (getSelect(p["Status"], "pending") as ProPayment["status"]) || "pending",
      reference: getText(p["Reference"]),
      promoCode: getText(p["Promo Code"]) || undefined,
      proofUrl: p["Proof URL"]?.url || "",
      createdAt: getDate(p["Created At"]) || page.created_time,
      resolvedAt: getDate(p["Resolved At"]),
    };
  }

  async listPayments(telegramId: number): Promise<ProPayment[]> {
    const pages = await this.notion.queryAllPages(this.dbs.paymentsDbId, {
      filter: { property: "Telegram ID", rich_text: { equals: String(telegramId) } },
    });
    return pages.map((pg) => this.mapPaymentPage(pg));
  }

  async getPayment(paymentId: string): Promise<ProPayment | null> {
    try {
      const page: any = await this.notion.execute((c) => c.pages.retrieve({ page_id: paymentId }));
      return this.mapPaymentPage(page);
    } catch {
      return null;
    }
  }

  async findPaymentByReference(reference: string): Promise<ProPayment | null> {
    const clean = reference.trim();
    if (!clean) return null;
    const candidates = Array.from(new Set([clean, clean.toUpperCase(), clean.toLowerCase()]));
    for (const ref of candidates) {
      const pages = await this.notion.queryAllPages(this.dbs.paymentsDbId, {
        filter: {
          and: [
            { property: "Reference", rich_text: { equals: ref } },
            { property: "Status", select: { equals: "approved" } },
          ],
        },
      });
      if (pages.length > 0) return this.mapPaymentPage(pages[0]);
    }
    return null;
  }

  async createPayment(payment: ProPayment): Promise<ProPayment> {
    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.paymentsDbId },
      properties: {
        "Payment ID": { title: toRichTextChunks(payment.id) },
        "Telegram ID": { rich_text: toRichTextChunks(String(payment.telegramId)) },
        Plan: { select: { name: payment.plan || "pro" } },
        Provider: { select: { name: payment.provider } },
        Amount: { rich_text: toRichTextChunks(payment.amount) },
        Currency: { rich_text: toRichTextChunks(payment.currency) },
        Status: { select: { name: payment.status } },
        Reference: { rich_text: toRichTextChunks(payment.reference) },
        "Promo Code": { rich_text: toRichTextChunks(payment.promoCode || "") },
        "Proof URL": { url: payment.proofUrl || null },
        "Created At": { date: { start: payment.createdAt } },
        "Resolved At": payment.resolvedAt ? { date: { start: payment.resolvedAt } } : { date: null },
      },
    });
    return { ...payment, id: created.id };
  }

  async updatePayment(payment: ProPayment): Promise<ProPayment> {
    await this.notion.updatePage({
      page_id: payment.id,
      properties: {
        Plan: { select: { name: payment.plan || "pro" } },
        Status: { select: { name: payment.status } },
        Reference: { rich_text: toRichTextChunks(payment.reference) },
        "Promo Code": { rich_text: toRichTextChunks(payment.promoCode || "") },
        "Proof URL": { url: payment.proofUrl || null },
        "Resolved At": payment.resolvedAt ? { date: { start: payment.resolvedAt } } : { date: null },
      },
    });
    return payment;
  }

  private mapPromoPage(page: any): PromoCode {
    const p = page.properties || {};
    const currentUses = Math.max(0, getNum(p["Current Uses"], 0));
    const payoutPerUseEtb = Math.max(0, getNum(p["Payout Rate (ETB)"], 0));
    const paidConversions = Math.max(0, getNum(p["Paid Conversions"], 0));
    const storedOwed = getNum(p["Total Owed (ETB)"], -1);
    const totalOwedEtb =
      storedOwed >= 0 ? storedOwed : Math.round(currentUses * payoutPerUseEtb * 100) / 100;
    return {
      id: page.id,
      code: (getTitle(p["Code"]) || "").trim().toUpperCase(),
      effect: (getSelect(p["Effect"], "discount_pct") as PromoCode["effect"]) || "discount_pct",
      value: getNum(p["Value"], 0),
      targetPlan: (getSelect(p["Target Plan"], "both") as PromoCode["targetPlan"]) || "both",
      maxUses: Math.max(1, getNum(p["Max Uses"], 1)),
      currentUses,
      promoterName: getText(p["Promoter"]) || "",
      payoutPerUseEtb,
      paidConversions,
      totalOwedEtb,
      usedBySummary: getText(p["Used By"]) || "",
      expiresAt: getDate(p["Expires At"]) || new Date(Date.now() + 7 * 86400000).toISOString(),
      active: p["Active"]?.checkbox !== false,
      notes: getText(p["Notes"]) || "",
      createdAt: getDate(p["Created At"]) || page.created_time || new Date().toISOString(),
    };
  }

  async listPromos(): Promise<PromoCode[]> {
    if (!this.dbs.promosDbId) {
      return [...this.fallbackPromos].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    if (this.promosCache && Date.now() - this.promosCache.fetchedAt <= 30_000) {
      return this.promosCache.value;
    }
    const pages = await this.notion.queryAllPages(this.dbs.promosDbId, {
      sorts: [{ property: "Created At", direction: "descending" }],
    });
    const promos = pages.map((pg) => this.mapPromoPage(pg)).filter((pr) => Boolean(pr.code));
    this.promosCache = { fetchedAt: Date.now(), value: promos };
    return promos;
  }

  async getPromoByCode(code: string): Promise<PromoCode | null> {
    const clean = code.trim().toUpperCase();
    if (!clean) return null;
    const all = await this.listPromos();
    return all.find((p) => p.code.toUpperCase() === clean) ?? null;
  }

  async upsertPromo(promo: PromoCode): Promise<PromoCode> {
    const normalized: PromoCode = { ...promo, code: promo.code.trim().toUpperCase() };
    if (!this.dbs.promosDbId) {
      const idx = this.fallbackPromos.findIndex((p) => p.id === normalized.id);
      if (idx >= 0) this.fallbackPromos[idx] = normalized;
      else this.fallbackPromos.push(normalized);
      return normalized;
    }

    const payoutRate = Math.max(0, normalized.payoutPerUseEtb ?? 0);
    const totalOwed =
      normalized.totalOwedEtb ?? Math.round(normalized.currentUses * payoutRate * 100) / 100;

    const properties: any = {
      Code: { title: toRichTextChunks(normalized.code) },
      Effect: { select: { name: normalized.effect } },
      Value: { number: normalized.value },
      "Target Plan": { select: { name: normalized.targetPlan } },
      "Max Uses": { number: normalized.maxUses },
      "Current Uses": { number: normalized.currentUses },
      Promoter: { rich_text: toRichTextChunks(normalized.promoterName || "") },
      "Payout Rate (ETB)": { number: payoutRate },
      "Paid Conversions": { number: Math.max(0, normalized.paidConversions ?? 0) },
      "Total Owed (ETB)": { number: totalOwed },
      "Used By": { rich_text: toRichTextChunks((normalized.usedBySummary || "").slice(0, 1900)) },
      "Expires At": { date: { start: normalized.expiresAt } },
      Active: { checkbox: normalized.active },
      Notes: { rich_text: toRichTextChunks(normalized.notes || "") },
      "Created At": { date: { start: normalized.createdAt } },
    };

    const existing = normalized.id && !normalized.id.startsWith("promo_")
      ? (await this.listPromos()).find((p) => p.id === normalized.id)
      : null;

    this.promosCache = null;
    if (existing) {
      await this.notion.updatePage({ page_id: existing.id, properties });
      return normalized;
    }

    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.promosDbId },
      properties,
    });
    return { ...normalized, id: created.id };
  }

  async deletePromo(promoId: string): Promise<boolean> {
    this.promosCache = null;
    if (!this.dbs.promosDbId) {
      const idx = this.fallbackPromos.findIndex((p) => p.id === promoId);
      if (idx === -1) return false;
      this.fallbackPromos.splice(idx, 1);
      return true;
    }
    try {
      await this.notion.updatePage({ page_id: promoId, archived: true });
      return true;
    } catch {
      return false;
    }
  }

  private mapAdPage(page: any): AdCampaign {
    const p = page.properties || {};
    const schedule = safeJsonParse<Record<string, any>>(getText(p["Schedule JSON"]), {});
    const scheduledAt = getDate(p["Scheduled At"]) || new Date().toISOString();
    const defaultStartDate = new Date(new Date(scheduledAt).getTime() + 3 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
    const startDate =
      typeof schedule.startDate === "string"
        ? schedule.startDate
        : getDate(p["Start Date"]) || defaultStartDate;
    const durationDays =
      typeof schedule.durationDays === "number"
        ? schedule.durationDays
        : getNum(p["Duration Days"], 3);
    const dailyTimes = Array.isArray(schedule.dailyTimes)
      ? schedule.dailyTimes.filter((t: any) => typeof t === "string")
      : ["09:00"];
    const timesPerDay =
      typeof schedule.timesPerDay === "number"
        ? schedule.timesPerDay
        : getNum(p["Times Per Day"], dailyTimes.length || 1);

    const jsonSentCount =
      typeof schedule.totalBroadcastsSent === "number" ? schedule.totalBroadcastsSent : 0;
    const propSentCount = getNum(p["Broadcasts Sent"], -1);
    const jsonCtaClicks = typeof schedule.ctaClicks === "number" ? schedule.ctaClicks : 0;
    const propCtaClicks = getNum(p["CTA Clicks"], -1);

    return {
      id: page.id,
      title: getTitle(p["Campaign Title"]) || "Sponsored Ad",
      sponsorName: getText(p["Sponsor"]) || (typeof schedule.sponsorName === "string" ? schedule.sponsorName : ""),
      adText: getText(p["Ad Text"]) || "",
      imageUrl: p["Image URL"]?.url || "",
      ctaUrl: p["CTA URL"]?.url || "",
      contractUrl: p["Contract URL"]?.url || "",
      placement: (getSelect(p["Placement"], "both") as AdCampaign["placement"]) || "both",
      status: (getSelect(p["Status"], "Scheduled") as AdCampaign["status"]) || "Scheduled",
      showcase: p["Showcase"] ? p["Showcase"]?.checkbox !== false : schedule.showcase !== false,
      startDate,
      durationDays: Math.max(1, durationDays),
      timesPerDay: Math.max(1, timesPerDay),
      dailyTimes,
      sentSlots: Array.isArray(schedule.sentSlots) ? schedule.sentSlots : [],
      lastDeployedAt: schedule.lastDeployedAt ?? null,
      totalBroadcastsSent: Math.max(jsonSentCount, propSentCount >= 0 ? propSentCount : 0),
      ctaClicks: Math.max(jsonCtaClicks, propCtaClicks >= 0 ? propCtaClicks : 0),
      ctaClickedBySummary:
        getText(p["CTA Clicked By"]) ||
        (typeof schedule.ctaClickedBySummary === "string" ? schedule.ctaClickedBySummary : ""),
      scheduledAt,
      expiresAt: getDate(p["Expires At"]),
      createdAt: getDate(p["Created At"]) || page.created_time || new Date().toISOString(),
    };
  }

  async listAds(): Promise<AdCampaign[]> {
    if (!this.dbs.adsDbId) {
      return [...this.fallbackAds].sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
    }
    if (this.adsCache && Date.now() - this.adsCache.fetchedAt <= 30_000) {
      return this.adsCache.value;
    }
    const pages = await this.notion.queryAllPages(this.dbs.adsDbId, {
      sorts: [{ property: "Scheduled At", direction: "descending" }],
    });
    const ads = pages
      .filter((pg) => {
        const p = pg.properties || {};
        return Boolean(getTitle(p["Campaign Title"]).trim() || getText(p["Ad Text"]).trim());
      })
      .map((pg) => this.mapAdPage(pg));
    this.adsCache = { fetchedAt: Date.now(), value: ads };
    return ads;
  }

  async upsertAd(ad: AdCampaign): Promise<AdCampaign> {
    if (!this.dbs.adsDbId) {
      const idx = this.fallbackAds.findIndex((a) => a.id === ad.id);
      if (idx >= 0) this.fallbackAds[idx] = ad;
      else this.fallbackAds.push(ad);
      return ad;
    }

    const properties: any = {
      "Campaign Title": { title: toRichTextChunks(ad.title) },
      Sponsor: { rich_text: toRichTextChunks(ad.sponsorName || "") },
      "Ad Text": { rich_text: toRichTextChunks(ad.adText) },
      "Image URL": { url: ad.imageUrl || null },
      "CTA URL": { url: ad.ctaUrl || null },
      "Contract URL": { url: ad.contractUrl || null },
      Placement: { select: { name: ad.placement } },
      Status: { select: { name: ad.status } },
      Showcase: { checkbox: ad.showcase !== false },
      "Broadcasts Sent": { number: Math.max(0, ad.totalBroadcastsSent ?? 0) },
      "CTA Clicks": { number: Math.max(0, ad.ctaClicks ?? 0) },
      "CTA Clicked By": { rich_text: toRichTextChunks((ad.ctaClickedBySummary || "").slice(0, 1900)) },
      "Start Date": { date: { start: ad.startDate } },
      "Duration Days": { number: ad.durationDays },
      "Times Per Day": { number: ad.timesPerDay },
      "Schedule JSON": {
        rich_text: toRichTextChunks(
          JSON.stringify({
            startDate: ad.startDate,
            durationDays: ad.durationDays,
            timesPerDay: ad.timesPerDay,
            dailyTimes: ad.dailyTimes,
            sentSlots: (ad.sentSlots || []).slice(-60),
            lastDeployedAt: ad.lastDeployedAt ?? null,
            totalBroadcastsSent: ad.totalBroadcastsSent ?? 0,
            ctaClicks: ad.ctaClicks ?? 0,
            ctaClickedBySummary: (ad.ctaClickedBySummary || "").slice(0, 400),
            sponsorName: ad.sponsorName || "",
            showcase: ad.showcase !== false,
          })
        ),
      },
      "Scheduled At": { date: { start: ad.scheduledAt } },
      "Expires At": ad.expiresAt ? { date: { start: ad.expiresAt } } : { date: null },
      "Created At": { date: { start: ad.createdAt } },
    };

    const existing = ad.id && !ad.id.startsWith("ad_")
      ? (await this.listAds()).find((a) => a.id === ad.id)
      : null;

    this.adsCache = null;
    if (existing) {
      await this.notion.updatePage({ page_id: existing.id, properties });
      return ad;
    }

    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.adsDbId },
      properties,
    });
    return { ...ad, id: created.id };
  }

  async deleteAd(adId: string): Promise<boolean> {
    this.adsCache = null;
    if (!this.dbs.adsDbId) {
      const idx = this.fallbackAds.findIndex((a) => a.id === adId);
      if (idx === -1) return false;
      this.fallbackAds.splice(idx, 1);
      return true;
    }
    try {
      await this.notion.updatePage({ page_id: adId, archived: true });
      return true;
    } catch {
      return false;
    }
  }

  private mapCommunityFoodPage(page: any): CommunityFoodSubmission {
    const p = page.properties || {};
    return {
      id: page.id,
      name: getTitle(p["Name"]) || "",
      brand: getText(p["Brand"]) || undefined,
      submittedByName: getText(p["Submitted By"]) || "Athlete",
      submittedByTelegramId: Number(getText(p["Telegram ID"])) || 0,
      servingSize: getNum(p["Serving Size"], 100),
      servingUnit: getText(p["Serving Unit"]) || "g",
      calories: getNum(p["Calories"], 0),
      proteinG: getNum(p["Protein (g)"], 0),
      carbsG: getNum(p["Carbs (g)"], 0),
      fatG: getNum(p["Fat (g)"], 0),
      source: (getSelect(p["Source"], "Custom Food") as CommunityFoodSource) || "Custom Food",
      status: (getSelect(p["Status"], "Pending Review") as CommunityFoodStatus) || "Pending Review",
      createdAt: getDate(p["Created At"]) || page.created_time || new Date().toISOString(),
    };
  }

  async listCommunityFoods(status?: CommunityFoodStatus): Promise<CommunityFoodSubmission[]> {
    if (!this.dbs.customFoodsRefDbId) {
      const list = [...this.fallbackCommunityFoods].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      return status ? list.filter((f) => f.status === status) : list;
    }
    if (!this.communityFoodsCache || Date.now() - this.communityFoodsCache.fetchedAt > 30_000) {
      const pages = await this.notion.queryAllPages(this.dbs.customFoodsRefDbId, {
        sorts: [{ property: "Created At", direction: "descending" }],
      });
      const foods = pages
        .filter((pg) => {
          const p = pg.properties || {};
          return Boolean(getTitle(p["Name"]).trim());
        })
        .map((pg) => this.mapCommunityFoodPage(pg));
      this.communityFoodsCache = { fetchedAt: Date.now(), value: foods };
    }
    const all = this.communityFoodsCache.value;
    return status ? all.filter((f) => f.status === status) : all;
  }

  async upsertCommunityFood(food: CommunityFoodSubmission): Promise<CommunityFoodSubmission> {
    this.communityFoodsCache = null;
    if (!this.dbs.customFoodsRefDbId) {
      const idx = this.fallbackCommunityFoods.findIndex((f) => f.id === food.id);
      if (idx >= 0) this.fallbackCommunityFoods[idx] = food;
      else this.fallbackCommunityFoods.push(food);
      return food;
    }

    const properties: any = {
      Name: { title: toRichTextChunks(food.name) },
      Brand: { rich_text: toRichTextChunks(food.brand || "") },
      "Submitted By": { rich_text: toRichTextChunks(food.submittedByName) },
      "Telegram ID": { rich_text: toRichTextChunks(String(food.submittedByTelegramId || "")) },
      "Serving Size": { number: food.servingSize },
      "Serving Unit": { rich_text: toRichTextChunks(food.servingUnit) },
      Calories: { number: food.calories },
      "Protein (g)": { number: food.proteinG },
      "Carbs (g)": { number: food.carbsG },
      "Fat (g)": { number: food.fatG },
      Source: { select: { name: food.source || "Custom Food" } },
      Status: { select: { name: food.status } },
      "Created At": { date: { start: food.createdAt } },
    };

    const existing =
      food.id && !food.id.startsWith("cf_")
        ? (await this.listCommunityFoods()).find((f) => f.id === food.id)
        : null;

    this.communityFoodsCache = null;
    if (existing) {
      await this.notion.updatePage({ page_id: existing.id, properties });
      return food;
    }

    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.customFoodsRefDbId },
      properties,
    });
    return { ...food, id: created.id };
  }

  async deleteCommunityFood(foodId: string): Promise<boolean> {
    this.communityFoodsCache = null;
    if (!this.dbs.customFoodsRefDbId) {
      const idx = this.fallbackCommunityFoods.findIndex((f) => f.id === foodId);
      if (idx === -1) return false;
      this.fallbackCommunityFoods.splice(idx, 1);
      return true;
    }
    try {
      await this.notion.updatePage({ page_id: foodId, archived: true });
      return true;
    } catch {
      return false;
    }
  }

  private async resolveAnnouncementsDbId(): Promise<string | undefined> {
    if (this.dbs.announcementsDbId) return this.dbs.announcementsDbId;
    if (!this.dbs.parentPageId) return undefined;
    try {
      const children: any = await this.notion.execute((c) =>
        c.blocks.children.list({ block_id: this.dbs.parentPageId!, page_size: 100 })
      );
      const match = (children?.results || []).find(
        (b: any) =>
          b.type === "child_database" &&
          b.child_database?.title === "NiboGym · Admin Announcements"
      );
      if (match?.id) {
        this.dbs.announcementsDbId = match.id;
        return match.id;
      }
      const created: any = await this.notion.execute((c) =>
        c.databases.create({
          parent: { type: "page_id", page_id: this.dbs.parentPageId! },
          title: [{ type: "text", text: { content: "NiboGym · Admin Announcements" } }],
          initial_data_source: {
            properties: {
              Title: { title: {} },
              Message: { rich_text: {} },
              "Link URL": { url: {} },
              "Posted By": { rich_text: {} },
              "Telegram ID": { rich_text: {} },
              Active: { checkbox: {} },
              "Created At": { date: {} },
            },
          },
        } as any)
      );
      if (created?.id) {
        this.dbs.announcementsDbId = created.id;
        return created.id;
      }
    } catch {
      // fall back to in-memory if parent lookup fails
    }
    return undefined;
  }

  private mapAnnouncementPage(page: any): AdminAnnouncement {
    const p = page.properties || {};
    return {
      id: page.id,
      title: getTitle(p["Title"]) || "Admin Announcement",
      message: getText(p["Message"]) || "",
      linkUrl: p["Link URL"]?.url || undefined,
      active: p["Active"]?.checkbox !== false,
      postedByName: getText(p["Posted By"]) || "Admin",
      postedByTelegramId: Number(getText(p["Telegram ID"])) || 0,
      createdAt: getDate(p["Created At"]) || page.created_time || new Date().toISOString(),
    };
  }

  async listAnnouncements(activeOnly = false): Promise<AdminAnnouncement[]> {
    const dbId = await this.resolveAnnouncementsDbId();
    if (!dbId) {
      const list = [...this.fallbackAnnouncements].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      return activeOnly ? list.filter((a) => a.active) : list;
    }

    if (!this.announcementsCache || Date.now() - this.announcementsCache.fetchedAt > 30_000) {
      const pages = await this.notion.queryAllPages(dbId, {
        sorts: [{ property: "Created At", direction: "descending" }],
      });
      const items = pages
        .filter((pg) => {
          const p = pg.properties || {};
          return Boolean(getTitle(p["Title"]).trim() || getText(p["Message"]).trim());
        })
        .map((pg) => this.mapAnnouncementPage(pg));
      this.announcementsCache = { fetchedAt: Date.now(), value: items };
    }
    const all = this.announcementsCache.value;
    return activeOnly ? all.filter((a) => a.active) : all;
  }

  async upsertAnnouncement(item: AdminAnnouncement): Promise<AdminAnnouncement> {
    this.announcementsCache = null;
    const dbId = await this.resolveAnnouncementsDbId();
    if (!dbId) {
      const idx = this.fallbackAnnouncements.findIndex((a) => a.id === item.id);
      if (idx >= 0) this.fallbackAnnouncements[idx] = item;
      else this.fallbackAnnouncements.push(item);
      return item;
    }

    const properties: any = {
      Title: { title: toRichTextChunks(item.title || "Admin Announcement") },
      Message: { rich_text: toRichTextChunks(item.message) },
      "Link URL": { url: item.linkUrl || null },
      "Posted By": { rich_text: toRichTextChunks(item.postedByName || "Admin") },
      "Telegram ID": { rich_text: toRichTextChunks(String(item.postedByTelegramId || "")) },
      Active: { checkbox: item.active },
      "Created At": { date: { start: item.createdAt } },
    };

    const existing =
      item.id && !item.id.startsWith("ann_")
        ? (await this.listAnnouncements()).find((a) => a.id === item.id)
        : null;

    this.announcementsCache = null;
    if (existing) {
      await this.notion.updatePage({ page_id: existing.id, properties });
      return item;
    }

    const created = await this.notion.createPage({
      parent: { database_id: dbId },
      properties,
    });
    return { ...item, id: created.id };
  }

  async deleteAnnouncement(id: string): Promise<boolean> {
    this.announcementsCache = null;
    const dbId = await this.resolveAnnouncementsDbId();
    if (!dbId) {
      const idx = this.fallbackAnnouncements.findIndex((a) => a.id === id);
      if (idx === -1) return false;
      this.fallbackAnnouncements.splice(idx, 1);
      return true;
    }
    try {
      await this.notion.updatePage({ page_id: id, archived: true });
      return true;
    } catch {
      return false;
    }
  }
}
