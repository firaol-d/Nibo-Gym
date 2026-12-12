export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type FitnessGoal = "cut" | "maintain" | "bulk";
export type UnitSystem = "metric" | "imperial";
export type PlanTier = "free" | "pro" | "premium";
export type PaidPlanTier = "pro" | "premium";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type SetType = "warmup" | "working" | "drop" | "failure";

export interface UserProfile {
  telegramId: number;
  firstName: string;
  lastName?: string | undefined;
  username?: string | undefined;
  phone?: string | undefined;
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
  plan: PlanTier;
  proExpiresAt?: string | null | undefined;
  activeDiscountPct?: number | undefined;
  activePromoCode?: string | undefined;
  referredByPromoCode?: string | undefined;
  redeemedPromos?: string[] | undefined;
  lastMissedReminderDate?: string | undefined;
  createdAt: string;
  updatedAt: string;
}

export interface Exercise {
  id: string;
  telegramId?: number | null | undefined;
  name: string;
  muscleGroup: "Chest" | "Back" | "Legs" | "Shoulders" | "Arms" | "Core" | "Cardio";
  equipment: "Barbell" | "Dumbbell" | "Machine" | "Cable" | "Bodyweight" | "Cardio";
  instructions: string;
  isCustom: boolean;
}

export interface RoutineExercise {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  targetSets: number;
  targetReps: string;
  targetWeightKg?: number | undefined;
  restSeconds: number;
}

export interface Routine {
  id: string;
  telegramId: number;
  name: string;
  description: string;
  exercises: RoutineExercise[];
  createdAt: string;
  updatedAt: string;
}

export interface LoggedSet {
  setNumber: number;
  type: SetType;
  weightKg: number;
  reps: number;
  rpe?: number | undefined;
  completed: boolean;
  isPr?: boolean | undefined;
}

export interface SessionExercise {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  restSeconds: number;
  sets: LoggedSet[];
}

export interface WorkoutSession {
  id: string;
  telegramId: number;
  routineId?: string | null | undefined;
  name: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  notes: string;
  totalVolumeKg: number;
  prsAchieved: number;
  exercises: SessionExercise[];
}

export interface FoodItem {
  id: string;
  telegramId?: number | null | undefined;
  name: string;
  brand?: string | undefined;
  servingSize: number;
  servingUnit: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  isCustom: boolean;
}

export interface SavedMealIngredient {
  foodId: string;
  name: string;
  servings: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface SavedMeal {
  id: string;
  telegramId: number;
  name: string;
  items: SavedMealIngredient[];
  totalCalories: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  createdAt: string;
}

export interface NutritionLog {
  id: string;
  telegramId: number;
  loggedDate: string; // YYYY-MM-DD
  mealType: MealType;
  foodId?: string | null | undefined;
  name: string;
  servings: number;
  servingLabel: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  createdAt: string;
}

export interface DailyTargetSnapshot {
  id: string;
  telegramId: number;
  loggedDate: string;
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  waterMl: number;
}

export interface BodyMetric {
  id: string;
  telegramId: number;
  recordedDate: string; // YYYY-MM-DD
  weightKg: number;
  bodyFatPct?: number | null | undefined;
  waistCm?: number | null | undefined;
  notes?: string | undefined;
  createdAt: string;
}

export interface ProPayment {
  id: string;
  telegramId: number;
  provider: "telegram_stars" | "promo_code" | "manual_proof" | "verify_et";
  plan: PaidPlanTier;
  amount: string;
  currency: string;
  status: "pending" | "approved" | "rejected";
  reference: string;
  promoCode?: string | undefined;
  proofUrl: string;
  createdAt: string;
  resolvedAt?: string | null | undefined;
}

export type PromoEffect = "discount_pct" | "free_days";

export interface PromoCode {
  id: string;
  code: string;
  effect: PromoEffect;
  value: number; // percentage (1-100) or number of days
  targetPlan: "pro" | "premium" | "both";
  maxUses: number;
  currentUses: number;
  promoterName?: string | undefined;
  payoutPerUseEtb?: number | undefined;
  paidConversions?: number | undefined;
  totalOwedEtb?: number | undefined;
  usedBySummary?: string | undefined;
  expiresAt: string; // ISO date/time
  active: boolean;
  notes: string;
  createdAt: string;
}

export type AdPlacement = "both" | "webapp_banner" | "telegram_broadcast";
export type AdStatus = "Scheduled" | "Active" | "Paused" | "Sent" | "Archived";

export interface AdCampaign {
  id: string;
  title: string;
  sponsorName?: string | undefined;
  adText: string;
  imageUrl: string;
  ctaUrl: string;
  contractUrl: string;
  placement: AdPlacement;
  status: AdStatus;
  showcase?: boolean | undefined;
  startDate: string; // YYYY-MM-DD in EAT (Africa/Addis_Ababa UTC+3)
  durationDays: number; // How many days the ad stays UP
  timesPerDay: number; // How many times per day to deploy
  dailyTimes: string[]; // Array of HH:mm strings in EAT
  sentSlots: string[]; // Already-fired YYYY-MM-DD@HH:mm EAT slot keys
  lastDeployedAt?: string | null | undefined;
  totalBroadcastsSent?: number | undefined;
  ctaClicks?: number | undefined;
  ctaClickedBySummary?: string | undefined;
  scheduledAt: string; // ISO datetime (UTC) of first scheduled launch
  expiresAt?: string | null | undefined; // ISO datetime (UTC) when ad expires
  createdAt: string;
}

export interface AdminAnnouncement {
  id: string;
  title: string;
  message: string;
  linkUrl?: string | undefined;
  active: boolean;
  postedByName: string;
  postedByTelegramId: number;
  createdAt: string;
}

export type CommunityFoodStatus = "Pending Review" | "Approved" | "Rejected";
export type CommunityFoodSource = "Custom Food" | "Quick Add" | "Admin";

export interface CommunityFoodSubmission {
  id: string;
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
  source?: CommunityFoodSource | undefined;
  status: CommunityFoodStatus;
  createdAt: string;
}
