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
    res.setHeader("Content-Type", item.mime);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="nibogym-snapshot.${item.ext}"`
    );
    res.setHeader("Cache-Control", "no-store");
    res.send(item.buf);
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
