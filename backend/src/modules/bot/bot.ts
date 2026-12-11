import { Bot, InputFile, Keyboard } from "grammy";
import { env } from "../../config/env.js";
import type { MealType, NutritionLog, UserProfile } from "../../types/domain.js";
import type { MetricsService } from "../metrics/metricsService.js";
import type { NutritionService } from "../nutrition/nutritionService.js";
import { parseIdList, type PaymentService } from "../payments/paymentService.js";
import { generateWeeklyReportPdf } from "../reports/reportPdfService.js";
import { isUserProActive, type UserService } from "../users/userService.js";
import type { WorkoutService } from "../workouts/workoutService.js";

export interface BotDependencies {
  token?: string | undefined;
  userService?: UserService | undefined;
  workoutService?: WorkoutService | undefined;
  nutritionService?: NutritionService | undefined;
  metricsService?: MetricsService | undefined;
  paymentService?: PaymentService | undefined;
}

export const BOT_COMMANDS = [
  { command: "start", description: "Open NiboGym Mini App" },
  { command: "today", description: "Today's calories, macros & water" },
  { command: "eat", description: "Quick log food (e.g. /eat 2 eggs and 50g oats)" },
  { command: "logweight", description: "Quick log morning weight (e.g. /logweight 75.4)" },
  { command: "promo", description: "Apply a promoter / referral promo code" },
  { command: "pro", description: "Upgrade to NiboGym Pro" },
  { command: "export", description: "Export weekly summary + PDF report (Pro)" },
];

export const BOT_SHORT_DESCRIPTION =
  "NiboGym: Track gym workouts, progressive overload, calories, macros & body progress — synced with Notion.";

export const BOT_DESCRIPTION =
  "🏋️ Welcome to NiboGym — your Gym, Calorie & Progress Coach!\n\n" +
  "How to start:\n" +
  "1. Tap START & share your phone number.\n" +
  "2. Open NiboGym Mini App & set goals in Progress → Goals.\n" +
  "3. Log sets, rest timer & PRs in Train.\n" +
  "4. Track meals & water in Fuel.\n\n" +
  "Commands:\n" +
  "• /today — Calories, macros & water\n" +
  "• /eat 2 eggs and 1 banana — Log food\n" +
  "• /logweight 75.5 — Log weight\n" +
  "• /export — Weekly report + PDF (Pro)\n" +
  "• /pro — Upgrade";

const MEAL_ORDER: Array<{ type: MealType; label: string; emoji: string }> = [
  { type: "breakfast", label: "Breakfast", emoji: "🌅" },
  { type: "lunch", label: "Lunch", emoji: "☀️" },
  { type: "dinner", label: "Dinner", emoji: "🌙" },
  { type: "snack", label: "Snacks", emoji: "🍎" },
];

let botInstance: Bot | null = null;
let deps: BotDependencies = {};

export function configureBotDependencies(nextDeps: BotDependencies) {
  deps = { ...deps, ...nextDeps };
}

export function hasRealBotToken(token = env.TELEGRAM_BOT_TOKEN): boolean {
  return Boolean(
    token &&
      token !== "test-bot-token" &&
      !token.startsWith("REPLACE_") &&
      !token.includes("YourBotTokenHere") &&
      token.includes(":")
  );
}

export function shouldUseWebhook(): boolean {
  const isProduction = env.NODE_ENV === "production";
  const hasHttpsUrl = Boolean(env.WEBAPP_URL && env.WEBAPP_URL.startsWith("https://"));
  return (
    env.USE_WEBHOOK === "true" ||
    (env.USE_WEBHOOK === "auto" && isProduction && hasHttpsUrl)
  );
}

