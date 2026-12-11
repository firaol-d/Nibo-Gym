import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as crypto from "crypto";
import type { Server } from "http";
import { createApp } from "../../app.js";
import { env } from "../../config/env.js";
import { JsonStore } from "../../services/datastore/jsonStore.js";
import { addDaysToDateStr, eatDateTimeToUtcIso, getEatParts } from "../ads/adService.js";
import { buildDuolingoReminderMessage, WorkoutReminderService } from "./reminderService.js";

function generateTestInitData(userId: number, firstName: string, botToken: string) {
  const authDate = Math.floor(Date.now() / 1000);
  const user = { id: userId, first_name: firstName };
  const rawPairs: Array<[string, string]> = [
    ["auth_date", authDate.toString()],
    ["user", JSON.stringify(user)],
  ];
  const pairs = rawPairs.sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  const params = new URLSearchParams();
  for (const [k, v] of pairs) params.set(k, v);
  params.set("hash", hash);
  return params.toString();
}

describe("Duolingo Missed Workout Reminders & Social Snapshot Share", () => {
  const sendMessageMock = vi.fn().mockResolvedValue({});
  const sendPhotoMock = vi.fn().mockResolvedValue({});
  let store: JsonStore;
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    store = new JsonStore(null);
    const { app } = createApp({
      store,
      bot: { api: { sendMessage: sendMessageMock, sendPhoto: sendPhotoMock } },
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (typeof addr === "object" && addr !== null) {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(() => {
    sendMessageMock.mockClear();
    sendPhotoMock.mockClear();
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("formats tiered Duolingo-style messages based on days missed", () => {
    expect(buildDuolingoReminderMessage("Fira", 1)).toContain("Nibo is watching");
    expect(buildDuolingoReminderMessage("Fira", 2)).toContain("2 days missed");
    expect(buildDuolingoReminderMessage("Fira", 4)).toContain("4 days");
  });

  it("sends Duolingo reminder only when yesterday workout was missed and never double-sends same day", async () => {
    const localStore = new JsonStore(null);
    const botMock = { api: { sendMessage: vi.fn().mockResolvedValue({}) } };
    const reminderSvc = new WorkoutReminderService(localStore, botMock);

    const todayEat = getEatParts(Date.now()).dateStr;
    const yesterdayEat = addDaysToDateStr(todayEat, -1);
    const threeDaysAgoEat = addDaysToDateStr(todayEat, -3);
    const eveningMs = new Date(eatDateTimeToUtcIso(todayEat, "19:00")).getTime();

    const baseUser = {
      age: 25,
      sex: "male" as const,
      heightCm: 175,
      currentWeightKg: 70,
      targetWeightKg: 72,
      activityLevel: "moderate" as const,
      goal: "maintain" as const,
      units: "metric" as const,
      calorieTarget: 2400,
      proteinTargetG: 150,
      carbsTargetG: 260,
      fatTargetG: 75,
      waterTargetMl: 2500,
      plan: "pro" as const,
      createdAt: eatDateTimeToUtcIso(threeDaysAgoEat, "10:00"),
      updatedAt: eatDateTimeToUtcIso(threeDaysAgoEat, "10:00"),
    };

    // User 101: missed yesterday (last workout 3 days ago), reminders enabled
    await localStore.upsertUser({
      ...baseUser,
      telegramId: 101,
      firstName: "Fira",
      remindersEnabled: true,
    });
    await localStore.createSession({
      id: "sess-101",
      telegramId: 101,
      name: "Push",
      startedAt: eatDateTimeToUtcIso(threeDaysAgoEat, "17:00"),
      endedAt: eatDateTimeToUtcIso(threeDaysAgoEat, "18:00"),
      durationSeconds: 3600,
      notes: "",
      totalVolumeKg: 2500,
      prsAchieved: 0,
      exercises: [],
    });

    // User 102: trained yesterday -> NO reminder
    await localStore.upsertUser({
      ...baseUser,
      telegramId: 102,
      firstName: "Abebe",
      remindersEnabled: true,
    });
    await localStore.createSession({
      id: "sess-102",
      telegramId: 102,
      name: "Pull",
      startedAt: eatDateTimeToUtcIso(yesterdayEat, "17:00"),
      endedAt: eatDateTimeToUtcIso(yesterdayEat, "18:00"),
      durationSeconds: 3600,
      notes: "",
      totalVolumeKg: 2800,
      prsAchieved: 0,
      exercises: [],
    });

    // User 103: reminders disabled -> NO reminder
    await localStore.upsertUser({
      ...baseUser,
      telegramId: 103,
      firstName: "Beka",
      remindersEnabled: false,
    });

    const firstPass = await reminderSvc.processMissedWorkoutReminders(eveningMs);
    expect(firstPass.sent).toBe(1);
    expect(botMock.api.sendMessage).toHaveBeenCalledTimes(1);
    expect(botMock.api.sendMessage.mock.calls[0]?.[0]).toBe(101);
    expect(String(botMock.api.sendMessage.mock.calls[0]?.[1])).toContain("2 days missed");

    // Re-running same day must not double-send
    const secondPass = await reminderSvc.processMissedWorkoutReminders(eveningMs + 60_000);
    expect(secondPass.sent).toBe(0);
    expect(botMock.api.sendMessage).toHaveBeenCalledTimes(1);
  });

  it("POST /api/metrics/share-snapshot sends curated snapshot image to Telegram", async () => {
    const auth = `tma ${generateTestInitData(778899, "Fira", env.TELEGRAM_BOT_TOKEN)}`;
    // tiny valid 1x1 transparent PNG base64
    const pngDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    const res = await fetch(`${baseUrl}/api/metrics/share-snapshot`, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        imageDataUrl: pngDataUrl,
        caption: "🔥 5-Day Streak on NiboGym!",
      }),
    });
    expect(res.status).toBe(200);
    expect(sendPhotoMock).toHaveBeenCalledTimes(1);
    expect(sendPhotoMock.mock.calls[0]?.[0]).toBe(778899);

    const hostRes = await fetch(`${baseUrl}/api/metrics/host-snapshot`, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({ imageDataUrl: pngDataUrl }),
    });
    expect(hostRes.status).toBe(200);
    const hostBody = (await hostRes.json()) as {
      id: string;
      downloadUrl: string;
      sharePageUrl: string;
    };
    expect(hostBody.id).toBeTruthy();
    expect(hostBody.sharePageUrl).toContain(`/api/snapshot/${hostBody.id}/view`);

    const dlRes = await fetch(`${baseUrl}/api/snapshot/${hostBody.id}`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("content-type")).toBe("image/png");
    expect(dlRes.headers.get("content-disposition")).toContain("nibogym-snapshot.png");

    const viewRes = await fetch(`${baseUrl}/api/snapshot/${hostBody.id}/view`);
    expect(viewRes.status).toBe(200);
    const viewHtml = await viewRes.text();
    expect(viewHtml).toContain("snapchat:sticker");
    expect(viewHtml).toContain("og:image");
  });
});
