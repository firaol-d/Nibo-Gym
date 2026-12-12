import * as fs from "fs";
import * as path from "path";
import { SEEDED_EXERCISES, SEEDED_FOODS } from "../../data/seedCatalog.js";
import type {
  AdCampaign,
  AdminAnnouncement,
  BodyMetric,
  CommunityFoodStatus,
  CommunityFoodSubmission,
  DailyTargetSnapshot,
  Exercise,
  FoodItem,
  NutritionLog,
  PromoCode,
  ProPayment,
  Routine,
  SavedMeal,
  UserProfile,
  WorkoutSession,
} from "../../types/domain.js";
import type { NiboStore } from "./types.js";

interface JsonDatabaseState {
  users: Record<string, UserProfile>;
  customExercises: Exercise[];
  routines: Routine[];
  sessions: WorkoutSession[];
  customFoods: FoodItem[];
  savedMeals: SavedMeal[];
  nutritionLogs: NutritionLog[];
  dailySnapshots: DailyTargetSnapshot[];
  bodyMetrics: BodyMetric[];
  payments: ProPayment[];
  promos: PromoCode[];
  ads: AdCampaign[];
  communityFoods: CommunityFoodSubmission[];
  announcements: AdminAnnouncement[];
}

const EMPTY_STATE: JsonDatabaseState = {
  users: {},
  customExercises: [],
  routines: [],
  sessions: [],
  customFoods: [],
  savedMeals: [],
  nutritionLogs: [],
  dailySnapshots: [],
  bodyMetrics: [],
  payments: [],
  promos: [],
  ads: [],
  communityFoods: [],
  announcements: [],
};

export class JsonStore implements NiboStore {
  readonly kind = "json" as const;
  private state: JsonDatabaseState;
  private filePath: string | null;

