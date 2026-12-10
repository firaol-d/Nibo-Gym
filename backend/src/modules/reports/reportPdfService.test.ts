import { describe, it, expect } from "vitest";
import { createApp } from "../../app.js";
import { JsonStore } from "../../services/datastore/jsonStore.js";
import { generateWeeklyReportPdf } from "./reportPdfService.js";

describe("Weekly PDF Report & Bot Commands", () => {
  it("generates a valid PDF buffer containing fitness and meal intake report", async () => {
    const store = new JsonStore(null);
    const { userService, nutritionService, workoutService, metricsService } = createApp({ store });
    const tgUser = { id: 777111, firstName: "Firaol" };

    const profile = await userService.getOrCreateUser(tgUser);
    await nutritionService.logFoodEntry(tgUser, {
      mealType: "lunch",
      name: "Chicken Breast (Cooked)",
      servings: 2,
      servingLabel: "200 g",
      calories: 330,
      proteinG: 62,
      carbsG: 0,
      fatG: 7.2,
    });
    await workoutService.completeSession(tgUser, {
      name: "Push Day",
      startedAt: new Date().toISOString(),
      durationSeconds: 1800,
      exercises: [
        {
          exerciseId: "ex-bench-barbell",
          exerciseName: "Barbell Bench Press",
          muscleGroup: "Chest",
          restSeconds: 120,
          sets: [{ setNumber: 1, type: "working", weightKg: 80, reps: 8, completed: true }],
        },
      ],
    });

    const data = await metricsService.getWeeklyExportData(tgUser);
    expect(data.mealDays.length).toBe(1);
    expect(data.mealDays[0]?.totalCalories).toBe(330);

    const pdf = await generateWeeklyReportPdf({
      profile,
      fromDate: data.fromDate,
      toDate: data.toDate,
      streakDays: data.analytics.streakDays,
      weeklyWorkouts: data.analytics.weeklyWorkouts,
      weeklyVolumeKg: data.analytics.weeklyVolumeKg,
      muscleSets: data.analytics.muscleSets,
      avgDailyCalories: data.avgDailyCalories,
      avgDailyProteinG: data.avgDailyProteinG,
      coachHeadline: data.analytics.coachRecommendation.headline,
      coachDetail: data.analytics.coachRecommendation.detail,
      recentSessions: data.recentSessions,
      mealDays: data.mealDays,
    });

    expect(pdf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5000);
    expect(pdf.toString("latin1")).toContain("DidactGothic");
  });

  it("handles /eat, /today, /logweight, and /export (text + PDF) via bot", async () => {
    const store = new JsonStore(null);
    const { bot, paymentService } = createApp({ store });

    const apiCalls: Array<{ method: string; text?: string; hasDoc?: boolean }> = [];
    bot.botInfo = {
      id: 9293199885,
      is_bot: true,
      first_name: "NiboGym",
      username: "nibogymbot",
      can_join_groups: true,
      can_read_all_group_messages: false,
      supports_inline_queries: false,
      can_connect_to_business: false,
      has_main_web_app: true,
    };
    bot.api.config.use(async (_prev: any, method: string, payload: any) => {
      apiCalls.push({
        method,
        text: payload?.text ?? payload?.caption,
        hasDoc: Boolean(payload?.document),
      });
      return { ok: true, result: { message_id: apiCalls.length } } as any;
    });

    const sendCmd = async (text: string, updateId: number) => {
      const cmdLen = text.split(" ")[0]!.length;
      await bot.handleUpdate({
        update_id: updateId,
        message: {
          message_id: updateId,
          date: Math.floor(Date.now() / 1000),
          chat: { id: 888222, type: "private", first_name: "Fira" },
          from: { id: 888222, is_bot: false, first_name: "Fira" },
          text,
          entities: [{ offset: 0, length: cmdLen, type: "bot_command" }],
        },
      } as any);
    };

    await sendCmd("/eat 2 eggs and 1 banana", 1);
    await sendCmd("/today", 2);
    await sendCmd("/logweight 75.5", 3);
    await paymentService.activatePro(888222, 30);
    await sendCmd("/export", 4);

    expect(apiCalls.some((c) => c.method === "sendMessage" && c.text?.includes("Whole Egg"))).toBe(true);
    expect(apiCalls.some((c) => c.method === "sendMessage" && c.text?.includes("Today's Fuel"))).toBe(true);
    expect(apiCalls.some((c) => c.method === "sendMessage" && c.text?.includes("75.5 kg"))).toBe(true);
    expect(apiCalls.some((c) => c.method === "sendMessage" && c.text?.includes("Meal Intake (Last 7 Days)"))).toBe(true);
    expect(apiCalls.some((c) => c.method === "sendMessage" && c.text?.includes("Whole Egg (Large)"))).toBe(true);
    expect(apiCalls.some((c) => c.method === "sendDocument" && c.hasDoc)).toBe(true);
  });
});
