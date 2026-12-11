import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as crypto from "crypto";
import type { Server } from "http";
import { createApp } from "../../app.js";
import { env } from "../../config/env.js";
import { JsonStore } from "../../services/datastore/jsonStore.js";

function signInitData(userId: number, firstName: string, botToken: string) {
  const authDate = Math.floor(Date.now() / 1000);
  const rawPairs: Array<[string, string]> = [
    ["auth_date", String(authDate)],
    ["user", JSON.stringify({ id: userId, first_name: firstName })],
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

describe("Community Custom Foods Reference Database & Admin Approval", () => {
  let server: Server;
  let baseUrl: string;
  const origAdmins = env.TELEGRAM_ADMIN_CHAT_IDS;

  const adminId = 770001;
  const userAId = 770002;
  const userBId = 770003;

  const authFor = (id: number, name: string) =>
    `tma ${signInitData(id, name, env.TELEGRAM_BOT_TOKEN)}`;

  beforeAll(async () => {
    env.TELEGRAM_ADMIN_CHAT_IDS = String(adminId);
    const store = new JsonStore(null);
    const { app } = createApp({ store });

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
    env.TELEGRAM_ADMIN_CHAT_IDS = origAdmins;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("saves user custom foods to separate reference table and publishes to all users when approved", async () => {
    // 1. User A creates a custom food
    const createRes = await fetch(`${baseUrl}/api/nutrition/foods`, {
      method: "POST",
      headers: { Authorization: authFor(userAId, "Abebe"), "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Ethiopian Firfir Bowl",
        servingSize: 250,
        servingUnit: "g",
        calories: 420,
        proteinG: 18,
        carbsG: 56,
        fatG: 13,
      }),
    });
    expect(createRes.status).toBe(201);

    // User A sees it immediately in their own food list
    const listARes = await fetch(`${baseUrl}/api/nutrition/foods?q=Firfir`, {
      headers: { Authorization: authFor(userAId, "Abebe") },
    });
    const listABody = (await listARes.json()) as any;
    expect(listABody.foods.some((f: any) => f.name === "Ethiopian Firfir Bowl")).toBe(true);

    // User B does NOT see unapproved food yet
    const listBPreRes = await fetch(`${baseUrl}/api/nutrition/foods?q=Firfir`, {
      headers: { Authorization: authFor(userBId, "Dawit") },
    });
    const listBPreBody = (await listBPreRes.json()) as any;
    expect(listBPreBody.foods.some((f: any) => f.name === "Ethiopian Firfir Bowl")).toBe(false);

    // Non-admin blocked from /api/admin/foods
    const nonAdminRes = await fetch(`${baseUrl}/api/admin/foods`, {
      headers: { Authorization: authFor(userBId, "Dawit") },
    });
    expect(nonAdminRes.status).toBe(403);

    // Admin fetches pending reference entries
    const adminListRes = await fetch(`${baseUrl}/api/admin/foods`, {
      headers: { Authorization: authFor(adminId, "Admin") },
    });
    expect(adminListRes.status).toBe(200);
    const adminListBody = (await adminListRes.json()) as any;
    const entry = adminListBody.communityFoods.find(
      (f: any) => f.name === "Ethiopian Firfir Bowl"
    );
    expect(entry).toBeDefined();
    expect(entry.status).toBe("Pending Review");
    expect(entry.submittedByName).toBe("Abebe");

    // Admin approves entry to public food list
    const approveRes = await fetch(`${baseUrl}/api/admin/foods/${entry.id}`, {
      method: "PATCH",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Approved" }),
    });
    expect(approveRes.status).toBe(200);

    // Now User B sees Ethiopian Firfir Bowl in public search!
    const listBPostRes = await fetch(`${baseUrl}/api/nutrition/foods?q=Firfir`, {
      headers: { Authorization: authFor(userBId, "Dawit") },
    });
    const listBPostBody = (await listBPostRes.json()) as any;
    expect(listBPostBody.foods.some((f: any) => f.name === "Ethiopian Firfir Bowl")).toBe(true);

    // Admin adds a public food directly
    const directRes = await fetch(`${baseUrl}/api/admin/foods`, {
      method: "POST",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Special Teff Porridge",
        servingSize: 200,
        servingUnit: "g",
        calories: 310,
        proteinG: 11,
        carbsG: 54,
        fatG: 5,
      }),
    });
    expect(directRes.status).toBe(201);

    const listBDirect = await fetch(`${baseUrl}/api/nutrition/foods?q=Teff`, {
      headers: { Authorization: authFor(userBId, "Dawit") },
    });
    const listBDirectBody = (await listBDirect.json()) as any;
    expect(listBDirectBody.foods.some((f: any) => f.name === "Special Teff Porridge")).toBe(true);

    // Quick Add named food also logs into Custom Foods Reference (Pending Review) even when unapproved
    const quickRes = await fetch(`${baseUrl}/api/nutrition/logs`, {
      method: "POST",
      headers: { Authorization: authFor(userBId, "Dawit"), "Content-Type": "application/json" },
      body: JSON.stringify({
        mealType: "lunch",
        name: "Bole Tibs Plate",
        servings: 1,
        servingLabel: "Quick Add",
        calories: 560,
        proteinG: 42,
        carbsG: 18,
        fatG: 34,
      }),
    });
    expect(quickRes.status).toBe(201);

    const adminAfterQuick = await fetch(`${baseUrl}/api/admin/foods`, {
      headers: { Authorization: authFor(adminId, "Admin") },
    });
    const quickBody = (await adminAfterQuick.json()) as any;
    const tibsEntry = quickBody.communityFoods.find((f: any) => f.name === "Bole Tibs Plate");
    expect(tibsEntry).toBeDefined();
    expect(tibsEntry.source).toBe("Quick Add");
    expect(tibsEntry.status).toBe("Pending Review");
  });
});