  constructor(filePath: string | null = null) {
    this.filePath = filePath;
    this.state = structuredClone(EMPTY_STATE);
    if (this.filePath && fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, "utf8");
        const parsed = JSON.parse(raw) as Partial<JsonDatabaseState>;
        this.state = {
          ...structuredClone(EMPTY_STATE),
          ...parsed,
        };
      } catch {
        this.state = structuredClone(EMPTY_STATE);
      }
    }
  }

  private persist() {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), "utf8");
  }

  async getUser(telegramId: number): Promise<UserProfile | null> {
    return this.state.users[String(telegramId)] ?? null;
  }

  async upsertUser(profile: UserProfile): Promise<UserProfile> {
    this.state.users[String(profile.telegramId)] = profile;
    this.persist();
    return profile;
  }

  async listUsersWithReminders(): Promise<UserProfile[]> {
    return Object.values(this.state.users).filter((u) => u.remindersEnabled);
  }

  async listAllUsers(): Promise<UserProfile[]> {
    return Object.values(this.state.users);
  }

  async listExercises(telegramId: number): Promise<Exercise[]> {
    const custom = this.state.customExercises.filter((e) => e.telegramId === telegramId);
    return [...SEEDED_EXERCISES, ...custom];
  }

  async createExercise(exercise: Exercise): Promise<Exercise> {
    this.state.customExercises.push(exercise);
    this.persist();
    return exercise;
  }

  async deleteExercise(telegramId: number, exerciseId: string): Promise<boolean> {
    const idx = this.state.customExercises.findIndex(
      (e) => e.id === exerciseId && e.telegramId === telegramId
    );
    if (idx === -1) return false;
    this.state.customExercises.splice(idx, 1);
    this.persist();
    return true;
  }

  async listRoutines(telegramId: number): Promise<Routine[]> {
    return this.state.routines
      .filter((r) => r.telegramId === telegramId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveRoutine(routine: Routine): Promise<Routine> {
    const idx = this.state.routines.findIndex(
      (r) => r.id === routine.id && r.telegramId === routine.telegramId
    );
    if (idx >= 0) {
      this.state.routines[idx] = routine;
    } else {
      this.state.routines.push(routine);
    }
    this.persist();
    return routine;
  }

  async deleteRoutine(telegramId: number, routineId: string): Promise<boolean> {
    const idx = this.state.routines.findIndex(
      (r) => r.id === routineId && r.telegramId === telegramId
    );
    if (idx === -1) return false;
    this.state.routines.splice(idx, 1);
    this.persist();
    return true;
  }

  async listSessions(telegramId: number, limit = 50): Promise<WorkoutSession[]> {
    return this.state.sessions
      .filter((s) => s.telegramId === telegramId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, limit);
  }

  async createSession(session: WorkoutSession): Promise<WorkoutSession> {
    this.state.sessions.push(session);
    this.persist();
    return session;
  }

  async deleteSession(telegramId: number, sessionId: string): Promise<boolean> {
    const idx = this.state.sessions.findIndex(
      (s) => s.id === sessionId && s.telegramId === telegramId
    );
    if (idx === -1) return false;
    this.state.sessions.splice(idx, 1);
    this.persist();
    return true;
  }

  async listFoods(telegramId: number): Promise<FoodItem[]> {
    const custom = this.state.customFoods.filter((f) => f.telegramId === telegramId);
    return [...custom, ...SEEDED_FOODS];
  }

  async createFood(food: FoodItem): Promise<FoodItem> {
    this.state.customFoods.push(food);
    this.persist();
    return food;
  }

  async deleteFood(telegramId: number, foodId: string): Promise<boolean> {
    const idx = this.state.customFoods.findIndex(
      (f) => f.id === foodId && f.telegramId === telegramId
    );
    if (idx === -1) return false;
    this.state.customFoods.splice(idx, 1);
    this.persist();
    return true;
  }

  async listSavedMeals(telegramId: number): Promise<SavedMeal[]> {
    return this.state.savedMeals
      .filter((m) => m.telegramId === telegramId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createSavedMeal(meal: SavedMeal): Promise<SavedMeal> {
    this.state.savedMeals.push(meal);
    this.persist();
    return meal;
  }

  async deleteSavedMeal(telegramId: number, mealId: string): Promise<boolean> {
    const idx = this.state.savedMeals.findIndex(
      (m) => m.id === mealId && m.telegramId === telegramId
    );
    if (idx === -1) return false;
    this.state.savedMeals.splice(idx, 1);
    this.persist();
    return true;
  }

  async listNutritionLogs(telegramId: number, date?: string): Promise<NutritionLog[]> {
    return this.state.nutritionLogs
      .filter((l) => l.telegramId === telegramId && (!date || l.loggedDate === date))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listNutritionLogsRange(
    telegramId: number,
    fromDate: string,
    toDate: string
  ): Promise<NutritionLog[]> {
    return this.state.nutritionLogs
      .filter(
        (l) =>
          l.telegramId === telegramId &&
          l.loggedDate >= fromDate &&
          l.loggedDate <= toDate
      )
      .sort((a, b) => a.loggedDate.localeCompare(b.loggedDate));
  }

  async createNutritionLog(log: NutritionLog): Promise<NutritionLog> {
    this.state.nutritionLogs.push(log);
    this.persist();
    return log;
  }

  async deleteNutritionLog(telegramId: number, logId: string): Promise<boolean> {
    const idx = this.state.nutritionLogs.findIndex(
      (l) => l.id === logId && l.telegramId === telegramId
    );
    if (idx === -1) return false;
    this.state.nutritionLogs.splice(idx, 1);
    this.persist();
    return true;
  }

  async getDailySnapshot(
    telegramId: number,
    date: string
  ): Promise<DailyTargetSnapshot | null> {
    return (
      this.state.dailySnapshots.find(
        (s) => s.telegramId === telegramId && s.loggedDate === date
      ) ?? null
    );
  }

  async upsertDailySnapshot(
    snapshot: DailyTargetSnapshot
  ): Promise<DailyTargetSnapshot> {
    const idx = this.state.dailySnapshots.findIndex(
      (s) => s.telegramId === snapshot.telegramId && s.loggedDate === snapshot.loggedDate
    );
    if (idx >= 0) {
      this.state.dailySnapshots[idx] = snapshot;
    } else {
      this.state.dailySnapshots.push(snapshot);
    }
    this.persist();
    return snapshot;
  }

  async listBodyMetrics(telegramId: number, limit = 120): Promise<BodyMetric[]> {
    return this.state.bodyMetrics
      .filter((m) => m.telegramId === telegramId)
      .sort((a, b) => b.recordedDate.localeCompare(a.recordedDate) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async createBodyMetric(metric: BodyMetric): Promise<BodyMetric> {
    this.state.bodyMetrics.push(metric);
    this.persist();
    return metric;
  }

  async deleteBodyMetric(telegramId: number, metricId: string): Promise<boolean> {
    const idx = this.state.bodyMetrics.findIndex(
      (m) => m.id === metricId && m.telegramId === telegramId
    );
    if (idx === -1) return false;
    this.state.bodyMetrics.splice(idx, 1);
    this.persist();
    return true;
  }

  async listPayments(telegramId: number): Promise<ProPayment[]> {
    return this.state.payments
      .filter((p) => p.telegramId === telegramId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getPayment(paymentId: string): Promise<ProPayment | null> {
    return this.state.payments.find((p) => p.id === paymentId) ?? null;
  }

  async findPaymentByReference(reference: string): Promise<ProPayment | null> {
    const target = reference.trim().toLowerCase();
    if (!target) return null;
    return (
      this.state.payments.find(
        (p) => p.status === "approved" && p.reference.trim().toLowerCase() === target
      ) ?? null
    );
  }

  async createPayment(payment: ProPayment): Promise<ProPayment> {
    this.state.payments.push(payment);
    this.persist();
    return payment;
  }

  async updatePayment(payment: ProPayment): Promise<ProPayment> {
    const idx = this.state.payments.findIndex((p) => p.id === payment.id);
    if (idx >= 0) {
      this.state.payments[idx] = payment;
    } else {
      this.state.payments.push(payment);
    }
    this.persist();
    return payment;
  }

  async listPromos(): Promise<PromoCode[]> {
    return [...this.state.promos].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getPromoByCode(code: string): Promise<PromoCode | null> {
    const clean = code.trim().toUpperCase();
    return this.state.promos.find((p) => p.code.trim().toUpperCase() === clean) ?? null;
  }

  async upsertPromo(promo: PromoCode): Promise<PromoCode> {
    const normalized: PromoCode = { ...promo, code: promo.code.trim().toUpperCase() };
    const idx = this.state.promos.findIndex((p) => p.id === normalized.id);
    if (idx >= 0) {
      this.state.promos[idx] = normalized;
    } else {
      this.state.promos.push(normalized);
    }
    this.persist();
    return normalized;
  }

  async deletePromo(promoId: string): Promise<boolean> {
    const idx = this.state.promos.findIndex((p) => p.id === promoId);
    if (idx === -1) return false;
    this.state.promos.splice(idx, 1);
    this.persist();
    return true;
  }

  async listAds(): Promise<AdCampaign[]> {
    return [...this.state.ads].sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
  }

  async upsertAd(ad: AdCampaign): Promise<AdCampaign> {
    const idx = this.state.ads.findIndex((a) => a.id === ad.id);
    if (idx >= 0) {
      this.state.ads[idx] = ad;
    } else {
      this.state.ads.push(ad);
    }
    this.persist();
    return ad;
  }

  async deleteAd(adId: string): Promise<boolean> {
    const idx = this.state.ads.findIndex((a) => a.id === adId);
    if (idx === -1) return false;
    this.state.ads.splice(idx, 1);
    this.persist();
    return true;
  }

  async listCommunityFoods(status?: CommunityFoodStatus): Promise<CommunityFoodSubmission[]> {
    const list = [...this.state.communityFoods].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    return status ? list.filter((f) => f.status === status) : list;
  }

  async upsertCommunityFood(food: CommunityFoodSubmission): Promise<CommunityFoodSubmission> {
    const idx = this.state.communityFoods.findIndex((f) => f.id === food.id);
    if (idx >= 0) {
      this.state.communityFoods[idx] = food;
    } else {
      this.state.communityFoods.push(food);
    }
    this.persist();
    return food;
  }

  async deleteCommunityFood(foodId: string): Promise<boolean> {
    const idx = this.state.communityFoods.findIndex((f) => f.id === foodId);
    if (idx === -1) return false;
    this.state.communityFoods.splice(idx, 1);
    this.persist();
    return true;
  }

  async listAnnouncements(activeOnly = false): Promise<AdminAnnouncement[]> {
    const list = [...(this.state.announcements || [])].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    return activeOnly ? list.filter((a) => a.active) : list;
  }

  async upsertAnnouncement(item: AdminAnnouncement): Promise<AdminAnnouncement> {
    if (!this.state.announcements) this.state.announcements = [];
    const idx = this.state.announcements.findIndex((a) => a.id === item.id);
    if (idx >= 0) {
      this.state.announcements[idx] = item;
    } else {
      this.state.announcements.push(item);
    }
    this.persist();
    return item;
  }

  async deleteAnnouncement(id: string): Promise<boolean> {
    if (!this.state.announcements) return false;
    const idx = this.state.announcements.findIndex((a) => a.id === id);
    if (idx === -1) return false;
    this.state.announcements.splice(idx, 1);
    this.persist();
    return true;
  }
}
