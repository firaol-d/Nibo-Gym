import cors from "cors";
import express from "express";
import * as fs from "fs";
import { webhookCallback } from "grammy";
import * as path from "path";
import { fileURLToPath } from "url";
import { env } from "./config/env.js";
import { createAdminRouter } from "./modules/admin/adminRoutes.js";
import { createAdRouter } from "./modules/ads/adRoutes.js";
import { AdService } from "./modules/ads/adService.js";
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
