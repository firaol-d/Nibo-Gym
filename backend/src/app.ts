import cors from "cors";
import express from "express";
import * as fs from "fs";
import { webhookCallback } from "grammy";
import * as path from "path";
import { fileURLToPath } from "url";
import { env } from "./config/env.js";
import { createAdminRouter } from "./modules/admin/adminRoutes.js";
import { createAdRouter } from "./modules/ads/adRoutes.js";
import { AdService, escapeHtml } from "./modules/ads/adService.js";
import { createRequireActiveAccess } from "./modules/auth/accessMiddleware.js";
import { createRateLimiter } from "./modules/auth/rateLimitMiddleware.js";
import { verifyTelegramAuth } from "./modules/auth/telegramAuth.js";
import { configureBotDependencies, getBot, hasRealBotToken, shouldUseWebhook } from "./modules/bot/bot.js";
import { createMetricsRouter } from "./modules/metrics/metricsRoutes.js";
import { MetricsService } from "./modules/metrics/metricsService.js";
import { getTempSnapshot } from "./modules/metrics/snapshotStore.js";
import { createNutritionRouter } from "./modules/nutrition/nutritionRoutes.js";
import { NutritionService } from "./modules/nutrition/nutritionService.js";
import { createPaymentRouter } from "./modules/payments/paymentRoutes.js";
import { PaymentService } from "./modules/payments/paymentService.js";
import { createUserRouter } from "./modules/users/userRoutes.js";
import { UserService } from "./modules/users/userService.js";
import { createWorkoutRouter } from "./modules/workouts/workoutRoutes.js";
import { WorkoutReminderService } from "./modules/workouts/reminderService.js";
import { WorkoutService } from "./modules/workouts/workoutService.js";
import { getDataStore, type NiboStore } from "./services/datastore/index.js";
import { isSafeHttpUrl, resolveCanonicalOrigin } from "./utils/urlValidation.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AppOptions {
  store?: NiboStore | undefined;
  bot?: any | undefined;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.set("trust proxy", 1);

  // Baseline security headers compatible with Telegram Mini App framing
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Content-Security-Policy",
      "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org;"
    );
    next();
  });

  // Restrict CORS in production to configured WEBAPP_URL origin
  const corsOrigin =
    env.NODE_ENV === "production"
      ? env.WEBAPP_URL && isSafeHttpUrl(env.WEBAPP_URL)
        ? [env.WEBAPP_URL.replace(/\/+$/, "")]
        : false
      : true;
  app.use(cors({ origin: corsOrigin }));

  // Scoped JSON payload limits: 6mb only for base64 snapshot upload routes, 256kb everywhere else
  const smallJsonParser = express.json({ limit: "256kb" });
  const largeSnapshotJsonParser = express.json({ limit: "6mb" });
  app.use((req, res, next) => {
    if (
      req.path === "/api/metrics/share-snapshot" ||
      req.path === "/api/metrics/host-snapshot"
    ) {
      return largeSnapshotJsonParser(req, res, next);
    }
    return smallJsonParser(req, res, next);
  });

  // Global IP rate limiter on /api routes
  app.use(
    "/api",
    createRateLimiter({
      windowMs: 60_000,
      max: 240,
      keyBy: "ip",
      message: "Too many API requests. Please slow down.",
    })
  );

  const store = options.store || getDataStore();
  const userService = new UserService(store);
  const workoutService = new WorkoutService(store, userService);
  const nutritionService = new NutritionService(store, userService);
  const metricsService = new MetricsService(store, userService);
  const paymentService = new PaymentService(store, userService, options.bot);
  const adService = new AdService(store, options.bot);
  const reminderService = new WorkoutReminderService(store, options.bot);

  configureBotDependencies({
    userService,
    workoutService,
    nutritionService,
    metricsService,
    paymentService,
  });

  const bot = options.bot || getBot();
  paymentService.setBot(bot);
  adService.setBot(bot);
  reminderService.setBot(bot);

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      service: "nibogym-backend",
      datastore: store.kind,
    });
  });

  if (hasRealBotToken() && shouldUseWebhook()) {
    const secret =
      env.TELEGRAM_WEBHOOK_SECRET && !env.TELEGRAM_WEBHOOK_SECRET.startsWith("REPLACE_")
        ? env.TELEGRAM_WEBHOOK_SECRET
        : undefined;
    if (env.NODE_ENV === "production" && !secret) {
      console.error(
        "🚨 Refusing to mount unauthenticated /api/bot/webhook in production without TELEGRAM_WEBHOOK_SECRET."
      );
    } else {
      app.use(
        "/api/bot/webhook",
        secret
          ? webhookCallback(bot, "express", "return", 60_000, secret)
          : webhookCallback(bot, "express", "return", 60_000)
      );
    }
  }

  const requireActiveAccess = createRequireActiveAccess(userService);

  app.get("/api/snapshot/:id", (req, res) => {
    const item = getTempSnapshot(String(req.params.id || ""));
    if (!item) {
      return res.status(404).send("Snapshot expired or not found");
    }
    const inline = req.query.inline === "1";
    res.setHeader("Content-Type", item.mime);
    res.setHeader(
      "Content-Disposition",
      `${inline ? "inline" : "attachment"}; filename="nibogym-snapshot.${item.ext}"`
    );
    res.setHeader("Cache-Control", "no-store");
    res.send(item.buf);
  });

  app.get("/api/snapshot/:id/view", (req, res) => {
    const id = String(req.params.id || "").replace(/[^a-f0-9]/gi, "");
    const item = getTempSnapshot(id);
    if (!item) {
      return res.status(404).send("Snapshot expired or not found");
    }
    const origin = resolveCanonicalOrigin(req);
    const imgUrl = `${origin}/api/snapshot/${id}?inline=1`;
    const stickerUrl = `${origin}/api/snapshot/${id}`;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>NiboGym Daily Progress Snapshot</title>
  <meta property="og:title" content="My NiboGym Daily Progress Snapshot" />
  <meta property="og:description" content="Daily workout streak, calories, and macros tracked with NiboGym (@nibogymbot)." />
  <meta property="og:image" content="${imgUrl}" />
  <meta property="snapchat:sticker" content="${stickerUrl}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${imgUrl}" />
</head>
<body style="margin:0;min-height:100vh;background:#070b14;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;gap:16px;">
  <img src="${imgUrl}" alt="NiboGym Snapshot" style="max-width:400px;width:100%;border-radius:20px;box-shadow:0 20px 50px rgba(0,0,0,0.5);" />
  <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;max-width:400px;width:100%;">
    <button id="shareBtn" style="flex:1;min-width:200px;background:linear-gradient(135deg,#0071e3,#5856d6);color:#fff;border:none;padding:13px 18px;border-radius:999px;font-weight:700;font-size:15px;cursor:pointer;">Share to My Socials</button>
    <a href="${stickerUrl}" download="nibogym-snapshot.png" style="flex:1;min-width:140px;text-align:center;background:rgba(255,255,255,0.12);color:#fff;text-decoration:none;padding:13px 16px;border-radius:999px;font-weight:700;font-size:14px;">Save Image</a>
  </div>
  <p id="hint" style="margin:0;font-size:12px;color:#94a3b8;text-align:center;max-width:340px;">Tap <b>Share to My Socials</b> to open your phone share menu (Instagram, WhatsApp, Snapchat, Telegram &amp; more).</p>
  <script>
    (function(){
      var btn = document.getElementById('shareBtn');
      btn.addEventListener('click', async function() {
        try {
          var res = await fetch('${imgUrl}');
          var blob = await res.blob();
          var file = new File([blob], 'nibogym-snapshot.png', { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: 'NiboGym Daily Snapshot' });
            return;
          }
          if (navigator.share) {
            await navigator.share({ title: 'NiboGym Daily Snapshot', url: window.location.href });
            return;
          }
        } catch (e) {}
        document.getElementById('hint').textContent = 'Use Save Image to download the snapshot to your device.';
      });
    })();
  </script>
</body>
</html>`);
  });

  app.use("/api/users", createUserRouter(userService));
  app.use("/api/workouts", verifyTelegramAuth, requireActiveAccess, createWorkoutRouter(workoutService));
  app.use("/api/nutrition", verifyTelegramAuth, requireActiveAccess, createNutritionRouter(nutritionService));
  app.use("/api/metrics", verifyTelegramAuth, requireActiveAccess, createMetricsRouter(metricsService, () => bot));
  app.use("/api/payments", createPaymentRouter(paymentService));
  app.use("/api/ads", createAdRouter(adService, userService));
  app.use("/api/admin", createAdminRouter(store, adService));

  // Header Admin Announcements (visible to all Free, Trial, Pro, Premium, Locked & Admin users)
  app.get("/api/announcements", verifyTelegramAuth, async (_req, res) => {
    try {
      const announcements = await store.listAnnouncements(true);
      res.json({ success: true, announcements });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Public Client Ad Showcase Page (shareable media-kit portfolio of published NiboGym ads)
  app.get("/showcase", async (req, res) => {
    try {
      const showcase = await adService.getPublicShowcase();
      const origin = resolveCanonicalOrigin(req);
      const botHandle = escapeHtml(showcase.botUsername.replace(/^@/, ""));

      const cardsHtml =
        showcase.ads.length === 0
          ? `<div class="empty">No published ad campaigns are marked for showcase yet. Check back soon!</div>`
          : showcase.ads
              .map((ad) => {
                const placementLabel =
                  ad.placement === "both"
                    ? "WebApp Banner + Telegram Broadcast"
                    : ad.placement === "telegram_broadcast"
                      ? "Telegram Broadcast"
                      : "WebApp Banner";
                const statusBadge =
                  ad.status === "Active"
                    ? `<span class="badge live">Live Now</span>`
                    : `<span class="badge done">Published</span>`;
                const sponsorBadge = ad.sponsorName
                  ? `<span class="sponsor">${escapeHtml(ad.sponsorName)}</span>`
                  : "";
                const imgBlock = ad.hasImage
                  ? `<div class="poster"><img src="${origin}/api/ads/showcase/${encodeURIComponent(ad.id)}/image" alt="${escapeHtml(ad.title)}" loading="lazy" /></div>`
                  : "";
                const ctaBlock = ad.ctaUrl
                  ? `<a class="cta" href="${origin}/api/ads/go/${encodeURIComponent(ad.id)}?src=showcase" target="_blank" rel="noopener noreferrer">Visit Campaign Offer ↗</a>`
                  : "";
                return `<article class="card">
  ${imgBlock}
  <div class="card-body">
    <div class="badges">${statusBadge}${sponsorBadge}</div>
    <h2>${escapeHtml(ad.title)}</h2>
    <p class="copy">${escapeHtml(ad.adText).replace(/\n/g, "<br/>")}</p>
    <div class="meta">
      <span>📅 ${escapeHtml(ad.startDate)} · ${ad.durationDays}d run</span>
      <span>📣 ${escapeHtml(placementLabel)}</span>
      <span>🚀 ${ad.totalBroadcastsSent} blast${ad.totalBroadcastsSent === 1 ? "" : "s"} delivered</span>
      <span>👆 ${ad.ctaClicks} CTA tap${ad.ctaClicks === 1 ? "" : "s"}</span>
    </div>
    ${ctaBlock}
  </div>
</article>`;
              })
              .join("\n");

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>NiboGym · Sponsor &amp; Ad Showcase</title>
  <meta property="og:title" content="Advertise on NiboGym · Past Campaigns &amp; Reach" />
  <meta property="og:description" content="Explore previously published sponsor campaigns on NiboGym (${showcase.stats.totalAthletes} athletes, ${showcase.stats.campaignsDelivered} campaigns delivered)." />
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif; background:#070b14; color:#f5f5f7; padding:28px 16px 56px; }
    .wrap { max-width:920px; margin:0 auto; }
    .hero { background: linear-gradient(145deg, rgba(0,113,227,0.18), rgba(52,199,89,0.10)); border:1px solid rgba(255,255,255,0.10); border-radius:28px; padding:28px; margin-bottom:24px; }
    .eyebrow { display:inline-block; font-size:11px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:#60a5fa; background:rgba(0,113,227,0.18); padding:6px 12px; border-radius:999px; margin-bottom:12px; }
    h1 { margin:0 0 8px; font-size:28px; line-height:1.15; letter-spacing:-0.02em; }
    .sub { margin:0; color:#a1a1aa; font-size:14px; line-height:1.5; max-width:640px; }
    .stats { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:12px; margin-top:20px; }
    .stat { background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.08); border-radius:18px; padding:14px; text-align:center; }
    .stat .val { font-size:22px; font-weight:800; color:#fff; }
    .stat .lbl { font-size:11px; color:#94a3b8; margin-top:2px; }
    .grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(280px, 1fr)); gap:18px; }
    .card { background:#111827; border:1px solid rgba(255,255,255,0.09); border-radius:24px; overflow:hidden; display:flex; flex-direction:column; }
    .poster { width:100%; aspect-ratio:16/10; background:#0b1120; overflow:hidden; }
    .poster img { width:100%; height:100%; object-fit:cover; display:block; }
    .card-body { padding:18px; display:flex; flex-direction:column; gap:10px; flex:1; }
    .badges { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
    .badge { font-size:10px; font-weight:700; padding:4px 9px; border-radius:999px; text-transform:uppercase; letter-spacing:0.04em; }
    .badge.live { background:rgba(52,199,89,0.18); color:#34c759; }
    .badge.done { background:rgba(96,165,250,0.18); color:#60a5fa; }
    .sponsor { font-size:11px; font-weight:600; color:#fbbf24; background:rgba(245,158,11,0.14); padding:4px 9px; border-radius:999px; }
    h2 { margin:0; font-size:17px; line-height:1.3; }
    .copy { margin:0; font-size:13px; color:#cbd5e1; line-height:1.5; }
    .meta { margin-top:auto; padding-top:10px; border-top:1px solid rgba(255,255,255,0.07); display:flex; flex-wrap:wrap; gap:8px 12px; font-size:11px; color:#94a3b8; }
    .cta { display:inline-block; text-align:center; background:#0071e3; color:#fff; text-decoration:none; font-size:12px; font-weight:700; padding:10px 14px; border-radius:12px; margin-top:4px; }
    .empty { background:#111827; border:1px dashed rgba(255,255,255,0.15); border-radius:20px; padding:36px; text-align:center; color:#94a3b8; font-size:14px; }
    .pitch { margin-top:28px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.09); border-radius:24px; padding:22px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; }
    .pitch h3 { margin:0 0 4px; font-size:17px; }
    .pitch p { margin:0; font-size:13px; color:#94a3b8; }
    .pitch a { background:linear-gradient(135deg,#0071e3,#34c759); color:#fff; text-decoration:none; font-weight:700; font-size:13px; padding:12px 20px; border-radius:999px; }
    @media (max-width: 520px) { .stats { grid-template-columns:1fr; } h1 { font-size:23px; } }
  </style>
</head>
<body>
  <div class="wrap">
    <section class="hero">
      <div class="eyebrow">NiboGym · Sponsor Portfolio</div>
      <h1>Published Ads &amp; Sponsor Campaigns</h1>
      <p class="sub">Reach active Ethiopian &amp; Telegram gym athletes daily with in-app sponsor banners and direct Telegram broadcasts in Addis Ababa Time (EAT).</p>
      <div class="stats">
        <div class="stat"><div class="val">${showcase.stats.totalAthletes}</div><div class="lbl">Registered Athletes</div></div>
        <div class="stat"><div class="val">${showcase.stats.campaignsDelivered}</div><div class="lbl">Showcased Campaigns</div></div>
        <div class="stat"><div class="val">${showcase.stats.totalBlastsSent}</div><div class="lbl">Campaign Blasts Sent</div></div>
      </div>
    </section>
    <section class="grid">${cardsHtml}</section>
    <section class="pitch">
      <div>
        <h3>Want your brand featured on NiboGym?</h3>
        <p>Run WebApp banners + direct Telegram broadcasts with scheduled EAT delivery slots.</p>
      </div>
      <a href="https://t.me/${botHandle}" target="_blank" rel="noopener noreferrer">Open @${botHandle} on Telegram</a>
    </section>
  </div>
</body>
</html>`);
    } catch (err: any) {
      res.status(500).send("Unable to load NiboGym showcase right now.");
    }
  });

  // Serve built frontend in production (Render single-service deployment)
  const frontendDist = path.resolve(__dirname, "../../frontend/dist");
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get(/^(?!\/(api|health)).*$/, (_req, res) => {
      res.sendFile(path.join(frontendDist, "index.html"));
    });
  }

  return {
    app,
    store,
    userService,
    workoutService,
    nutritionService,
    metricsService,
    paymentService,
    adService,
    reminderService,
    bot,
  };
}
