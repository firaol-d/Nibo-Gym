import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as crypto from "crypto";
import type { Server } from "http";
import { createApp } from "../../app.js";
import { env } from "../../config/env.js";
import { JsonStore } from "../../services/datastore/jsonStore.js";
import {
  addDaysToDateStr,
  eatDateTimeToUtcIso,
  getEatParts,
  resolveGoogleDriveImageUrl,
} from "../ads/adService.js";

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

  it("auto-deploys EAT multi-slot scheduled ads (3x/day for 3 days) and hides all ads from Premium users", async () => {
    const eatToday = getEatParts(Date.now()).dateStr;
    const eatTomorrow = addDaysToDateStr(eatToday, 1);

    // Schedule an ad starting today for 3 days, 3 times a day in EAT (09:00, 13:00, 19:00)
    // Use standard web URL for test speed (Google Drive resolution already tested above)
    const adRes = await fetch(`${baseUrl}/api/admin/ads`, {
      method: "POST",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Ethio Fitness_Protein",
        adText: "30% OFF Whey Protein for 3 days! Code: ETHIO_30",
        imageUrl: "https://cdn.example.com/ethio-fitness.jpg",
        ctaUrl: "https://ethiofitness.example.com/whey",
        contractUrl: "https://drive.google.com/file/d/CONTRACT456/view",
        placement: "both",
        startDate: eatToday,
        durationDays: 3,
        timesPerDay: 3,
        dailyTimes: ["09:00", "13:00", "19:00"],
        deployNow: false,
      }),
    });
    expect(adRes.status).toBe(201);
    const createdAd = ((await adRes.json()) as any).ad;
    expect(createdAd.durationDays).toBe(3);
    expect(createdAd.timesPerDay).toBe(3);
    expect(createdAd.dailyTimes).toEqual(["09:00", "13:00", "19:00"]);

    // Simulate tomorrow 09:01 EAT (UTC+3 -> 06:01 UTC)
    sendPhotoMock.mockClear();
    const slot1UtcMs = new Date(eatDateTimeToUtcIso(eatTomorrow, "09:01")).getTime();
    await adServiceRef.processScheduledAds(slot1UtcMs);

    // Verify Pro & Trial received broadcast, Premium did NOT
    const photoRecipientIds = sendPhotoMock.mock.calls.map((c: any[]) => c[0]);
    expect(photoRecipientIds).toContain(user1Id);
    expect(photoRecipientIds).toContain(user3Id);
    expect(photoRecipientIds).not.toContain(user2Id);

    // Re-running at 09:02 EAT does NOT double-send slot 09:00
    sendPhotoMock.mockClear();
    await adServiceRef.processScheduledAds(
      new Date(eatDateTimeToUtcIso(eatTomorrow, "09:02")).getTime()
    );
    expect(sendPhotoMock.mock.calls.length).toBe(0);

    // Running at 13:05 EAT fires Slot #2
    await adServiceRef.processScheduledAds(
      new Date(eatDateTimeToUtcIso(eatTomorrow, "13:05")).getTime()
    );
    expect(sendPhotoMock.mock.calls.length).toBeGreaterThanOrEqual(2);

    // Pro user1 sees banner ad
    const proAds = await fetch(`${baseUrl}/api/ads/active`, {
      headers: { Authorization: authFor(user1Id, "Dawit") },
    });
    const proAdsBody = (await proAds.json()) as any;
    expect(proAdsBody.showAds).toBe(true);
    expect(proAdsBody.ads.length).toBe(1);
    expect(proAdsBody.ads[0].imageUrl).toBe("https://cdn.example.com/ethio-fitness.jpg");

    // Premium user2 gets zero banner ads
    const premAds = await fetch(`${baseUrl}/api/ads/active`, {
      headers: { Authorization: authFor(user2Id, "Selam") },
    });
    const premAdsBody = (await premAds.json()) as any;
    expect(premAdsBody.showAds).toBe(false);
    expect(premAdsBody.ads).toEqual([]);

    // After 3 days end (day + 3 at 00:05 EAT), ad transitions to Sent and leaves banner
    const afterEndMs = new Date(
      eatDateTimeToUtcIso(addDaysToDateStr(eatToday, 3), "00:05")
    ).getTime();
    await adServiceRef.processScheduledAds(afterEndMs);
    const expiredProAds = await fetch(`${baseUrl}/api/ads/active`, {
      headers: { Authorization: authFor(user1Id, "Dawit") },
    });
    const expiredBody = (await expiredProAds.json()) as any;
    expect(expiredBody.ads).toEqual([]);
  });

  it("tracks promoter usages, payouts owed, paid conversions, and allows pausing", async () => {
    const createPromoRes = await fetch(`${baseUrl}/api/admin/promos`, {
      method: "POST",
      headers: {
        Authorization: authFor(adminId, "Admin"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        code: "COACHABEBE",
        effect: "discount_pct",
        value: 20,
        targetPlan: "both",
        maxUses: 10,
        promoterName: "Coach Abebe",
        payoutPerUseEtb: 40,
        validDays: 14,
      }),
    });
    expect(createPromoRes.status).toBe(201);

    const promoUserA = 900101;
    const promoUserB = 900102;

    // Both users sign up / redeem promo code
    const redeemA = await fetch(`${baseUrl}/api/payments/redeem-promo`, {
      method: "POST",
      headers: {
        Authorization: authFor(promoUserA, "Kaleb"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code: "COACHABEBE" }),
    });
    expect(redeemA.status).toBe(200);

    const redeemB = await fetch(`${baseUrl}/api/payments/redeem-promo`, {
      method: "POST",
      headers: {
        Authorization: authFor(promoUserB, "Meron"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code: "COACHABEBE" }),
    });
    expect(redeemB.status).toBe(200);

    // Duplicate redemption by same user must fail without double counting
    const dupA = await fetch(`${baseUrl}/api/payments/redeem-promo`, {
      method: "POST",
      headers: {
        Authorization: authFor(promoUserA, "Kaleb"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code: "COACHABEBE" }),
    });
    expect(dupA.status).toBe(400);

    // promoUserA completes paid Verify.et checkout -> increments paidConversions
    const payRes = await fetch(`${baseUrl}/api/payments/verify-et`, {
      method: "POST",
      headers: {
        Authorization: authFor(promoUserA, "Kaleb"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        plan: "pro",
        provider: "telebirr",
        referenceNumber: "FT25PROMO999",
      }),
    });
    expect(payRes.status).toBe(200);

    const listRes = await fetch(`${baseUrl}/api/admin/promos`, {
      headers: { Authorization: authFor(adminId, "Admin") },
    });
    const listBody = (await listRes.json()) as any;
    const promo = listBody.promos.find((p: any) => p.code === "COACHABEBE");
    expect(promo).toBeDefined();
    expect(promo.promoterName).toBe("Coach Abebe");
    expect(promo.currentUses).toBe(2);
    expect(promo.payoutPerUseEtb).toBe(40);
    expect(promo.totalOwedEtb).toBe(80);
    expect(promo.paidConversions).toBe(1);
    expect(promo.usedBySummary).toContain("Kaleb");
    expect(promo.usedBySummary).toContain("Meron");

    // Admin pauses promo without deleting payout history
    const pauseRes = await fetch(`${baseUrl}/api/admin/promos/${promo.id}/status`, {
      method: "PATCH",
      headers: {
        Authorization: authFor(adminId, "Admin"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ active: false }),
    });
    expect(pauseRes.status).toBe(200);
    const pausedBody = (await pauseRes.json()) as any;
    expect(pausedBody.promo.active).toBe(false);
    expect(pausedBody.promo.totalOwedEtb).toBe(80);
  });

  it("exposes published sponsor ads on public /showcase without leaking contracts or drafts", async () => {
    const secretContract = "https://drive.google.com/file/d/SECRET_CONTRACT_123/view";

    // Create a hidden campaign
    await fetch(`${baseUrl}/api/admin/ads`, {
      method: "POST",
      headers: {
        Authorization: authFor(adminId, "Admin"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Internal Test Ad Hidden",
        sponsorName: "Internal QA",
        adText: "Should not appear publicly",
        ctaUrl: "https://internal.example.com/offer",
        contractUrl: secretContract,
        placement: "webapp_banner",
        showcase: false,
        durationDays: 2,
        timesPerDay: 1,
        deployNow: true,
      }),
    });

    // Showcase API must include previously deployed Ethio Fitness ad (Status: Sent) and omit hidden/contractUrl
    const jsonRes = await fetch(`${baseUrl}/api/ads/showcase`);
    expect(jsonRes.status).toBe(200);
    const body = (await jsonRes.json()) as any;
    expect(body.success).toBe(true);
    expect(body.stats.totalAthletes).toBeGreaterThanOrEqual(3);
    const titles = body.ads.map((a: any) => a.title);
    expect(titles).toContain("Ethio Fitness_Protein");
    expect(titles).not.toContain("Internal Test Ad Hidden");
    expect(JSON.stringify(body)).not.toContain("SECRET_CONTRACT_123");

    // Public HTML showcase page renders cleanly without auth
    const htmlRes = await fetch(`${baseUrl}/showcase`);
    expect(htmlRes.status).toBe(200);
    const html = await htmlRes.text();
    expect(html).toContain("Ethio Fitness_Protein");
    expect(html).not.toContain("SECRET_CONTRACT_123");
    expect(html).not.toContain("Internal Test Ad Hidden");
  });

  it("requires CTA URL on ads and tracks CTA button touches across Mini App and redirect links", async () => {
    // Missing CTA URL must be rejected with 400
    const missingCta = await fetch(`${baseUrl}/api/admin/ads`, {
      method: "POST",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "No CTA Campaign",
        adText: "Should fail without CTA",
        placement: "both",
        durationDays: 2,
        timesPerDay: 1,
      }),
    });
    expect(missingCta.status).toBe(400);

    // Valid ad with mandatory CTA
    const createdRes = await fetch(`${baseUrl}/api/admin/ads`, {
      method: "POST",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Tracked CTA Offer",
        sponsorName: "Addis Supplements",
        adText: "Tap below to claim!",
        ctaUrl: "https://addissupplements.example.com/deal",
        placement: "both",
        durationDays: 3,
        timesPerDay: 1,
        deployNow: true,
      }),
    });
    expect(createdRes.status).toBe(201);
    const adId = ((await createdRes.json()) as any).ad.id;

    // 1. Mini App click tracking (POST /api/ads/:id/click)
    const click1 = await fetch(`${baseUrl}/api/ads/${adId}/click`, {
      method: "POST",
      headers: { Authorization: authFor(user1Id, "Dawit") },
    });
    expect(click1.status).toBe(200);
    expect(((await click1.json()) as any).ctaClicks).toBe(1);

    // 2. Telegram / Showcase redirect link click tracking (GET /api/ads/go/:id)
    const goRes = await fetch(`${baseUrl}/api/ads/go/${adId}?uid=${user3Id}`, {
      redirect: "manual",
    });
    expect(goRes.status).toBe(302);
    expect(goRes.headers.get("location")).toBe("https://addissupplements.example.com/deal");

    // Admin overview reflects total touches + clickers summary
    const adminAdsRes = await fetch(`${baseUrl}/api/admin/ads`, {
      headers: { Authorization: authFor(adminId, "Admin") },
    });
    const adminAdsBody = (await adminAdsRes.json()) as any;
    const trackedAd = adminAdsBody.ads.find((a: any) => a.id === adId);
    expect(trackedAd.ctaClicks).toBe(2);
    expect(trackedAd.ctaClickedBySummary).toContain("Dawit");
    expect(trackedAd.ctaClickedBySummary).toContain(String(user3Id));
  });

  it("posts Header Admin Announcements visible to Trial, Pro, Premium, and Admin users", async () => {
    sendMessageMock.mockClear();
    const postRes = await fetch(`${baseUrl}/api/admin/announcements`, {
      method: "POST",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "System Maintenance",
        message: "New Ethiopian foods added tonight at 20:00 EAT!",
        linkUrl: "https://nibogym.example.com/changelog",
        broadcastTelegram: true,
      }),
    });
    expect(postRes.status).toBe(201);
    const createdAnn = ((await postRes.json()) as any).announcement;
    expect(createdAnn.active).toBe(true);

    // Telegram notification reached Pro, Premium, Free/Trial AND Admin with default emoji header
    const notifiedIds = sendMessageMock.mock.calls.map((c: any[]) => c[0]);
    expect(notifiedIds).toContain(user1Id);
    expect(notifiedIds).toContain(user2Id); // Premium receives Admin Announcements!
    expect(notifiedIds).toContain(user3Id);
    expect(notifiedIds).toContain(adminId);
    expect(String(sendMessageMock.mock.calls[0]?.[1] || "")).toContain(
      "📢 <b>Admin Announcement</b> 📣"
    );

    // Header GET /api/announcements returns active announcement for Premium, Pro, Free & Admin
    for (const [id, name] of [
      [user1Id, "Dawit"],
      [user2Id, "Selam"],
      [user3Id, "Hanna"],
      [adminId, "Admin"],
    ] as const) {
      const res = await fetch(`${baseUrl}/api/announcements`, {
        headers: { Authorization: authFor(id, name) },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.announcements.some((a: any) => a.id === createdAnn.id)).toBe(true);
    }

    // Admin hides announcement -> disappears from GET /api/announcements
    const hideRes = await fetch(`${baseUrl}/api/admin/announcements/${createdAnn.id}/status`, {
      method: "PATCH",
      headers: { Authorization: authFor(adminId, "Admin"), "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
    });
    expect(hideRes.status).toBe(200);

    const afterHide = await fetch(`${baseUrl}/api/announcements`, {
      headers: { Authorization: authFor(user2Id, "Selam") },
    });
    const afterHideBody = (await afterHide.json()) as any;
    expect(afterHideBody.announcements.some((a: any) => a.id === createdAnn.id)).toBe(false);
  });
});
