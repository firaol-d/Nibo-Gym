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

export interface NiboStore {
  readonly kind: "json" | "notion";
  clearUserCache?(telegramId: number): void;

  // Users & Profiles
  getUser(telegramId: number): Promise<UserProfile | null>;
  upsertUser(profile: UserProfile): Promise<UserProfile>;
  listUsersWithReminders(): Promise<UserProfile[]>;
  listAllUsers(): Promise<UserProfile[]>;

  // Exercises
  listExercises(telegramId: number): Promise<Exercise[]>;
  createExercise(exercise: Exercise): Promise<Exercise>;
  deleteExercise(telegramId: number, exerciseId: string): Promise<boolean>;

  // Routines
  listRoutines(telegramId: number): Promise<Routine[]>;
  saveRoutine(routine: Routine): Promise<Routine>;
  deleteRoutine(telegramId: number, routineId: string): Promise<boolean>;

  // Workout Sessions
  listSessions(telegramId: number, limit?: number): Promise<WorkoutSession[]>;
  createSession(session: WorkoutSession): Promise<WorkoutSession>;
  deleteSession(telegramId: number, sessionId: string): Promise<boolean>;

  // Foods & Saved Meals
  listFoods(telegramId: number): Promise<FoodItem[]>;
  createFood(food: FoodItem): Promise<FoodItem>;
  deleteFood(telegramId: number, foodId: string): Promise<boolean>;
  listSavedMeals(telegramId: number): Promise<SavedMeal[]>;
  createSavedMeal(meal: SavedMeal): Promise<SavedMeal>;
  deleteSavedMeal(telegramId: number, mealId: string): Promise<boolean>;

  // Nutrition Logs & Daily Snapshots
  listNutritionLogs(telegramId: number, date?: string): Promise<NutritionLog[]>;
  listNutritionLogsRange(telegramId: number, fromDate: string, toDate: string): Promise<NutritionLog[]>;
  createNutritionLog(log: NutritionLog): Promise<NutritionLog>;
  deleteNutritionLog(telegramId: number, logId: string): Promise<boolean>;
  getDailySnapshot(telegramId: number, date: string): Promise<DailyTargetSnapshot | null>;
  upsertDailySnapshot(snapshot: DailyTargetSnapshot): Promise<DailyTargetSnapshot>;

  // Body Metrics
  listBodyMetrics(telegramId: number, limit?: number): Promise<BodyMetric[]>;
  createBodyMetric(metric: BodyMetric): Promise<BodyMetric>;
  deleteBodyMetric(telegramId: number, metricId: string): Promise<boolean>;

  // Payments / Pro Subscriptions
  listPayments(telegramId: number): Promise<ProPayment[]>;
  getPayment(paymentId: string): Promise<ProPayment | null>;
  findPaymentByReference(reference: string): Promise<ProPayment | null>;
  createPayment(payment: ProPayment): Promise<ProPayment>;
  updatePayment(payment: ProPayment): Promise<ProPayment>;

  // Promo Codes
  listPromos(): Promise<PromoCode[]>;
  getPromoByCode(code: string): Promise<PromoCode | null>;
  upsertPromo(promo: PromoCode): Promise<PromoCode>;
  deletePromo(promoId: string): Promise<boolean>;

  // Ads & Sponsors
  listAds(): Promise<AdCampaign[]>;
  upsertAd(ad: AdCampaign): Promise<AdCampaign>;
  deleteAd(adId: string): Promise<boolean>;

  // Community Custom Foods Reference (Global Admin-Curated Catalog)
  listCommunityFoods(status?: CommunityFoodStatus): Promise<CommunityFoodSubmission[]>;
  upsertCommunityFood(food: CommunityFoodSubmission): Promise<CommunityFoodSubmission>;
  deleteCommunityFood(foodId: string): Promise<boolean>;

  // Admin Announcements (Visible to All Tiers)
  listAnnouncements(activeOnly?: boolean): Promise<AdminAnnouncement[]>;
  upsertAnnouncement(announcement: AdminAnnouncement): Promise<AdminAnnouncement>;
  deleteAnnouncement(announcementId: string): Promise<boolean>;
}
