export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type FitnessGoal = "cut" | "maintain" | "bulk";
export type UnitSystem = "metric" | "imperial";
export type PlanTier = "free" | "pro";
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
  provider: "telegram_stars" | "promo_code" | "manual_proof";
  amount: string;
  currency: string;
  status: "pending" | "approved" | "rejected";
  reference: string;
  proofUrl: string;
  createdAt: string;
  resolvedAt?: string | null | undefined;
}
