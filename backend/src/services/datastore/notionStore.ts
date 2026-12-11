import { SEEDED_EXERCISES, SEEDED_FOODS } from "../../data/seedCatalog.js";
import { ResilientNotionClient } from "../../modules/notion/notionClient.js";
import type {
  BodyMetric,
  DailyTargetSnapshot,
  Exercise,
  FoodItem,
  NutritionLog,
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
          JSON.stringify({ lastName: profile.lastName ?? null, phone: profile.phone ?? null })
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

  async deleteExercise(telegramId: number, exerciseId: string): Promise<boolean> {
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
          notes: getText(p["Notes"]) || undefined,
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
      provider: (getSelect(p["Provider"], "telegram_stars") as ProPayment["provider"]) || "telegram_stars",
      amount: getText(p["Amount"]) || "0",
      currency: getText(p["Currency"]) || "XTR",
      status: (getSelect(p["Status"], "pending") as ProPayment["status"]) || "pending",
      reference: getText(p["Reference"]),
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

  async createPayment(payment: ProPayment): Promise<ProPayment> {
    const created = await this.notion.createPage({
      parent: { database_id: this.dbs.paymentsDbId },
      properties: {
        "Payment ID": { title: toRichTextChunks(payment.id) },
        "Telegram ID": { rich_text: toRichTextChunks(String(payment.telegramId)) },
        Provider: { select: { name: payment.provider } },
        Amount: { rich_text: toRichTextChunks(payment.amount) },
        Currency: { rich_text: toRichTextChunks(payment.currency) },
        Status: { select: { name: payment.status } },
        Reference: { rich_text: toRichTextChunks(payment.reference) },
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
        Status: { select: { name: payment.status } },
        Reference: { rich_text: toRichTextChunks(payment.reference) },
        "Proof URL": { url: payment.proofUrl || null },
        "Resolved At": payment.resolvedAt ? { date: { start: payment.resolvedAt } } : { date: null },
      },
    });
    return payment;
  }
}
