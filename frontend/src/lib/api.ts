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
  plan: 'free' | 'pro' | 'premium';
  proExpiresAt?: string | null;
  activeDiscountPct?: number;
  activePromoCode?: string;
  referredByPromoCode?: string;
  redeemedPromos?: string[];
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
  effectiveTier: 'admin' | 'premium' | 'pro' | 'trial' | 'locked';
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

export type PaidPlanTier = 'pro' | 'premium';
export type VerifyEtProvider =
  | 'telebirr'
  | 'cbe'
  | 'cbe_birr'
  | 'dashen'
  | 'boa'
  | 'awash'
  | 'amole'
  | 'other';

export interface PlanPricing {
  proPriceEtb: number;
  premiumPriceEtb: number;
  baseProPriceEtb: number;
  basePremiumPriceEtb: number;
  proStarsPrice: number;
  premiumStarsPrice: number;
  activeDiscountPct: number | null;
  activePromoCode: string | null;
}

export interface ProStatusResponse {
  isPro: boolean;
  isPremium: boolean;
  plan: 'free' | 'pro' | 'premium';
  proExpiresAt: string | null;
  access: UserAccessState;
  pricing: PlanPricing;
  starsPrice: number;
  durationDays: number;
  trialDays: number;
  verifyEtConfigured: boolean;
  manualInstructions: string | null;
  payments: Array<{
    id: string;
    plan?: PaidPlanTier;
    provider: string;
    amount: string;
    currency: string;
    status: string;
    reference: string;
    createdAt: string;
  }>;
}

export interface AdBanner {
  id: string;
  title: string;
  adText: string;
  imageUrl?: string;
  ctaUrl?: string;
  expiresAt?: string | null;
}

export interface PromoCodeItem {
  id: string;
  code: string;
  effect: 'discount_pct' | 'free_days';
  value: number;
  targetPlan: 'pro' | 'premium' | 'both';
  maxUses: number;
  currentUses: number;
  promoterName?: string;
  payoutPerUseEtb?: number;
  paidConversions?: number;
  totalOwedEtb?: number;
  usedBySummary?: string;
  expiresAt: string;
  active: boolean;
  notes: string;
  createdAt: string;
}

export interface AdCampaignItem {
  id: string;
  title: string;
  sponsorName?: string;
  adText: string;
  imageUrl: string;
  ctaUrl: string;
  contractUrl: string;
  placement: 'both' | 'webapp_banner' | 'telegram_broadcast';
  status: 'Scheduled' | 'Active' | 'Paused' | 'Sent' | 'Archived';
  showcase?: boolean;
  startDate: string;
  durationDays: number;
  timesPerDay: number;
  dailyTimes: string[];
  sentSlots: string[];
  lastDeployedAt?: string | null;
  totalBroadcastsSent?: number;
  ctaClicks?: number;
  ctaClickedBySummary?: string;
  scheduledAt: string;
  expiresAt?: string | null;
  createdAt: string;
}

export interface AdminAnnouncementItem {
  id: string;
  title: string;
  message: string;
  linkUrl?: string;
  active: boolean;
  postedByName: string;
  postedByTelegramId: number;
  createdAt: string;
}

export interface CommunityFoodItem {
  id: string;
  name: string;
  brand?: string;
  submittedByName: string;
  submittedByTelegramId: number;
  servingSize: number;
  servingUnit: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  source?: 'Custom Food' | 'Quick Add' | 'Admin';
  status: 'Pending Review' | 'Approved' | 'Rejected';
  createdAt: string;
}

