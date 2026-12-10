import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { BOT_COMMANDS, hasRealBotToken } from "./modules/bot/bot.js";
import { startScheduler } from "./modules/cron/scheduler.js";

const { app, store, nutritionService, bot } = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`⚡ NiboGym backend listening on port ${env.PORT} (${env.NODE_ENV}, store=${store.kind})`);
});

if (env.NODE_ENV !== "test" && hasRealBotToken()) {
  const setupBotMenu = async () => {
    await bot.api.setMyCommands(BOT_COMMANDS).catch((err: any) => {
      console.warn("⚠️ Could not register bot commands:", err.message);
    });
    if (env.WEBAPP_URL && env.WEBAPP_URL.startsWith("https://")) {
      await bot.api
        .setChatMenuButton({
          menu_button: {
            type: "web_app",
            text: "🏋️ Open NiboGym",
            web_app: { url: env.WEBAPP_URL },
          },
        })
        .catch((err: any) => {
          console.warn("⚠️ Could not set chat menu button:", err.message);
        });
    }
  };

  const isProduction = env.NODE_ENV === "production";
  const hasHttpsUrl = Boolean(env.WEBAPP_URL && env.WEBAPP_URL.startsWith("https://"));
  const shouldRunWebhook =
    env.USE_WEBHOOK === "true" || (env.USE_WEBHOOK === "auto" && isProduction && hasHttpsUrl);

  if (shouldRunWebhook && env.WEBAPP_URL) {
    const webhookUrl = `${env.WEBAPP_URL.replace(/\/+$/, "")}/api/bot/webhook`;
    const secret =
      env.TELEGRAM_WEBHOOK_SECRET && !env.TELEGRAM_WEBHOOK_SECRET.startsWith("REPLACE_")
        ? env.TELEGRAM_WEBHOOK_SECRET
        : undefined;

    bot.api
      .setWebhook(webhookUrl, {
        drop_pending_updates: false,
        ...(secret ? { secret_token: secret } : {}),
      })
      .then(async () => {
        console.log(`📡 NiboGym Telegram webhook active: ${webhookUrl}`);
        await setupBotMenu();
      })
      .catch((err: any) => {
        console.error("❌ Failed to set Telegram webhook:", err.message);
      });
  } else {
    bot.api
      .deleteWebhook({ drop_pending_updates: false })
      .catch(() => {})
      .then(() => {
        bot
          .start({
            onStart: async (info: any) => {
              console.log(`🤖 NiboGym bot @${info.username} listening in polling mode`);
              await setupBotMenu();
            },
          })
          .catch((err: any) => {
            console.error("❌ Failed to start Telegram bot polling:", err.message);
          });
      });
  }

  startScheduler({ store, nutritionService, bot });
  console.log("⏰ Daily evening NiboGym check-in scheduler registered");
} else if (env.NODE_ENV !== "test") {
  console.log("ℹ️ TELEGRAM_BOT_TOKEN not set yet — running API server without Telegram bot polling.");
}

export default server;