async function replySafe(ctx: any, text: string, options: Record<string, any> = {}) {
  try {
    return await ctx.reply(text, { parse_mode: "Markdown", ...options });
  } catch (err: any) {
    if (String(err?.description || err?.message || "").toLowerCase().includes("parse entities")) {
      const { parse_mode: _ignored, ...rest } = options;
      return await ctx.reply(text.replace(/[*_`]/g, ""), rest);
    }
    throw err;
  }
}

function buildTgUser(from: NonNullable<any>) {
  return {
    id: from.id,
    firstName: from.first_name || "Athlete",
    lastName: from.last_name,
    username: from.username,
  };
}

async function sendMainWelcome(ctx: any, profile: UserProfile) {
  const fullName = `${profile.firstName} ${profile.lastName || ""}`.trim();
  const webAppUrl = env.WEBAPP_URL;
  const replyMarkup =
    webAppUrl && webAppUrl.startsWith("https://")
      ? {
          inline_keyboard: [[{ text: "🏋️ Open NiboGym", web_app: { url: webAppUrl } }]],
        }
      : undefined;

  await replySafe(
    ctx,
    `👋 *Welcome to NiboGym, ${fullName}!*\n\n` +
      `Track workouts, progressive overload, daily calories, macros, and body metrics — all synced cleanly to your Notion workspace.\n\n` +
      `*Quick Chat Commands:*\n` +
      `• \`/today\` — Live calorie & macro summary\n` +
      `• \`/eat 2 eggs and 50g oats\` — Quick log food\n` +
      `• \`/logweight 75.4\` — Log today's weigh-in\n` +
      `• \`/pro\` — Unlock NiboGym Pro\n` +
      `• \`/export\` — Weekly fitness & meal table + PDF (Pro)`,
    replyMarkup ? { reply_markup: replyMarkup } : {}
  );
}

function formatDayMealsText(day: {
  date: string;
  totalCalories: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  items: NutritionLog[];
}): string {
  const sections: string[] = [`📅 *${day.date}*`];

  for (const meal of MEAL_ORDER) {
    const mealItems = day.items.filter((it) => it.mealType === meal.type);
    if (mealItems.length === 0) continue;

    const mCal = Math.round(mealItems.reduce((s, x) => s + x.calories, 0));
    const mPro = Math.round(mealItems.reduce((s, x) => s + x.proteinG, 0) * 10) / 10;
    const mCarb = Math.round(mealItems.reduce((s, x) => s + x.carbsG, 0) * 10) / 10;
    const mFat = Math.round(mealItems.reduce((s, x) => s + x.fatG, 0) * 10) / 10;

    sections.push(`${meal.emoji} *${meal.label}:*`);
    for (const it of mealItems) {
      sections.push(
        `  • *${it.name}* (${it.servingLabel}) — ${it.calories} kcal (P ${it.proteinG}g / C ${it.carbsG}g / F ${it.fatG}g)`
      );
    }
    sections.push(`  _${meal.label} Total:_ ${mCal} kcal (P ${mPro}g / C ${mCarb}g / F ${mFat}g)`);
  }

  sections.push(
    `📊 *Day Total:* ${day.totalCalories} kcal (P ${day.totalProteinG}g / C ${day.totalCarbsG}g / F ${day.totalFatG}g)`
  );
  return sections.join("\n");
}

export function createBot(options: BotDependencies = {}): Bot {
  const token = options.token || env.TELEGRAM_BOT_TOKEN || "123456:placeholder";
  const bot = new Bot(token);

  bot.command("start", async (ctx) => {
    if (!ctx.from) return;
    const tgUser = buildTgUser(ctx.from);
    const fullName = `${tgUser.firstName} ${tgUser.lastName || ""}`.trim();
    const startParam = (typeof ctx.match === "string" ? ctx.match : "").trim().toUpperCase();

    let profile = deps.userService
      ? await deps.userService.getOrCreateUser(tgUser).catch(() => null)
      : null;

    let promoNote: string | null = null;
    if (startParam && deps.paymentService && /^[A-Z0-9_-]{2,40}$/.test(startParam)) {
      try {
        const res = await deps.paymentService.redeemPromoCode(tgUser, startParam);
        promoNote = `🎟️ *Promo ${startParam} applied!* ${res.message}`;
        if (res.profile) profile = res.profile;
      } catch (err: any) {
        // Ignore already-redeemed silently on repeat /start; show note only if helpful
        const errMsg = String(err?.message || "");
        if (!errMsg.toLowerCase().includes("already redeemed")) {
          promoNote = `ℹ️ Promo \`${startParam}\`: ${errMsg}`;
        }
      }
    }

    if (profile && !profile.phone) {
      const contactKeyboard = new Keyboard()
        .requestContact("📱 Share My Phone Number")
        .resized()
        .oneTime();

      await replySafe(
        ctx,
        `👋 *Welcome to NiboGym, ${fullName}!*\n\n` +
          (promoNote ? `${promoNote}\n\n` : "") +
          `Before we begin, please tap *📱 Share My Phone Number* below (or type your phone number) to complete your athlete profile.`,
        { reply_markup: contactKeyboard }
      );
      return;
    }

    if (promoNote) {
      await replySafe(ctx, promoNote);
    }

    if (profile) {
      await sendMainWelcome(ctx, profile);
    } else {
      await sendMainWelcome(ctx, {
        telegramId: tgUser.id,
        firstName: tgUser.firstName,
        lastName: tgUser.lastName,
        username: tgUser.username,
        age: 26,
        sex: "male",
        heightCm: 175,
        currentWeightKg: 75,
        targetWeightKg: 75,
        activityLevel: "moderate",
        goal: "maintain",
        units: "metric",
        calorieTarget: 2400,
        proteinTargetG: 160,
        carbsTargetG: 250,
        fatTargetG: 75,
        waterTargetMl: 2500,
        remindersEnabled: true,
        plan: "free",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  });

  // Handle shared Telegram contact phone number
  bot.on("message:contact", async (ctx) => {
    if (!ctx.from || !deps.userService) return;
    const contact = ctx.message.contact;
    const tgUser = buildTgUser(ctx.from);
    const updated = await deps.userService.setPhoneAndIdentity(tgUser, contact.phone_number);

    await replySafe(
      ctx,
      `✅ Thanks *${updated.firstName}*! Your phone number (\`${updated.phone}\`) has been saved.`,
      { reply_markup: { remove_keyboard: true } }
    );
    await sendMainWelcome(ctx, updated);
  });

  bot.command("today", async (ctx) => {
    if (!ctx.from || !deps.nutritionService) {
      return ctx.reply("Nutrition service is initializing. Please try again in a moment.");
    }
    const tgUser = buildTgUser(ctx.from);
    const summary = await deps.nutritionService.getDailySummary(tgUser);
    const remaining = summary.targets.calories - summary.consumed.calories;

    await replySafe(
      ctx,
      `📊 *Today's Fuel (${summary.date})*\n\n` +
        `🔥 *Calories:* ${summary.consumed.calories} / ${summary.targets.calories} kcal (${remaining >= 0 ? `${remaining} left` : `${Math.abs(remaining)} over`})\n` +
        `🥩 *Protein:* ${summary.consumed.proteinG}g / ${summary.targets.proteinG}g\n` +
        `🍚 *Carbs:* ${summary.consumed.carbsG}g / ${summary.targets.carbsG}g\n` +
        `🥑 *Fat:* ${summary.consumed.fatG}g / ${summary.targets.fatG}g\n` +
        `💧 *Water:* ${summary.consumed.waterMl} / ${summary.targets.waterMl} ml`
    );
  });

  bot.command("eat", async (ctx) => {
    if (!ctx.from || !deps.nutritionService) return;
    const text = (ctx.match || "").trim();
    if (!text) {
      return replySafe(
        ctx,
        "Usage: `/eat 2 eggs and 50g oats`\nYou can also specify a meal: `/eat lunch: 200g chicken breast and 150g white rice`"
      );
    }

    const tgUser = buildTgUser(ctx.from);
    const result = await deps.nutritionService.logNaturalText(tgUser, text);
    if (result.logged.length === 0) {
      return replySafe(
        ctx,
        `🤔 I couldn't match "${text}" to any known foods yet. Try simpler names like \`2 eggs\`, \`150g chicken breast\`, \`1 banana\`, or log it inside the Mini App!`
      );
    }

    const summary = await deps.nutritionService.getDailySummary(tgUser);
    const remaining = summary.targets.calories - summary.consumed.calories;
    const lines = result.logged
      .map((l) => `• *${l.name}* (${l.servingLabel}) — ${l.calories} kcal (${l.proteinG}g P)`)
      .join("\n");
    const unmatchedNote =
      result.unmatched.length > 0 ? `\n⚠️ Skipped unrecognized: _${result.unmatched.join(", ")}_` : "";

    await replySafe(
      ctx,
      `🍽️ *Logged to ${result.mealType}:*\n${lines}${unmatchedNote}\n\n` +
        `🔥 *Today:* ${summary.consumed.calories} / ${summary.targets.calories} kcal (${remaining >= 0 ? `${remaining} left` : `${Math.abs(remaining)} over`})`
    );
  });

  bot.command("logweight", async (ctx) => {
    if (!ctx.from || !deps.metricsService) return;
    const raw = (ctx.match || "").trim();
    const kg = parseFloat(raw);
    if (!Number.isFinite(kg) || kg < 25 || kg > 350) {
      return replySafe(ctx, "Usage: `/logweight 75.4` (weight in kg between 25 and 350)");
    }
    const metric = await deps.metricsService.logWeight(buildTgUser(ctx.from), { weightKg: kg });
    await replySafe(ctx, `⚖️ Logged *${metric.weightKg} kg* for ${metric.recordedDate}.`);
  });

  bot.command("promo", async (ctx) => {
    if (!ctx.from || !deps.paymentService) return;
    const code = (typeof ctx.match === "string" ? ctx.match : "").trim();
    if (!code) {
      return replySafe(ctx, "Usage: `/promo CODE` (example: `/promo NIBO50`)");
    }
    try {
      const result = await deps.paymentService.redeemPromoCode(buildTgUser(ctx.from), code);
      await replySafe(ctx, `🎟️ *Promo Applied!*\n${result.message}`);
    } catch (err: any) {
      await replySafe(ctx, `⚠️ ${err?.message || "Could not apply promo code."}`);
    }
  });

  bot.command("pro", async (ctx) => {
    if (!ctx.from) return;
    const profile = deps.userService
      ? await deps.userService.getOrCreateUser(buildTgUser(ctx.from))
      : null;

    if (profile && isUserProActive(profile)) {
      return replySafe(
        ctx,
        `✨ *You already have NiboGym Pro active!*` +
          (profile.proExpiresAt ? `\nValid until: ${profile.proExpiresAt.slice(0, 10)}` : "")
      );
    }

    await ctx.replyWithInvoice(
      "NiboGym Pro (30 Days)",
      "Unlock Adaptive TDEE Coach, unlimited custom splits & saved meals, 90-day analytics, plate calculator & Telegram weekly PDF reports.",
      `nibogym_pro:${ctx.from.id}:${Date.now()}`,
      "XTR",
      [{ label: `NiboGym Pro (${env.PRO_DURATION_DAYS} days)`, amount: env.PRO_STARS_PRICE }]
    );
  });

  bot.command("export", async (ctx) => {
    if (!ctx.from || !deps.userService || !deps.metricsService) return;
    const tgUser = buildTgUser(ctx.from);
    const profile = await deps.userService.getOrCreateUser(tgUser);
    if (!isUserProActive(profile)) {
      return replySafe(
        ctx,
        "🔒 Weekly Telegram & PDF exports require *NiboGym Pro*. Run `/pro` to upgrade!"
      );
    }

    const report = await deps.metricsService.getWeeklyExportData(tgUser);
    const { analytics, mealDays, avgDailyCalories, avgDailyProteinG, recentSessions, fromDate, toDate } =
      report;

    const muscleLines = Object.entries(analytics.muscleSets)
      .map(([m, sets]) => `• ${m}: ${sets} working sets`)
      .join("\n");

    const mealLines =
      mealDays.length === 0
        ? "• No meals logged in the past 7 days"
        : mealDays.map(formatDayMealsText).join("\n\n");

    const textReport =
      `📈 *NiboGym Pro Weekly Report (${fromDate} → ${toDate})*\n\n` +
      `🔥 *Streak:* ${analytics.streakDays} days\n` +
      `🏋️ *7-Day Workouts:* ${analytics.weeklyWorkouts}\n` +
      `🧱 *7-Day Volume:* ${analytics.weeklyVolumeKg.toLocaleString()} kg\n` +
      `⚖️ *Current Weight:* ${profile.currentWeightKg} kg\n` +
      `🥗 *7-Day Avg Intake:* ${avgDailyCalories} kcal/day (${avgDailyProteinG}g protein)\n\n` +
      `*Muscle Sets (Last 7 Days):*\n${muscleLines || "• No sets logged this week yet"}\n\n` +
      `*Meal Intake (Last 7 Days):*\n${mealLines}\n\n` +
      `🤖 *Coach Insight:* ${analytics.coachRecommendation.headline} — ${analytics.coachRecommendation.detail}`;

    await replySafe(
      ctx,
      textReport.length > 3900
        ? `${textReport.slice(0, 3850)}\n\n_...truncated, full meal table in attached PDF!_`
        : textReport
    );

    const pdfBuffer = await generateWeeklyReportPdf({
      profile,
      fromDate,
      toDate,
      streakDays: analytics.streakDays,
      weeklyWorkouts: analytics.weeklyWorkouts,
      weeklyVolumeKg: analytics.weeklyVolumeKg,
      muscleSets: analytics.muscleSets,
      avgDailyCalories,
      avgDailyProteinG,
      coachHeadline: analytics.coachRecommendation.headline,
      coachDetail: analytics.coachRecommendation.detail,
      recentSessions,
      mealDays,
    });

    await ctx.replyWithDocument(
      new InputFile(pdfBuffer, `NiboGym_Report_${toDate}.pdf`),
      { caption: `📄 NiboGym Pro Weekly Fitness & Meal Intake Table (${fromDate} to ${toDate})` }
    );
  });

  // Allow typed phone numbers if user is completing onboarding without tapping Contact button
  bot.on("message:text", async (ctx, next) => {
    const text = (ctx.message.text || "").trim();
    if (!text || text.startsWith("/") || !ctx.from || !deps.userService) {
      return next();
    }
    const looksLikePhone = /^\+?[\d\s\-()]{7,20}$/.test(text);
    if (!looksLikePhone) return next();

    const tgUser = buildTgUser(ctx.from);
    const existing = await deps.userService.getOrCreateUser(tgUser);
    if (existing.phone) return next();

    const updated = await deps.userService.setPhoneAndIdentity(tgUser, text);
    await replySafe(
      ctx,
      `✅ Thanks *${updated.firstName}*! Your phone number (\`${updated.phone}\`) has been saved.`,
      { reply_markup: { remove_keyboard: true } }
    );
    await sendMainWelcome(ctx, updated);
  });

  bot.on("pre_checkout_query", async (ctx) => {
    await ctx.answerPreCheckoutQuery(true);
  });

  bot.on("message:successful_payment", async (ctx) => {
    const payment = ctx.message?.successful_payment;
    if (!payment || !ctx.from || !deps.paymentService) return;
    const res = await deps.paymentService.recordStarsSuccess(
      ctx.from.id,
      payment.telegram_payment_charge_id,
      payment.total_amount,
      payment.invoice_payload
    );
    const label = res.profile.plan === "premium" ? "Premium (Ad-Free)" : "Pro";
    await replySafe(
      ctx,
      `🎉 *Welcome to NiboGym ${label}!*\nYour ${env.PRO_DURATION_DAYS}-day ${label} membership is now active immediately. Reopen the Mini App to continue!`
    );
  });

  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data || "";
    if (!data.startsWith("pro_appr:") && !data.startsWith("pro_rej:")) return;

    const adminIds = parseIdList(env.TELEGRAM_ADMIN_CHAT_IDS);
    if (!ctx.from || !adminIds.includes(ctx.from.id)) {
      return ctx.answerCallbackQuery({ text: "Unauthorized: Admin only.", show_alert: true });
    }

    const approve = data.startsWith("pro_appr:");
    const paymentId = data.split(":")[1];
    if (!paymentId || !deps.paymentService) {
      return ctx.answerCallbackQuery({ text: "Invalid payment ID.", show_alert: true });
    }

    const updated = await deps.paymentService.resolveManualProof(paymentId, approve);
    await ctx.answerCallbackQuery({
      text: approve ? "✅ NiboGym Pro approved!" : "❌ Payment declined.",
    });
    if (updated) {
      await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } }).catch(() => {});
    }
  });

  bot.catch(async (err) => {
    console.error("GrammY bot error:", err.error);
    try {
      if (err.ctx?.chat?.id) {
        await err.ctx.reply("⚠️ Something went wrong handling that command. Please try again.");
      }
    } catch {
      // ignore nested reply errors
    }
  });

  return bot;
}

export function getBot(options: BotDependencies = {}): Bot {
  if (Object.keys(options).length > 0) {
    configureBotDependencies(options);
  }
  if (!botInstance) {
    botInstance = createBot(deps);
  }
  return botInstance;
}
