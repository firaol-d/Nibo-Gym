import { getTelegramInitData } from './telegram';

export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type FitnessGoal = 'cut' | 'maintain' | 'bulk';
export type UnitSystem = 'metric' | 'imperial';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type SetType = 'warmup' | 'working' | 'drop' | 'failure';

export interface UserProfile {
  telegramId: number;
  firstName: string;
  lastName?: string;
  username?: string;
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
  plan: 'free' | 'pro';
  proExpiresAt?: string | null;
}

export interface CalculatedTargets {
  bmr: number;
  tdee: number;
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  waterTargetMl: number;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: 'Chest' | 'Back' | 'Legs' | 'Shoulders' | 'Arms' | 'Core' | 'Cardio';
  equipment: 'Barbell' | 'Dumbbell' | 'Machine' | 'Cable' | 'Bodyweight' | 'Cardio';
  instructions: string;
  isCustom: boolean;
}

export interface RoutineExercise {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  targetSets: number;
  targetReps: string;
  targetWeightKg?: number;
  restSeconds: number;
}

export interface Routine {
  id: string;
  name: string;
  description: string;
  exercises: RoutineExercise[];
  updatedAt: string;
}

export interface LoggedSet {
  setNumber: number;
  type: SetType;
  weightKg: number;
  reps: number;
  rpe?: number;
  completed: boolean;
  isPr?: boolean;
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
  routineId?: string | null;
  name: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  notes: string;
  totalVolumeKg: number;
  prsAchieved: number;
  exercises: SessionExercise[];
}

export interface PreviousExerciseStat {
  exerciseId: string;
  lastDate: string;
  lastSets: Array<{ weightKg: number; reps: number; type: string }>;
  best1RM: number;
}

export interface FoodItem {
  id: string;
  name: string;
  brand?: string;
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
  name: string;
  items: SavedMealIngredient[];
  totalCalories: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
}

export interface NutritionLog {
  id: string;
  loggedDate: string;
  mealType: MealType;
  foodId?: string | null;
  name: string;
  servings: number;
  servingLabel: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface DailyNutritionResponse {
  date: string;
  targets: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    waterMl: number;
  };
  consumed: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    waterMl: number;
  };
  logs: NutritionLog[];
}

export interface BodyMetric {
  id: string;
  recordedDate: string;
  weightKg: number;
  bodyFatPct?: number | null;
  waistCm?: number | null;
  notes?: string;
}

export interface AnalyticsResponse {
  isPro: boolean;
  streakDays: number;
  weeklyWorkouts: number;
  weeklyVolumeKg: number;
  muscleSets: Record<string, number>;
  weightHistory: BodyMetric[];
  weightSeries: Array<{ date: string; weightKg: number; rolling7DayKg: number }>;
  calorieSeries: Array<{ date: string; calories: number; proteinG: number; target: number }>;
  strengthTrends: Array<{
    exerciseId: string;
    exerciseName: string;
    latest1RM: number;
    best1RM: number;
    points: Array<{ date: string; est1RM: number; topWeight: number }>;
  }>;
  coachRecommendation: {
    available: boolean;
    headline: string;
    detail: string;
    suggestedCalories: number | null;
  };
}

export interface ProStatusResponse {
  isPro: boolean;
  plan: 'free' | 'pro';
  proExpiresAt: string | null;
  starsPrice: number;
  durationDays: number;
  manualInstructions: string | null;
  payments: Array<{
    id: string;
    provider: string;
    amount: string;
    currency: string;
    status: string;
    reference: string;
    createdAt: string;
  }>;
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const initData = getTelegramInitData();
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `tma ${initData}`);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    (err as any).status = res.status;
    (err as any).code = data?.code;
    throw err;
  }
  return data as T;
}

