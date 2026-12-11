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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AppOptions {
  store?: NiboStore | undefined;
  bot?: any | undefined;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "6mb" }));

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
    app.use(
      "/api/bot/webhook",
      secret
        ? webhookCallback(bot, "express", "return", 60_000, secret)
        : webhookCallback(bot, "express", "return", 60_000)
    );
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
    const origin =
      env.WEBAPP_URL?.startsWith("http")
        ? env.WEBAPP_URL.replace(/\/+$/, "")
        : `${req.protocol}://${req.get("host")}`;
    const imgUrl = `${origin}/api/snapshot/${id}?inline=1`;
    const stickerUrl = `${origin}/api/snapshot/${id}`;
    const igIntentUrl =
      "intent://story-camera#Intent;package=com.instagram.android;scheme=instagram;S.browser_fallback_url=https%3A%2F%2Fwww.instagram.com%2F;end;";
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
    <button id="shareBtn" style="flex:1;min-width:160px;background:linear-gradient(135deg,#d946ef,#f43f5e,#f59e0b);color:#fff;border:none;padding:12px 16px;border-radius:999px;font-weight:700;font-size:14px;cursor:pointer;">Share Image to Story</button>
    <a id="igBtn" href="${igIntentUrl}" style="flex:1;min-width:160px;text-align:center;background:#1e293b;color:#fff;text-decoration:none;padding:12px 16px;border-radius:999px;font-weight:700;font-size:14px;">Open IG Story Camera</a>
    <a href="${stickerUrl}" download="nibogym-snapshot.png" style="flex:1;min-width:140px;text-align:center;background:#0071e3;color:#fff;text-decoration:none;padding:12px 16px;border-radius:999px;font-weight:700;font-size:14px;">Save Image</a>
  </div>
  <p id="hint" style="margin:0;font-size:12px;color:#94a3b8;text-align:center;max-width:360px;">Tap <b>Share Image to Story</b> to send directly to Instagram, or <b>Save Image</b> + <b>Open IG Story Camera</b>.</p>
  <script>
    (function(){
      var isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      var isAndroid = /Android/i.test(navigator.userAgent);
      var igBtn = document.getElementById('igBtn');
      if (isIos) igBtn.href = 'instagram://story-camera';
      else if (!isAndroid) igBtn.href = 'https://www.instagram.com/';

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
        } catch (e) {}
        window.location.href = igBtn.href;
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
