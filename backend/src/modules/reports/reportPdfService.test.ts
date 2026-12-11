import { describe, it, expect } from "vitest";
import { createApp } from "../../app.js";
import { JsonStore } from "../../services/datastore/jsonStore.js";
import { generateWeeklyReportPdf } from "./reportPdfService.js";

describe("Weekly PDF Report, Meal Table & Phone Onboarding", () => {
  it("generates a valid Century Gothic PDF table report with meal subtotals and daily total", async () => {
    const store = new JsonStore(null);
    const { userService, nutritionService, workoutService, metricsService } = createApp({ store });
    const tgUser = { id: 777111, firstName: "Firaol", lastName: "Dagne" };

    await userService.setPhoneAndIdentity(tgUser, "+251911223344");
    await nutritionService.logFoodEntry(tgUser, {
      mealType: "breakfast",
      name: "Whole Egg (Large)",
      servings: 2,
      servingLabel: "2 eggs",
      calories: 144,
      proteinG: 12.6,
      carbsG: 0.8,
      fatG: 9.6,
    });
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
    expect(data.mealDays[0]?.totalCalories).toBe(474);

    const pdf = await generateWeeklyReportPdf({
      profile: data.profile,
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

  it("asks for phone number on /start, saves Telegram name + phone, and exports grouped meals + PDF", async () => {
    const store = new JsonStore(null);
    const { bot, paymentService, userService } = createApp({ store });

    const apiCalls: Array<{ method: string; text?: string; hasDoc?: boolean; replyMarkup?: any }> = [];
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
        replyMarkup: payload?.reply_markup,
      });
      return { ok: true, result: { message_id: apiCalls.length } } as any;
    });

    const tgId = 888222;
    const fromUser = { id: tgId, is_bot: false, first_name: "Firaol", last_name: "Dagne" };

    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: Math.floor(Date.now() / 1000),
        chat: { id: tgId, type: "private", first_name: "Firaol" },
        from: fromUser,
        text: "/start",
        entities: [{ offset: 0, length: 6, type: "bot_command" }],
      },
    } as any);

    expect(apiCalls[0]?.text).toContain("Share My Phone Number");
    expect(apiCalls[0]?.replyMarkup?.keyboard?.[0]?.[0]?.request_contact).toBe(true);

    await bot.handleUpdate({
      update_id: 2,
      message: {
        message_id: 2,
        date: Math.floor(Date.now() / 1000),
        chat: { id: tgId, type: "private", first_name: "Firaol" },
        from: fromUser,
        contact: { phone_number: "+251911223344", first_name: "Firaol", user_id: tgId },
      },
    } as any);

    const savedUser = await userService.getOrCreateUser({ id: tgId, firstName: "Firaol" });
    expect(savedUser.phone).toBe("+251911223344");
    expect(savedUser.firstName).toBe("Firaol");

    await bot.handleUpdate({
      update_id: 3,
      message: {
        message_id: 3,
        date: Math.floor(Date.now() / 1000),
        chat: { id: tgId, type: "private", first_name: "Firaol" },
        from: fromUser,
        text: "/eat breakfast: 2 eggs and 1 banana",
        entities: [{ offset: 0, length: 4, type: "bot_command" }],
      },
    } as any);

    await paymentService.activatePro(tgId, 30);

    await bot.handleUpdate({
      update_id: 4,
      message: {
        message_id: 4,
        date: Math.floor(Date.now() / 1000),
        chat: { id: tgId, type: "private", first_name: "Firaol" },
        from: fromUser,
        text: "/export",
        entities: [{ offset: 0, length: 7, type: "bot_command" }],
      },
    } as any);

    const exportMsg = apiCalls.find(
      (c) => c.method === "sendMessage" && c.text?.includes("Meal Intake (Last 7 Days)")
    );
    expect(exportMsg?.text).toContain("Breakfast:");
    expect(exportMsg?.text).toContain("Whole Egg (Large)");
    expect(exportMsg?.text).toContain("Breakfast Total:");
    expect(exportMsg?.text).toContain("Day Total:");
    expect(apiCalls.some((c) => c.method === "sendDocument" && c.hasDoc)).toBe(true);
  });
});
