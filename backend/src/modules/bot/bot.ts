import { Bot } from "grammy";
import { env } from "../../config/env.js";
import type { MetricsService } from "../metrics/metricsService.js";
import type { NutritionService } from "../nutrition/nutritionService.js";
import { parseIdList, type PaymentService } from "../payments/paymentService.js";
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
  { command: "pro", description: "Upgrade to NiboGym Pro" },
  { command: "export", description: "Export weekly summary to chat (Pro)" },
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

export function createBot(options: BotDependencies = {}): Bot {
  const token = options.token || env.TELEGRAM_BOT_TOKEN || "123456:placeholder";
  const bot = new Bot(token);

  bot.command("start", async (ctx) => {
    const firstName = ctx.from?.first_name || "Athlete";
    if (ctx.from && deps.userService) {
      await deps.userService
        .getOrCreateUser({
          id: ctx.from.id,
          firstName,
          lastName: ctx.from.last_name,
          username: ctx.from.username,
        })
        .catch(() => {});
    }

    const webAppUrl = env.WEBAPP_URL;
    const replyMarkup =
      webAppUrl && webAppUrl.startsWith("https://")
        ? {
            inline_keyboard: [[{ text: "🏋️ Open NiboGym", web_app: { url: webAppUrl } }]],
          }
        : undefined;

    await ctx.reply(
      `👋 *Welcome to NiboGym, ${firstName}!*\n\n` +
        `Track workouts, progressive overload, daily calories, macros, and body metrics — all synced cleanly to your Notion workspace.\n\n` +
        `*Quick Chat Commands:*\n` +
        `• \`/today\` — Live calorie & macro summary\n` +
        `• \`/eat 2 eggs and 50g oats\` — Quick log food\n` +
        `• \`/logweight 75.4\` — Log today's weigh-in\n` +
        `• \`/pro\` — Unlock NiboGym Pro\n` +
        `• \`/export\` — Weekly fitness report (Pro)`,
      {
        parse_mode: "Markdown",
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }
    );
  });

  bot.command("today", async (ctx) => {
    if (!ctx.from || !deps.nutritionService) {
      return ctx.reply("Nutrition service is initializing. Please try again in a moment.");
    }
    const tgUser = {
      id: ctx.from.id,
      firstName: ctx.from.first_name || "Athlete",
      lastName: ctx.from.last_name,
      username: ctx.from.username,
    };
    const summary = await deps.nutritionService.getDailySummary(tgUser);
    const remaining = summary.targets.calories - summary.consumed.calories;

    await ctx.reply(
      `📊 *Today's Fuel (${summary.date})*\n\n` +
        `🔥 *Calories:* ${summary.consumed.calories} / ${summary.targets.calories} kcal (${remaining >= 0 ? `${remaining} left` : `${Math.abs(remaining)} over`})\n` +
        `🥩 *Protein:* ${summary.consumed.proteinG}g / ${summary.targets.proteinG}g\n` +
        `🍚 *Carbs:* ${summary.consumed.carbsG}g / ${summary.targets.carbsG}g\n` +
        `🥑 *Fat:* ${summary.consumed.fatG}g / ${summary.targets.fatG}g\n` +
        `💧 *Water:* ${summary.consumed.waterMl} / ${summary.targets.waterMl} ml`,
      { parse_mode: "Markdown" }
    );
  });

  bot.command("eat", async (ctx) => {
    if (!ctx.from || !deps.nutritionService) return;
    const text = (ctx.match || "").trim();
    if (!text) {
      return ctx.reply(
        "Usage: `/eat 2 eggs and 50g oats`\nYou can also specify a meal: `/eat lunch: 200g chicken breast and 150g white rice`",
        { parse_mode: "Markdown" }
      );
    }

    const tgUser = {
      id: ctx.from.id,
      firstName: ctx.from.first_name || "Athlete",
      lastName: ctx.from.last_name,
      username: ctx.from.username,
    };

    const result = await deps.nutritionService.logNaturalText(tgUser, text);
    if (result.logged.length === 0) {
      return ctx.reply(
        `🤔 I couldn't match "${text}" to any known foods yet. Try simpler names like \`2 eggs\`, \`150g chicken breast\`, \`1 banana\`, or log it inside the Mini App!`,
        { parse_mode: "Markdown" }
      );
    }

    const summary = await deps.nutritionService.getDailySummary(tgUser);
    const remaining = summary.targets.calories - summary.consumed.calories;
    const lines = result.logged
      .map((l) => `• *${l.name}* (${l.servingLabel}) — ${l.calories} kcal (${l.proteinG}g P)`)
      .join("\n");
    const unmatchedNote =
      result.unmatched.length > 0 ? `\n⚠️ Skipped unrecognized: _${result.unmatched.join(", ")}_` : "";

    await ctx.reply(
      `🍽️ *Logged to ${result.mealType}:*\n${lines}${unmatchedNote}\n\n` +
        `🔥 *Today:* ${summary.consumed.calories} / ${summary.targets.calories} kcal (${remaining >= 0 ? `${remaining} left` : `${Math.abs(remaining)} over`})`,
      { parse_mode: "Markdown" }
    );
  });

  bot.command("logweight", async (ctx) => {
    if (!ctx.from || !deps.metricsService) return;
    const raw = (ctx.match || "").trim();
    const kg = parseFloat(raw);
    if (!Number.isFinite(kg) || kg < 25 || kg > 350) {
      return ctx.reply("Usage: `/logweight 75.4` (weight in kg between 25 and 350)", {
        parse_mode: "Markdown",
      });
    }
    const metric = await deps.metricsService.logWeight(
      {
        id: ctx.from.id,
        firstName: ctx.from.first_name || "Athlete",
        lastName: ctx.from.last_name,
        username: ctx.from.username,
      },
      { weightKg: kg }
    );
    await ctx.reply(`⚖️ Logged *${metric.weightKg} kg* for ${metric.recordedDate}.`, {
      parse_mode: "Markdown",
    });
  });

  bot.command("pro", async (ctx) => {
    if (!ctx.from) return;
    const profile = deps.userService
      ? await deps.userService.getOrCreateUser({
          id: ctx.from.id,
          firstName: ctx.from.first_name || "Athlete",
          lastName: ctx.from.last_name,
          username: ctx.from.username,
        })
      : null;

    if (profile && isUserProActive(profile)) {
      return ctx.reply(
        `✨ *You already have NiboGym Pro active!*` +
          (profile.proExpiresAt ? `\nValid until: ${profile.proExpiresAt.slice(0, 10)}` : ""),
        { parse_mode: "Markdown" }
      );
    }

    await ctx.replyWithInvoice(
      "NiboGym Pro (30 Days)",
      "Unlock Adaptive TDEE Coach, unlimited custom splits & saved meals, 90-day analytics, plate calculator & Telegram weekly reports.",
      `nibogym_pro:${ctx.from.id}:${Date.now()}`,
      "XTR",
      [{ label: `NiboGym Pro (${env.PRO_DURATION_DAYS} days)`, amount: env.PRO_STARS_PRICE }]
    );
  });

  bot.command("export", async (ctx) => {
    if (!ctx.from || !deps.userService || !deps.metricsService) return;
    const tgUser = {
      id: ctx.from.id,
      firstName: ctx.from.first_name || "Athlete",
      lastName: ctx.from.last_name,
      username: ctx.from.username,
    };
    const profile = await deps.userService.getOrCreateUser(tgUser);
    if (!isUserProActive(profile)) {
      return ctx.reply("🔒 Weekly Telegram exports require *NiboGym Pro*. Run `/pro` to upgrade!", {
        parse_mode: "Markdown",
      });
    }

    const analytics = await deps.metricsService.getAnalytics(tgUser, 30);
    const muscleLines = Object.entries(analytics.muscleSets)
      .map(([m, sets]) => `• ${m}: ${sets} working sets`)
      .join("\n");

    await ctx.reply(
      `📈 *NiboGym Pro Weekly Report*\n\n` +
        `🔥 *Streak:* ${analytics.streakDays} days\n` +
        `🏋️ *7-Day Workouts:* ${analytics.weeklyWorkouts}\n` +
        `🧱 *7-Day Volume:* ${analytics.weeklyVolumeKg.toLocaleString()} kg\n` +
        `⚖️ *Current Weight:* ${profile.currentWeightKg} kg\n\n` +
        `*Muscle Sets (Last 7 Days):*\n${muscleLines || "• No sets logged this week yet"}\n\n` +
        `🤖 *Coach Insight:* ${analytics.coachRecommendation.headline} — ${analytics.coachRecommendation.detail}`,
      { parse_mode: "Markdown" }
    );
  });

  // Telegram Stars Checkout Verification
  bot.on("pre_checkout_query", async (ctx) => {
    await ctx.answerPreCheckoutQuery(true);
  });

  bot.on("message:successful_payment", async (ctx) => {
    const payment = ctx.message?.successful_payment;
    if (!payment || !ctx.from || !deps.paymentService) return;
    await deps.paymentService.recordStarsSuccess(
      ctx.from.id,
      payment.telegram_payment_charge_id,
      payment.total_amount
    );
    await ctx.reply(
      `🎉 *Welcome to NiboGym Pro!*\nYour ${env.PRO_DURATION_DAYS}-day Pro membership is now active. Reopen the Mini App to use all Pro features!`,
      { parse_mode: "Markdown" }
    );
  });

  // Admin approval buttons for manual payment proofs
  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data || "";
    if (!data.startsWith("pro_appr:") && !data.startsWith("pro_rej:")) return;

    const adminIds = parseIdList(env.TELEGRAM_ADMIN_CHAT_IDS);
    if (!ctx.from || (adminIds.length > 0 && !adminIds.includes(ctx.from.id))) {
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

  bot.catch((err) => {
    console.error("GrammY bot error:", err.error);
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