export const api = {
  getMe: () =>
    request<{ success: boolean; profile: UserProfile; isPro: boolean; calculated: CalculatedTargets }>(
      '/api/users/me'
    ),
  updateProfile: (patch: Record<string, unknown>) =>
    request<{ success: boolean; profile: UserProfile; isPro: boolean; calculated: CalculatedTargets }>(
      '/api/users/profile',
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),
  syncNotion: () =>
    request<{ success: boolean; profile: UserProfile; isPro: boolean }>('/api/users/sync', {
      method: 'POST',
    }),

  // Workouts
  getExercises: (q = '', muscleGroup = 'All') =>
    request<{ success: boolean; exercises: Exercise[] }>(
      `/api/workouts/exercises?q=${encodeURIComponent(q)}&muscleGroup=${encodeURIComponent(muscleGroup)}`
    ),
  createExercise: (data: {
    name: string;
    muscleGroup: Exercise['muscleGroup'];
    equipment: Exercise['equipment'];
    instructions?: string;
  }) => request<{ success: boolean; exercise: Exercise }>('/api/workouts/exercises', { method: 'POST', body: JSON.stringify(data) }),
  getRoutines: () => request<{ success: boolean; routines: Routine[] }>('/api/workouts/routines'),
  saveRoutine: (data: { id?: string; name: string; description?: string; exercises: RoutineExercise[] }) =>
    request<{ success: boolean; routine: Routine }>('/api/workouts/routines', { method: 'POST', body: JSON.stringify(data) }),
  deleteRoutine: (id: string) =>
    request<{ success: boolean }>(`/api/workouts/routines/${id}`, { method: 'DELETE' }),
  getPreviousStats: () =>
    request<{ success: boolean; stats: Record<string, PreviousExerciseStat> }>('/api/workouts/previous-stats'),
  getSessions: () => request<{ success: boolean; sessions: WorkoutSession[] }>('/api/workouts/sessions'),
  completeSession: (data: {
    routineId?: string | null;
    name: string;
    startedAt: string;
    durationSeconds: number;
    notes?: string;
    exercises: SessionExercise[];
  }) =>
    request<{ success: boolean; session: WorkoutSession }>('/api/workouts/sessions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteSession: (id: string) =>
    request<{ success: boolean }>(`/api/workouts/sessions/${id}`, { method: 'DELETE' }),

  // Nutrition
  getFoods: (q = '', external = false) =>
    request<{ success: boolean; foods: FoodItem[] }>(
      `/api/nutrition/foods?q=${encodeURIComponent(q)}&external=${external ? 'true' : 'false'}`
    ),
  lookupBarcode: (code: string) =>
    request<{ success: boolean; food: FoodItem }>(`/api/nutrition/barcode/${encodeURIComponent(code)}`),
  createFood: (data: Omit<FoodItem, 'id' | 'isCustom'>) =>
    request<{ success: boolean; food: FoodItem }>('/api/nutrition/foods', { method: 'POST', body: JSON.stringify(data) }),
  getRecentFoods: () => request<{ success: boolean; recent: NutritionLog[] }>('/api/nutrition/recent'),
  getSavedMeals: () => request<{ success: boolean; meals: SavedMeal[] }>('/api/nutrition/meals'),
  createSavedMeal: (data: { name: string; items: SavedMealIngredient[] }) =>
    request<{ success: boolean; meal: SavedMeal }>('/api/nutrition/meals', { method: 'POST', body: JSON.stringify(data) }),
  deleteSavedMeal: (id: string) =>
    request<{ success: boolean }>(`/api/nutrition/meals/${id}`, { method: 'DELETE' }),
  getDailyNutrition: (date?: string) =>
    request<{ success: boolean } & DailyNutritionResponse>(
      date ? `/api/nutrition/daily?date=${date}` : '/api/nutrition/daily'
    ),
  logFood: (data: {
    loggedDate?: string;
    mealType: MealType;
    foodId?: string | null;
    name: string;
    servings: number;
    servingLabel: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }) => request<{ success: boolean; log: NutritionLog }>('/api/nutrition/logs', { method: 'POST', body: JSON.stringify(data) }),
  deleteFoodLog: (id: string) =>
    request<{ success: boolean }>(`/api/nutrition/logs/${id}`, { method: 'DELETE' }),
  copyYesterday: (date?: string) =>
    request<{ success: boolean; copiedCount: number }>('/api/nutrition/copy-yesterday', {
      method: 'POST',
      body: JSON.stringify({ date }),
    }),
  addWater: (deltaMl: number, date?: string) =>
    request<{ success: boolean; waterMl: number }>('/api/nutrition/water', {
      method: 'POST',
      body: JSON.stringify({ deltaMl, date }),
    }),

  // Metrics & Analytics
  logWeight: (data: { recordedDate?: string; weightKg: number; bodyFatPct?: number | null; waistCm?: number | null; notes?: string }) =>
    request<{ success: boolean; metric: BodyMetric }>('/api/metrics/weight', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteWeight: (id: string) =>
    request<{ success: boolean }>(`/api/metrics/weight/${id}`, { method: 'DELETE' }),
  getAnalytics: (days = 30) =>
    request<{ success: boolean } & AnalyticsResponse>(`/api/metrics/analytics?days=${days}`),

  // Pro Payments
  getProStatus: () => request<{ success: boolean } & ProStatusResponse>('/api/payments/status'),
  createStarsInvoice: () =>
    request<{ success: boolean; invoiceUrl: string; payload: string }>('/api/payments/stars-invoice', {
      method: 'POST',
    }),
  redeemPromo: (code: string) =>
    request<{ success: boolean }>('/api/payments/redeem-promo', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  submitManualProof: (data: { reference: string; proofUrl?: string; amount?: string }) =>
    request<{ success: boolean; adminsNotified: number }>('/api/payments/manual-proof', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
