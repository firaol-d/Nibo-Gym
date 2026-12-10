import * as crypto from "crypto";
import type { NiboStore } from "../../services/datastore/types.js";
import type { BodyMetric, NutritionLog, UserProfile, WorkoutSession } from "../../types/domain.js";
import type { TelegramUser } from "../auth/telegramAuth.js";
import { shiftIsoDate, todayIsoDate } from "../nutrition/nutritionService.js";
import { isUserProActive, type UserService } from "../users/userService.js";
import { calculateEpley1RM } from "../workouts/workoutService.js";

export interface WeightPoint {
  date: string;
  weightKg: number;
  rolling7DayKg: number;
}

export class MetricsService {
  constructor(private store: NiboStore, private userService: UserService) {}

  async logWeight(
    tgUser: TelegramUser,
    input: {
      recordedDate?: string | undefined;
      weightKg: number;
      bodyFatPct?: number | null | undefined;
      waistCm?: number | null | undefined;
      notes?: string | undefined;
    }
  ): Promise<BodyMetric> {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const metric: BodyMetric = {
      id: `bm-${crypto.randomUUID().slice(0, 8)}`,
      telegramId: tgUser.id,
      recordedDate: input.recordedDate || todayIsoDate(),
      weightKg: Math.round(input.weightKg * 10) / 10,
      bodyFatPct: input.bodyFatPct ?? null,
      waistCm: input.waistCm ?? null,
      notes: input.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    const saved = await this.store.createBodyMetric(metric);
    // Keep user's currentWeightKg synced with latest weigh-in
    if (profile.currentWeightKg !== saved.weightKg) {
      await this.userService.updateProfile(tgUser, { currentWeightKg: saved.weightKg });
    }
    return saved;
  }

  async deleteMetric(telegramId: number, metricId: string): Promise<boolean> {
    return this.store.deleteBodyMetric(telegramId, metricId);
  }

  async getAnalytics(tgUser: TelegramUser, days = 30) {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const isPro = isUserProActive(profile);
    const effectiveDays = isPro ? Math.min(days, 90) : Math.min(days, 14);

    const endDate = todayIsoDate();
    const startDate = shiftIsoDate(endDate, -(effectiveDays - 1));

    const [rawMetrics, sessions, nutritionLogs] = await Promise.all([
      this.store.listBodyMetrics(tgUser.id, 120),
      this.store.listSessions(tgUser.id, isPro ? 100 : 20),
      this.store.listNutritionLogsRange(tgUser.id, startDate, endDate),
    ]);

    // Chronological weight series with 7-day rolling average
    const sortedWeights = [...rawMetrics].sort((a, b) => a.recordedDate.localeCompare(b.recordedDate));
    const weightSeries: WeightPoint[] = sortedWeights.map((m, idx) => {
      const windowStart = Math.max(0, idx - 6);
      const slice = sortedWeights.slice(windowStart, idx + 1);
      const avg = slice.reduce((sum, x) => sum + x.weightKg, 0) / slice.length;
      return {
        date: m.recordedDate,
        weightKg: m.weightKg,
        rolling7DayKg: Math.round(avg * 10) / 10,
      };
    });

    // Weekly muscle volume (last 7 days)
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
    const muscleSets: Record<string, number> = {};
    let weeklyWorkouts = 0;
    let weeklyVolumeKg = 0;

    for (const s of sessions) {
      if (s.startedAt >= sevenDaysAgo) {
        weeklyWorkouts++;
        weeklyVolumeKg += s.totalVolumeKg;
        for (const ex of s.exercises) {
          const workingSets = ex.sets.filter((st) => st.completed && st.type !== "warmup").length;
          if (workingSets > 0) {
            muscleSets[ex.muscleGroup] = (muscleSets[ex.muscleGroup] || 0) + workingSets;
          }
        }
      }
    }

    // Exercise 1RM progression (top 5 most trained exercises)
    const exerciseHistory = new Map<
      string,
      { name: string; points: Array<{ date: string; est1RM: number; topWeight: number }> }
    >();
    const chronologicalSessions = [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    for (const s of chronologicalSessions) {
      const day = s.startedAt.slice(0, 10);
      for (const ex of s.exercises) {
        const completed = ex.sets.filter((st) => st.completed && st.reps > 0);
        if (completed.length === 0) continue;
        let best1RM = 0;
        let topWeight = 0;
        for (const st of completed) {
          const est = calculateEpley1RM(st.weightKg, st.reps);
          if (est > best1RM) best1RM = est;
          if (st.weightKg > topWeight) topWeight = st.weightKg;
        }
        const entry = exerciseHistory.get(ex.exerciseId) || { name: ex.exerciseName, points: [] };
        entry.points.push({ date: day, est1RM: best1RM, topWeight });
        exerciseHistory.set(ex.exerciseId, entry);
      }
    }

    const strengthTrends = Array.from(exerciseHistory.entries())
      .map(([exerciseId, val]) => ({
        exerciseId,
        exerciseName: val.name,
        latest1RM: val.points[val.points.length - 1]?.est1RM ?? 0,
        best1RM: Math.max(...val.points.map((p) => p.est1RM)),
        points: val.points.slice(-12),
      }))
      .sort((a, b) => b.points.length - a.points.length)
      .slice(0, isPro ? 8 : 3);

    // Daily calories series
    const dailyCaloriesMap: Record<string, { calories: number; proteinG: number }> = {};
    for (const l of nutritionLogs) {
      const cur = dailyCaloriesMap[l.loggedDate] || { calories: 0, proteinG: 0 };
      cur.calories += l.calories;
      cur.proteinG += l.proteinG;
      dailyCaloriesMap[l.loggedDate] = cur;
    }
    const calorieSeries = Object.entries(dailyCaloriesMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, val]) => ({
        date,
        calories: Math.round(val.calories),
        proteinG: Math.round(val.proteinG),
        target: profile.calorieTarget,
      }));

    // Consistency streak (consecutive days with workout or nutrition log)
    const activeDates = new Set<string>();
    for (const s of sessions) activeDates.add(s.startedAt.slice(0, 10));
    for (const l of nutritionLogs) activeDates.add(l.loggedDate);

    let streakDays = 0;
    for (let i = 0; i < 60; i++) {
      const checkDate = shiftIsoDate(endDate, -i);
      if (activeDates.has(checkDate)) {
        streakDays++;
      } else if (i === 0) {
        // Allow streak to stay alive if user hasn't logged yet today
        continue;
      } else {
        break;
      }
    }

    // Smart Adaptive Calorie Coach (Pro Feature)
    let coachRecommendation: {
      available: boolean;
      headline: string;
      detail: string;
      suggestedCalories: number | null;
    };

    if (!isPro) {
      coachRecommendation = {
        available: false,
        headline: "Adaptive TDEE Coach (NiboGym Pro)",
        detail: "Unlock automatic weekly calorie adjustments based on your real weight trend vs. intake.",
        suggestedCalories: null,
      };
    } else if (weightSeries.length >= 4 && calorieSeries.length >= 4) {
      const firstAvg = weightSeries[Math.max(0, weightSeries.length - 8)]?.rolling7DayKg ?? profile.currentWeightKg;
      const latestAvg = weightSeries[weightSeries.length - 1]?.rolling7DayKg ?? profile.currentWeightKg;
      const weightDeltaKg = Math.round((latestAvg - firstAvg) * 100) / 100;
      const avgCalories = Math.round(
        calorieSeries.reduce((s, c) => s + c.calories, 0) / calorieSeries.length
      );

      let adjustment = 0;
      let headline = "Right on track";
      let detail = `Your 7-day average weight shifted ${weightDeltaKg >= 0 ? "+" : ""}${weightDeltaKg} kg on ~${avgCalories} kcal/day.`;

      if (profile.goal === "cut" && weightDeltaKg > -0.15) {
        adjustment = -150;
        headline = "Fat loss plateau detected";
        detail = `Weight changed ${weightDeltaKg} kg recently. Consider trimming ~150 kcal/day to ${Math.max(1200, profile.calorieTarget - 150)} kcal.`;
      } else if (profile.goal === "bulk" && weightDeltaKg < 0.1) {
        adjustment = 150;
        headline = "Lean gain stalled";
        detail = `Weight changed ${weightDeltaKg} kg recently. Consider adding ~150 kcal/day to ${profile.calorieTarget + 150} kcal.`;
      }

      coachRecommendation = {
        available: true,
        headline,
        detail,
        suggestedCalories: adjustment !== 0 ? Math.max(1200, profile.calorieTarget + adjustment) : profile.calorieTarget,
      };
    } else {
      coachRecommendation = {
        available: true,
        headline: "Collecting baseline data",
        detail: "Log at least 4 weigh-ins and 4 days of meals for adaptive calorie calibration.",
        suggestedCalories: profile.calorieTarget,
      };
    }

    return {
      isPro,
      streakDays,
      weeklyWorkouts,
      weeklyVolumeKg: Math.round(weeklyVolumeKg),
      muscleSets,
      weightHistory: rawMetrics.slice(0, 30),
      weightSeries: weightSeries.slice(-effectiveDays),
      calorieSeries,
      strengthTrends,
      coachRecommendation,
    };
  }

