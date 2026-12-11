import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as crypto from "crypto";
import type { Server } from "http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { JsonStore } from "./services/datastore/jsonStore.js";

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

describe("NiboGym API End-to-End Flow", () => {
  let server: Server;
  let baseUrl: string;
  let authHeader: string;

  beforeAll(async () => {
    env.PRO_PROMO_CODES = "NIBOPRO";
    const store = new JsonStore(null);
    const { app } = createApp({ store });
    authHeader = `tma ${generateTestInitData(554433, "Abebe", env.TELEGRAM_BOT_TOKEN)}`;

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

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("GET /health returns 200 ok", async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("nibogym-backend");
  });

  it("GET /api/users/me rejects missing auth and seeds starter routines for valid user", async () => {
    const unauth = await fetch(`${baseUrl}/api/users/me`);
    expect(unauth.status).toBe(401);

    const res = await fetch(`${baseUrl}/api/users/me`, {
      headers: { Authorization: authHeader },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.profile.telegramId).toBe(554433);
    expect(body.isPro).toBe(false);

    const routinesRes = await fetch(`${baseUrl}/api/workouts/routines`, {
      headers: { Authorization: authHeader },
    });
    const routinesBody = (await routinesRes.json()) as any;
    expect(routinesBody.routines.length).toBe(3);
  });

  it("completes workout sessions and detects new PRs on subsequent session", async () => {
    const first = await fetch(`${baseUrl}/api/workouts/sessions`, {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Push Day",
        startedAt: new Date().toISOString(),
        durationSeconds: 2400,
        exercises: [
          {
            exerciseId: "ex-bench-barbell",
            exerciseName: "Barbell Bench Press",
            muscleGroup: "Chest",
            restSeconds: 120,
            sets: [{ setNumber: 1, type: "working", weightKg: 80, reps: 8, completed: true }],
          },
        ],
      }),
    });
    expect(first.status).toBe(201);

    const second = await fetch(`${baseUrl}/api/workouts/sessions`, {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Push Day 2",
        startedAt: new Date().toISOString(),
        durationSeconds: 2500,
        exercises: [
          {
            exerciseId: "ex-bench-barbell",
            exerciseName: "Barbell Bench Press",
            muscleGroup: "Chest",
            restSeconds: 120,
            sets: [{ setNumber: 1, type: "working", weightKg: 85, reps: 8, completed: true }],
          },
        ],
      }),
    });
    const secondBody = (await second.json()) as any;
    expect(second.status).toBe(201);
    expect(secondBody.session.prsAchieved).toBe(1);
    expect(secondBody.session.totalVolumeKg).toBe(680);
  });

  it("logs nutrition, water, body metrics, and unlocks NiboGym Pro via promo code", async () => {
    const logRes = await fetch(`${baseUrl}/api/nutrition/logs`, {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({
        mealType: "lunch",
        name: "Chicken Breast",
        servings: 2,
        servingLabel: "200 g",
        calories: 330,
        proteinG: 62,
        carbsG: 0,
        fatG: 7.2,
      }),
    });
    expect(logRes.status).toBe(201);

    const waterRes = await fetch(`${baseUrl}/api/nutrition/water`, {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ deltaMl: 500 }),
    });
    expect(waterRes.status).toBe(200);
    expect(((await waterRes.json()) as any).waterMl).toBe(500);

    const reverseWater = await fetch(`${baseUrl}/api/nutrition/water`, {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ deltaMl: -250 }),
    });
    expect(reverseWater.status).toBe(200);
    expect(((await reverseWater.json()) as any).waterMl).toBe(250);

    const floorWater = await fetch(`${baseUrl}/api/nutrition/water`, {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ deltaMl: -500 }),
    });
    expect(floorWater.status).toBe(200);
    expect(((await floorWater.json()) as any).waterMl).toBe(0);

    const weightRes = await fetch(`${baseUrl}/api/metrics/weight`, {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ weightKg: 76.2 }),
    });
    expect(weightRes.status).toBe(201);

    // Redeem NIBOPRO promo code
    const promoRes = await fetch(`${baseUrl}/api/payments/redeem-promo`, {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ code: "NIBOPRO" }),
    });
    expect(promoRes.status).toBe(200);

    const statusRes = await fetch(`${baseUrl}/api/payments/status`, {
      headers: { Authorization: authHeader },
    });
    const statusBody = (await statusRes.json()) as any;
    expect(statusBody.isPro).toBe(true);
  });
});
