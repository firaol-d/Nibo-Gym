import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as crypto from "crypto";
import type { Server } from "http";
import { createApp } from "../../app.js";
import { env } from "../../config/env.js";
import { JsonStore } from "../../services/datastore/jsonStore.js";
import { resolveGoogleDriveImageUrl } from "../ads/adService.js";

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

describe("Monetization, Trial Lockout, Promos, Verify.et & Ads", () => {
  let server: Server;
  let baseUrl: string;
  let store: JsonStore;
  let adServiceRef: any;
  const sendMessageMock = vi.fn().mockResolvedValue({});
  const sendPhotoMock = vi.fn().mockResolvedValue({});
  const origAdmins = env.TELEGRAM_ADMIN_CHAT_IDS;
  const origVerifyKey = env.VERIFY_ET_API_KEY;

  const adminId = 900001;
  const user1Id = 900002;
  const user2Id = 900003;
  const user3Id = 900004;

  const authFor = (id: number, name: string) =>
    `tma ${generateTestInitData(id, name, env.TELEGRAM_BOT_TOKEN)}`;

  beforeAll(async () => {
    env.TELEGRAM_ADMIN_CHAT_IDS = String(adminId);
    env.VERIFY_ET_API_KEY = ""; // sandbox mode for tests
    store = new JsonStore(null);

    const mockBot = {
      api: {
        sendMessage: sendMessageMock,
        sendPhoto: sendPhotoMock,
      },
    };

    const { app, adService } = createApp({ store, bot: mockBot });
    adServiceRef = adService;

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
    env.TELEGRAM_ADMIN_CHAT_IDS = origAdmins;
    env.VERIFY_ET_API_KEY = origVerifyKey;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("resolves Google Drive share URLs cleanly", () => {
    expect(
      resolveGoogleDriveImageUrl("https://drive.google.com/file/d/1AbCDefG_hIjKlM/view?usp=sharing")
    ).toBe("https://drive.google.com/uc?export=view&id=1AbCDefG_hIjKlM");
    expect(resolveGoogleDriveImageUrl("https://drive.google.com/open?id=XYZ987")).toBe(
      "https://drive.google.com/uc?export=view&id=XYZ987"
    );
    expect(resolveGoogleDriveImageUrl("https://example.com/banner.png")).toBe(
      "https://example.com/banner.png"
    );
  });

  it("locks out expired 3-day trial users and unlocks immediately via Verify.et", async () => {
    // Seed user1 (initializes profile)
    const meRes = await fetch(`${baseUrl}/api/users/me`, {
      headers: { Authorization: authFor(user1Id, "Dawit") },
    });
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as any;
    expect(meBody.access.trialActive).toBe(true);
    expect(meBody.access.hasAccess).toBe(true);

    // Backdate createdAt to 4 days ago -> trial expired
    const user1 = await store.getUser(user1Id);
    expect(user1).not.toBeNull();
    await store.upsertUser({
      ...user1!,
      createdAt: new Date(Date.now() - 4 * 86400 * 1000).toISOString(),
    });

    // Workouts endpoint must return 402 TRIAL_EXPIRED
    const lockedRes = await fetch(`${baseUrl}/api/workouts/routines`, {
      headers: { Authorization: authFor(user1Id, "Dawit") },
    });
    expect(lockedRes.status).toBe(402);
    const lockedBody = (await lockedRes.json()) as any;
    expect(lockedBody.code).toBe("TRIAL_EXPIRED");

    // Verify.et checkout activates PRO immediately & clears lockout
    const payRes = await fetch(`${baseUrl}/api/payments/verify-et`, {
      method: "POST",
      headers: { Authorization: authFor(user1Id, "Dawit"), "Content-Type": "application/json" },
      body: JSON.stringify({
        plan: "pro",
        provider: "telebirr",
        referenceNumber: "TB-112233",
      }),
    });
    expect(payRes.status).toBe(200);
    const payBody = (await payRes.json()) as any;
    expect(payBody.profile.plan).toBe("pro");
    expect(payBody.access.effectiveTier).toBe("pro");
    expect(payBody.access.hasAccess).toBe(true);

    // Duplicate reference is blocked
    const dupRes = await fetch(`${baseUrl}/api/payments/verify-et`, {
      method: "POST",
      headers: { Authorization: authFor(user2Id, "Selam"), "Content-Type": "application/json" },
      body: JSON.stringify({
        plan: "pro",
        provider: "telebirr",
        referenceNumber: "TB-112233",
      }),
    });
    expect(dupRes.status).toBe(409);

    // Locked endpoint now succeeds
    const unlockedRes = await fetch(`${baseUrl}/api/workouts/routines`, {
      headers: { Authorization: authFor(user1Id, "Dawit") },
    });
    expect(unlockedRes.status).toBe(200);
  });

  it("enforces admin promo creation, maxUses cap, broadcast, and discount checkout", async () => {
    // Non-admin rejected
    const nonAdmin = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: authFor(user2Id, "Selam") },
    });
    expect(nonAdmin.status).toBe(403);

    // Ensure user2 & user3 exist for broadcast count
    await fetch(`${baseUrl}/api/users/me`, { headers: { Authorization: authFor(user2Id, "Selam") } });
    await fetch(`${baseUrl}/api/users/me`, { headers: { Authorization: authFor(user3Id, "Beka") } });

    // Admin creates 50% off promo with maxUses=2 and broadcasts
    const createRes = await fetch(`${baseUrl}/api/admin/promos`, {
      method: "POST",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "HALF2",
        effect: "discount_pct",
        value: 50,
        targetPlan: "premium",
        maxUses: 2,
        validDays: 5,
        broadcastNow: true,
      }),
    });
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as any;
    expect(createdBody.promo.code).toBe("HALF2");
    expect(createdBody.broadcast.sentCount).toBeGreaterThanOrEqual(3);

    // User 2 redeems HALF2 -> gets 50% off Premium (175 ETB)
    const r2 = await fetch(`${baseUrl}/api/payments/redeem-promo`, {
      method: "POST",
      headers: { Authorization: authFor(user2Id, "Selam"), "Content-Type": "application/json" },
      body: JSON.stringify({ code: "HALF2", plan: "premium" }),
    });
    expect(r2.status).toBe(200);
    const r2Body = (await r2.json()) as any;
    expect(r2Body.mode).toBe("discount");
    expect(r2Body.pricing.premiumPriceEtb).toBe(175);

    // User 2 upgrades to Premium with Verify.et -> immediately PREMIUM
    const p2 = await fetch(`${baseUrl}/api/payments/verify-et`, {
      method: "POST",
      headers: { Authorization: authFor(user2Id, "Selam"), "Content-Type": "application/json" },
      body: JSON.stringify({
        plan: "premium",
        provider: "cbe",
        referenceNumber: "CBE-PREMIUM-77",
      }),
    });
    expect(p2.status).toBe(200);
    const p2Body = (await p2.json()) as any;
    expect(p2Body.profile.plan).toBe("premium");
    expect(p2Body.access.showAds).toBe(false);

    // User 3 takes the 2nd (final) slot
    const r3 = await fetch(`${baseUrl}/api/payments/redeem-promo`, {
      method: "POST",
      headers: { Authorization: authFor(user3Id, "Beka"), "Content-Type": "application/json" },
      body: JSON.stringify({ code: "HALF2", plan: "premium" }),
    });
    expect(r3.status).toBe(200);

    // Admin deletes or another user hits maxUses=2
    const rAdmin = await fetch(`${baseUrl}/api/payments/redeem-promo`, {
      method: "POST",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({ code: "HALF2", plan: "premium" }),
    });
    expect(rAdmin.status).toBe(400);
  });

  it("auto-deploys scheduled ads and hides all ads from Premium users", async () => {
    // Schedule an ad in the past (due now) with Google Drive link
    const adRes = await fetch(`${baseUrl}/api/admin/ads`, {
      method: "POST",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Addis Protein Sale",
        adText: "Get 20% off Whey Isolate!",
        imageUrl: "https://drive.google.com/file/d/SPONSOR123/view?usp=sharing",
        contractUrl: "https://drive.google.com/file/d/CONTRACT456/view",
        placement: "both",
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        deployNow: false,
      }),
    });
    expect(adRes.status).toBe(201);

    // Run scheduler tick -> promotes Scheduled -> Active & broadcasts to Trial/Pro, skipping Premium & Admin
    await adServiceRef.processScheduledAds();

    // Verify Premium user2Id was NOT messaged by sendPhoto
    const photoRecipientIds = sendPhotoMock.mock.calls.map((c: any[]) => c[0]);
    expect(photoRecipientIds).toContain(user1Id); // Pro user gets ad
    expect(photoRecipientIds).toContain(user3Id); // Trial user gets ad
    expect(photoRecipientIds).not.toContain(user2Id); // Premium user gets ZERO ads

    // Pro user1 sees banner ad with converted Google Drive image URL
    const proAds = await fetch(`${baseUrl}/api/ads/active`, {
      headers: { Authorization: authFor(user1Id, "Dawit") },
    });
    const proAdsBody = (await proAds.json()) as any;
    expect(proAdsBody.showAds).toBe(true);
    expect(proAdsBody.ads.length).toBe(1);
    expect(proAdsBody.ads[0].imageUrl).toBe("https://drive.google.com/uc?export=view&id=SPONSOR123");

    // Premium user2 gets zero banner ads
    const premAds = await fetch(`${baseUrl}/api/ads/active`, {
      headers: { Authorization: authFor(user2Id, "Selam") },
    });
    const premAdsBody = (await premAds.json()) as any;
    expect(premAdsBody.showAds).toBe(false);
    expect(premAdsBody.ads).toEqual([]);
  });
});