  async getWeeklyExportData(tgUser: TelegramUser): Promise<{
    profile: UserProfile;
    fromDate: string;
    toDate: string;
    analytics: Awaited<ReturnType<MetricsService["getAnalytics"]>>;
    recentSessions: WorkoutSession[];
    mealDays: Array<{
      date: string;
      totalCalories: number;
      totalProteinG: number;
      totalCarbsG: number;
      totalFatG: number;
      items: NutritionLog[];
    }>;
    avgDailyCalories: number;
    avgDailyProteinG: number;
  }> {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const toDate = todayIsoDate();
    const fromDate = shiftIsoDate(toDate, -6);

    const [analytics, sessions, logs] = await Promise.all([
      this.getAnalytics(tgUser, 30),
      this.store.listSessions(tgUser.id, 30),
      this.store.listNutritionLogsRange(tgUser.id, fromDate, toDate),
    ]);

    const sevenDaysIso = `${fromDate}T00:00:00.000Z`;
    const recentSessions = sessions.filter((s) => s.startedAt >= sevenDaysIso);

    const grouped = new Map<string, NutritionLog[]>();
    for (const log of logs) {
      const arr = grouped.get(log.loggedDate) || [];
      arr.push(log);
      grouped.set(log.loggedDate, arr);
    }

    const mealDays = Array.from(grouped.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, items]) => ({
        date,
        totalCalories: Math.round(items.reduce((s, x) => s + x.calories, 0)),
        totalProteinG: Math.round(items.reduce((s, x) => s + x.proteinG, 0) * 10) / 10,
        totalCarbsG: Math.round(items.reduce((s, x) => s + x.carbsG, 0) * 10) / 10,
        totalFatG: Math.round(items.reduce((s, x) => s + x.fatG, 0) * 10) / 10,
        items,
      }));

    const loggedDaysCount = Math.max(1, mealDays.length);
    const avgDailyCalories =
      mealDays.length === 0
        ? 0
        : Math.round(mealDays.reduce((s, d) => s + d.totalCalories, 0) / loggedDaysCount);
    const avgDailyProteinG =
      mealDays.length === 0
        ? 0
        : Math.round((mealDays.reduce((s, d) => s + d.totalProteinG, 0) / loggedDaysCount) * 10) / 10;

    return {
      profile,
      fromDate,
      toDate,
      analytics,
      recentSessions,
      mealDays,
      avgDailyCalories,
      avgDailyProteinG,
    };
  }
}
