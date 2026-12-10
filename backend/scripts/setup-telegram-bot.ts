import { Bot } from "grammy";
import * as dotenv from "dotenv";
import * as path from "path";
import { fileURLToPath } from "url";
import {
  BOT_COMMANDS,
  BOT_DESCRIPTION,
  BOT_SHORT_DESCRIPTION,
  hasRealBotToken,
} from "../src/modules/bot/bot.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

async function run() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const webAppUrl = process.env.WEBAPP_URL;
  const setWebhookFlag = process.argv.includes("--set-webhook");

  if (!hasRealBotToken(token)) {
    console.error("❌ Missing valid TELEGRAM_BOT_TOKEN in .env");
    process.exit(1);
  }

  const bot = new Bot(token!);
  const me = await bot.api.getMe();
  console.log(`🤖 Connected to Telegram bot @${me.username}`);

  await bot.api.setMyCommands(BOT_COMMANDS);
  console.log("✅ Bot commands menu registered.");

  await bot.api.setMyShortDescription(BOT_SHORT_DESCRIPTION);
  await bot.api.setMyDescription(BOT_DESCRIPTION);
  console.log("✅ Bot pre-start welcome description & bio registered.");

  if (webAppUrl && webAppUrl.startsWith("https://")) {
    await bot.api.setChatMenuButton({
      menu_button: {
        type: "web_app",
        text: "🏋️ Open NiboGym",
        web_app: { url: webAppUrl },
      },
    });
    console.log(`✅ Persistent Mini App menu button set to ${webAppUrl}`);

    if (setWebhookFlag) {
      const webhookUrl = `${webAppUrl.replace(/\/+$/, "")}/api/bot/webhook`;
      const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
      await bot.api.setWebhook(webhookUrl, {
        drop_pending_updates: false,
        ...(secret && !secret.startsWith("REPLACE_") ? { secret_token: secret } : {}),
      });
      console.log(`✅ Webhook configured: ${webhookUrl}`);
    }
  } else {
    console.log("ℹ️ WEBAPP_URL is not an HTTPS URL yet; skipped menu button & webhook setup.");
  }
}

run().catch((err) => {
  console.error("❌ Bot setup failed:", err);
  process.exit(1);
});
