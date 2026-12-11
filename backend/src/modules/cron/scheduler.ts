import cron from "node-cron";
import type { NiboStore } from "../../services/datastore/types.js";
import type { AdService } from "../ads/adService.js";
import type { NutritionService } from "../nutrition/nutritionService.js";
import type { WorkoutReminderService } from "../workouts/reminderService.js";

export function startScheduler(params: {
  store: NiboStore;
  nutritionService: NutritionService;
  adService?: AdService | undefined;
  reminderService?: WorkoutReminderService | undefined;
  bot: any;
}) {
  const { store, nutritionService, adService, reminderService, bot } = params;

  // Daily 20:00 evening check-in reminder for users with reminders enabled
  const dailyTask = cron.schedule("0 20 * * *", async () => {
    try {
      const users = await store.listUsersWithReminders();
      for (const user of users) {
        const summary = await nutritionService.getDailySummary({
          id: user.telegramId,
          firstName: user.firstName,
        });
        const remaining = summary.targets.calories - summary.consumed.calories;
        if (summary.logs.length === 0) {
          await bot.api
            .sendMessage(
              user.telegramId,
              `🏋️ *NiboGym Evening Check-In*\nYou haven't logged meals today yet. Your target is ${summary.targets.calories} kcal (${summary.targets.proteinG}g protein).`,
              { parse_mode: "Markdown" }
            )
            .catch(() => {});
        } else if (remaining > 150) {
          await bot.api
            .sendMessage(
              user.telegramId,
              `🍽️ *NiboGym Fuel Check*: You have *${remaining} kcal* and *${Math.max(0, Math.round(summary.targets.proteinG - summary.consumed.proteinG))}g protein* remaining today.`,
              { parse_mode: "Markdown" }
            )
            .catch(() => {});
        }
      }
    } catch (err: any) {
      console.warn("⚠️ Cron reminder error:", err.message);
    }
  });

  // Check every minute for Notion Scheduled Ads ready to deploy
  const adTask = adService
    ? cron.schedule("* * * * *", async () => {
        try {
          await adService.processScheduledAds();
        } catch (err: any) {
          console.warn("⚠️ Ad scheduler error:", err.message);
        }
      })
    : null;

  if (adService) {
    adService.processScheduledAds().catch(() => {});
  }

  // Duolingo-style missed-workout reminder checked every 15 minutes during 18:00-23:59 EAT
  const workoutReminderTask = reminderService
    ? cron.schedule("*/15 * * * *", async () => {
        try {
          await reminderService.processMissedWorkoutReminders();
        } catch (err: any) {
          console.warn("⚠️ Missed workout reminder error:", err.message);
        }
      })
    : null;

  if (reminderService) {
    reminderService.processMissedWorkoutReminders().catch(() => {});
  }

  return { dailyTask, adTask, workoutReminderTask };
}
