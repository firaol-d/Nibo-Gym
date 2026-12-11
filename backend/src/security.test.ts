import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as crypto from "crypto";
import type { Server } from "http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { verifyTelegramInitData } from "./modules/auth/telegramAuth.js";
import { getTempSnapshot, saveTempSnapshot } from "./modules/metrics/snapshotStore.js";
import { VerifyEtService } from "./modules/payments/verifyEtService.js";
import { JsonStore } from "./services/datastore/jsonStore.js";
import { NotionStore } from "./services/datastore/notionStore.js";

function signInitData(userId: number, firstName: string, botToken: string, ageOffsetSec = 0) {
  const authDate = Math.floor(Date.now() / 1000) - ageOffsetSec;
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

describe("Security Controls & Regression Tests", () => {
  let server: Server;
  let baseUrl: string;
  let store: JsonStore;
  const origNodeEnv = env.NODE_ENV;
  const origVerifyKey = env.VERIFY_ET_API_KEY;
  const origAdmins = env.TELEGRAM_ADMIN_CHAT_IDS;

  const adminId = 880001;
  const authFor = (id: number, name: string) =>
    `tma ${signInitData(id, name, env.TELEGRAM_BOT_TOKEN)}`;

  beforeAll(async () => {
    env.TELEGRAM_ADMIN_CHAT_IDS = String(adminId);
    env.VERIFY_ET_API_KEY = "";
    store = new JsonStore(null);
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

  afterEach(() => {
    env.NODE_ENV = origNodeEnv;
    env.VERIFY_ET_API_KEY = origVerifyKey;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    env.TELEGRAM_ADMIN_CHAT_IDS = origAdmins;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("blocks Verify.et sandbox auto-approval when NODE_ENV is production", async () => {
    env.NODE_ENV = "production";
    env.VERIFY_ET_API_KEY = "";
    const svc = new VerifyEtService();
    const res = await svc.verifyTransaction({
      provider: "telebirr",
      referenceNumber: "TB998877",
      expectedAmount: 295,
    });
    expect(res.verified).toBe(false);
    expect(res.rawStatus).toBe("GATEWAY_UNCONFIGURED");
  });

  it("prevents concurrent Verify.et TOCTOU double-spend and concurrent Promo cap bypass", async () => {
    // Seed a single-use promo
    await store.upsertPromo({
      id: "promo_race1",
      code: "ONCEONLY",
      effect: "free_days",
      value: 7,
      targetPlan: "pro",
      maxUses: 1,
      currentUses: 0,
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      active: true,
      notes: "",
      createdAt: new Date().toISOString(),
    });

    const [p1, p2] = await Promise.all([
      fetch(`${baseUrl}/api/payments/redeem-promo`, {
        method: "POST",
        headers: { Authorization: authFor(880010, "U1"), "Content-Type": "application/json" },
        body: JSON.stringify({ code: "ONCEONLY" }),
      }),
      fetch(`${baseUrl}/api/payments/redeem-promo`, {
        method: "POST",
        headers: { Authorization: authFor(880011, "U2"), "Content-Type": "application/json" },
        body: JSON.stringify({ code: "ONCEONLY" }),
      }),
    ]);

    const promoStatuses = [p1.status, p2.status].sort();
    expect(promoStatuses).toEqual([200, 400]);

    // Concurrent Verify.et calls with identical reference
    const [v1, v2] = await Promise.all([
      fetch(`${baseUrl}/api/payments/verify-et`, {
        method: "POST",
        headers: { Authorization: authFor(880012, "U3"), "Content-Type": "application/json" },
        body: JSON.stringify({
          plan: "pro",
          provider: "telebirr",
          referenceNumber: "RACE-TB-999",
        }),
      }),
      fetch(`${baseUrl}/api/payments/verify-et`, {
        method: "POST",
        headers: { Authorization: authFor(880013, "U4"), "Content-Type": "application/json" },
        body: JSON.stringify({
          plan: "pro",
          provider: "telebirr",
          referenceNumber: "RACE-TB-999",
        }),
      }),
    ]);

    const verifyStatuses = [v1.status, v2.status].sort();
    expect(verifyStatuses).toEqual([200, 409]);
  });

  it("enforces page ownership in NotionStore delete operations (prevents cross-user IDOR)", async () => {
    const updatePageMock = vi.fn().mockResolvedValue({});
    const retrieveMock = vi.fn().mockResolvedValue({
      id: "page-1",
      parent: { database_id: "db-routines" },
      properties: {
        "Telegram ID": { type: "rich_text", rich_text: [{ plain_text: "111" }] },
      },
    });

    const mockNotionClient: any = {
      execute: (fn: any) => fn({ pages: { retrieve: retrieveMock } }),
      updatePage: updatePageMock,
      queryAllPages: vi.fn().mockResolvedValue([]),
    };

    const notionStore = new NotionStore(mockNotionClient, {
      usersDbId: "db-users",
      exercisesDbId: "db-ex",
      routinesDbId: "db-routines",
      workoutsDbId: "db-work",
      foodsDbId: "db-foods",
      nutritionDbId: "db-nutr",
      metricsDbId: "db-met",
      paymentsDbId: "db-pay",
    });

    // Attacker (222) cannot delete victim's (111) routine
    const denied = await notionStore.deleteRoutine(222, "page-1");
    expect(denied).toBe(false);
    expect(updatePageMock).not.toHaveBeenCalled();

    // Owner (111) succeeds
    const allowed = await notionStore.deleteRoutine(111, "page-1");
    expect(allowed).toBe(true);
    expect(updatePageMock).toHaveBeenCalledTimes(1);
  });

  it("rejects javascript: URLs on manual proof and admin ads, and enforces security headers", async () => {
    const proofRes = await fetch(`${baseUrl}/api/payments/manual-proof`, {
      method: "POST",
      headers: { Authorization: authFor(880020, "U5"), "Content-Type": "application/json" },
      body: JSON.stringify({
        plan: "pro",
        reference: "REF123",
        proofUrl: "javascript:alert(1)",
      }),
    });
    expect(proofRes.status).toBe(400);

    const adRes = await fetch(`${baseUrl}/api/admin/ads`, {
      method: "POST",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Test Ad",
        adText: "Offer",
        ctaUrl: "javascript:alert(1)",
        durationDays: 1,
        timesPerDay: 1,
        dailyTimes: ["09:00"],
      }),
    });
    expect(adRes.status).toBe(400);

    const health = await fetch(`${baseUrl}/health`);
    expect(health.headers.get("x-content-type-options")).toBe("nosniff");
    expect(health.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
  });

  it("enforces 24h initData expiry and bounded snapshotStore eviction", () => {
    const twoDaysOld = signInitData(555, "Old", "tok", 2 * 86400);
    const expired = verifyTelegramInitData(twoDaysOld, "tok", { maxAgeSeconds: 86400 });
    expect(expired.valid).toBe(false);

    // Rejects >4MB buffer
    expect(() => saveTempSnapshot(Buffer.alloc(4 * 1024 * 1024 + 10), "image/png", "png")).toThrow();

    // Evicts oldest when exceeding 60 entries
    const firstId = saveTempSnapshot(Buffer.from("first"), "image/png", "png");
    for (let i = 0; i < 65; i++) {
      saveTempSnapshot(Buffer.from(`item-${i}`), "image/png", "png");
    }
    expect(getTempSnapshot(firstId)).toBeNull();
  });
});
