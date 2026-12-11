import { env } from "../../config/env.js";
import type { NiboStore } from "../../services/datastore/types.js";
import { addDaysToDateStr, escapeHtml, getEatParts } from "../ads/adService.js";
import { getUserAccessState } from "../users/userService.js";

function dateDiffDays(fromYmd: string, toYmd: string): number {
  const [y1, m1, d1] = fromYmd.split("-").map((n) => parseInt(n, 10));
  const [y2, m2, d2] = toYmd.split("-").map((n) => parseInt(n, 10));
  const t1 = Date.UTC(y1 || 2026, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2 || 2026, (m2 || 1) - 1, d2 || 1);
  return Math.round((t2 - t1) / 86400000);
}

export function buildDuolingoReminderMessage(firstName: string, daysMissed: number): string {
  const safeName = escapeHtml(firstName || "Athlete");
  if (daysMissed <= 1) {
    return (
      `👀 <b>Nibo is watching, ${safeName}...</b>\n\n` +
      `You skipped yesterday's workout! Even <b>15 quick minutes today</b> keeps your fitness streak alive. Don't let your barbell get lonely! 🔥`
    );
  }
  if (daysMissed === 2) {
    return (
      `🦉 <b>Your weights just asked where you went!</b>\n\n` +
      `<b>2 days missed</b>, ${safeName}. Your muscles are filing a missing-person report. Get in one quick session before Nibo starts crying in the squat rack 😭🏋️`
    );
  }
  return (
    `💔 <b>These gym shoes won't lace themselves, ${safeName}.</b>\n\n` +
    `It's been <b>${daysMissed} days</b> without a workout! Open NiboGym right now for a quick comeback set—I promise not to stare (much) 👀⚡`
  );
}

export class WorkoutReminderService {
  private running = false;

  constructor(
    private store: NiboStore,
    private bot?: any
  ) {}

  setBot(bot: any) {
    this.bot = bot;
  }

  async processMissedWorkoutReminders(
    nowMs = Date.now(),
    options: { ignoreHourWindow?: boolean } = {}
  ): Promise<{ checked: number; sent: number }> {
    if (this.running) return { checked: 0, sent: 0 };
    this.running = true;

    try {
      const eatNow = getEatParts(nowMs);
      const hour = parseInt(eatNow.timeStr.slice(0, 2), 10);

      // Run in evening EAT window (18:00 - 23:59 EAT) so athletes still have time to train today
      if (!options.ignoreHourWindow && hour < 18) {
        return { checked: 0, sent: 0 };
      }

      if (!this.bot?.api?.sendMessage) {
        return { checked: 0, sent: 0 };
      }

      const eatToday = eatNow.dateStr;
      const eatYesterday = addDaysToDateStr(eatToday, -1);
      const users = await this.store.listUsersWithReminders();

      let checked = 0;
      let sent = 0;

      const replyMarkup =
        env.WEBAPP_URL && env.WEBAPP_URL.startsWith("https://")
          ? {
              inline_keyboard: [
                [{ text: "🏋️ Save My Streak · Open NiboGym", web_app: { url: env.WEBAPP_URL } }],
              ],
            }
          : undefined;

      for (const user of users) {
        checked++;
        if (user.lastMissedReminderDate === eatToday) continue;

        const access = getUserAccessState(user);
        if (!access.hasAccess) continue;

        const createdEat = getEatParts(new Date(user.createdAt).getTime()).dateStr;
        // Do not nag brand-new users on the day they joined
        if (createdEat >= eatToday) continue;

        const sessions = await this.store.listSessions(user.telegramId, 20);
        const sessionEatDates = Array.from(
          new Set(
            sessions.map(
              (s) => getEatParts(new Date(s.endedAt || s.startedAt).getTime()).dateStr
            )
          )
        ).sort((a, b) => b.localeCompare(a));

        // Already trained today or trained yesterday -> no missed workout
        if (sessionEatDates.includes(eatToday) || sessionEatDates.includes(eatYesterday)) {
          continue;
        }

        const latestWorkoutDate = sessionEatDates[0];
        const daysMissed = latestWorkoutDate
          ? Math.max(1, dateDiffDays(latestWorkoutDate, eatToday) - 1)
          : Math.max(1, dateDiffDays(createdEat, eatToday));

        const text = buildDuolingoReminderMessage(user.firstName, daysMissed);

        try {
          await this.bot.api.sendMessage(user.telegramId, text, {
            parse_mode: "HTML",
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          });
          sent++;
          await this.store
            .upsertUser({
              ...user,
              lastMissedReminderDate: eatToday,
              updatedAt: new Date().toISOString(),
            })
            .catch(() => {});
        } catch {
          // user blocked bot or dev test ID
        }
      }

      return { checked, sent };
    } finally {
      this.running = false;
    }
  }
}