export interface AdminOverviewResponse {
  botUsername?: string;
  eatNow?: {
    dateStr: string;
    timeStr: string;
  };
  stats: {
    totalUsers: number;
    proUsers: number;
    premiumUsers: number;
    trialUsers: number;
    lockedUsers: number;
  };
  promos: PromoCodeItem[];
  ads: AdCampaignItem[];
  communityFoods: CommunityFoodItem[];
  announcements?: AdminAnnouncementItem[];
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
    request<{
      success: boolean;
      profile: UserProfile;
      isPro: boolean;
      access: UserAccessState;
      calculated: CalculatedTargets;
    }>('/api/users/me'),
  updateProfile: (patch: Record<string, unknown>) =>
    request<{
      success: boolean;
      profile: UserProfile;
      isPro: boolean;
      access: UserAccessState;
      calculated: CalculatedTargets;
    }>('/api/users/profile', { method: 'PATCH', body: JSON.stringify(patch) }),
  syncNotion: () =>
    request<{ success: boolean; profile: UserProfile; isPro: boolean; access: UserAccessState }>(
      '/api/users/sync',
      { method: 'POST' }
    ),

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
  shareSnapshotToTelegram: (data: { imageDataUrl: string; caption?: string }) =>
    request<{ success: boolean }>('/api/metrics/share-snapshot', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  hostSnapshot: (imageDataUrl: string) =>
    request<{ success: boolean; id: string; downloadUrl: string; sharePageUrl: string }>(
      '/api/metrics/host-snapshot',
      {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl }),
      }
    ),

  // Pro & Premium Payments
  getProStatus: () => request<{ success: boolean } & ProStatusResponse>('/api/payments/status'),
  verifyWithVerifyEt: (data: {
    plan: PaidPlanTier;
    provider: VerifyEtProvider;
    referenceNumber: string;
  }) =>
    request<{
      success: boolean;
      profile: UserProfile;
      access: UserAccessState;
      pricing: PlanPricing;
      verification: { sandboxMode: boolean; rawStatus: string };
    }>('/api/payments/verify-et', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  createStarsInvoice: (plan: PaidPlanTier = 'pro') =>
    request<{ success: boolean; invoiceUrl: string; payload: string }>('/api/payments/stars-invoice', {
      method: 'POST',
      body: JSON.stringify({ plan }),
    }),
  redeemPromo: (code: string, plan?: PaidPlanTier) =>
    request<{
      success: boolean;
      mode?: 'activated' | 'discount';
      discountPct?: number;
      message?: string;
      profile?: UserProfile;
      access?: UserAccessState;
      pricing?: PlanPricing;
    }>('/api/payments/redeem-promo', {
      method: 'POST',
      body: JSON.stringify({ code, plan }),
    }),
  submitManualProof: (data: {
    plan?: PaidPlanTier;
    reference: string;
    proofUrl?: string;
    amount?: string;
  }) =>
    request<{ success: boolean; adminsNotified: number }>('/api/payments/manual-proof', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Ads & Header Announcements
  getActiveAds: () =>
    request<{ success: boolean; showAds: boolean; ads: AdBanner[] }>('/api/ads/active'),
  trackAdClick: (id: string) =>
    request<{ success: boolean; ctaClicks: number }>(`/api/ads/${id}/click`, {
      method: 'POST',
      keepalive: true,
    }),
  getAnnouncements: () =>
    request<{ success: boolean; announcements: AdminAnnouncementItem[] }>('/api/announcements'),

  // Admin
  adminGetOverview: () =>
    request<{ success: boolean } & AdminOverviewResponse>('/api/admin/overview'),
  adminCreatePromo: (data: {
    code: string;
    effect: 'discount_pct' | 'free_days';
    value: number;
    targetPlan: 'pro' | 'premium' | 'both';
    maxUses: number;
    promoterName?: string;
    payoutPerUseEtb?: number;
    validDays: number;
    notes?: string;
    broadcastNow?: boolean;
  }) =>
    request<{
      success: boolean;
      promo: PromoCodeItem;
      broadcast?: { sentCount: number; totalUsers: number };
    }>('/api/admin/promos', { method: 'POST', body: JSON.stringify(data) }),
  adminUpdatePromoStatus: (id: string, active: boolean) =>
    request<{ success: boolean; promo: PromoCodeItem }>(`/api/admin/promos/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  adminBroadcastPromo: (id: string) =>
    request<{ success: boolean; sentCount: number; totalUsers: number }>(
      `/api/admin/promos/${id}/broadcast`,
      { method: 'POST' }
    ),
  adminDeletePromo: (id: string) =>
    request<{ success: boolean }>(`/api/admin/promos/${id}`, { method: 'DELETE' }),
  adminCreateAd: (data: {
    title: string;
    sponsorName?: string;
    adText: string;
    imageUrl?: string;
    ctaUrl: string;
    contractUrl?: string;
    placement: 'both' | 'webapp_banner' | 'telegram_broadcast';
    showcase?: boolean;
    startDate?: string;
    durationDays: number;
    timesPerDay: number;
    dailyTimes: string[];
    deployNow?: boolean;
  }) =>
    request<{
      success: boolean;
      ad: AdCampaignItem;
      sentCount?: number;
      failedCount?: number;
      lastError?: string;
    }>('/api/admin/ads', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  adminDeployAd: (id: string) =>
    request<{
      success: boolean;
      ad: AdCampaignItem;
      sentCount: number;
      skippedPremiumCount: number;
      failedCount?: number;
      lastError?: string;
    }>(`/api/admin/ads/${id}/deploy`, { method: 'POST' }),
  adminUpdateAdStatus: (id: string, status: AdCampaignItem['status']) =>
    request<{ success: boolean; ad: AdCampaignItem }>(`/api/admin/ads/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  adminUpdateAdShowcase: (id: string, showcase: boolean) =>
    request<{ success: boolean; ad: AdCampaignItem }>(`/api/admin/ads/${id}/showcase`, {
      method: 'PATCH',
      body: JSON.stringify({ showcase }),
    }),
  adminDeleteAd: (id: string) =>
    request<{ success: boolean }>(`/api/admin/ads/${id}`, { method: 'DELETE' }),
  adminCreatePublicFood: (data: {
    name: string;
    brand?: string;
    servingSize: number;
    servingUnit: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }) =>
    request<{ success: boolean; food: CommunityFoodItem }>('/api/admin/foods', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  adminUpdateCommunityFood: (
    id: string,
    status: CommunityFoodItem['status']
  ) =>
    request<{ success: boolean; food: CommunityFoodItem }>(`/api/admin/foods/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  adminDeleteCommunityFood: (id: string) =>
    request<{ success: boolean }>(`/api/admin/foods/${id}`, { method: 'DELETE' }),
  adminCreateAnnouncement: (data: {
    title?: string;
    message: string;
    linkUrl?: string;
    broadcastTelegram?: boolean;
  }) =>
    request<{
      success: boolean;
      announcement: AdminAnnouncementItem;
      broadcast?: { sentCount: number; failedCount: number; totalUsers: number };
    }>('/api/admin/announcements', { method: 'POST', body: JSON.stringify(data) }),
  adminUpdateAnnouncementStatus: (id: string, active: boolean) =>
    request<{ success: boolean; announcement: AdminAnnouncementItem }>(
      `/api/admin/announcements/${id}/status`,
      { method: 'PATCH', body: JSON.stringify({ active }) }
    ),
  adminDeleteAnnouncement: (id: string) =>
    request<{ success: boolean }>(`/api/admin/announcements/${id}`, { method: 'DELETE' }),
};
