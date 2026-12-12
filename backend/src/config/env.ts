import * as dotenv from "dotenv";
import * as path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

export const envSchema = z.object({
  PORT: z.string().default("3000"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATA_STORE_PROVIDER: z.enum(["auto", "notion", "json"]).default("auto"),
  TELEGRAM_BOT_TOKEN: z.string().default("test-bot-token"),
  TELEGRAM_BOT_USERNAME: z.string().default("NiboGymBot"),
  WEBAPP_URL: z.string().optional(),
  USE_WEBHOOK: z.enum(["true", "false", "auto"]).default("auto"),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  TELEGRAM_ADMIN_CHAT_IDS: z.string().optional().default(""),
  ALLOW_LOCAL_DEV_AUTH: z
    .string()
    .optional()
    .default("true")
    .transform((v) => v === "true"),
  LOCAL_DEV_USER_ID: z
    .string()
    .optional()
    .default("1000001")
    .transform((v) => parseInt(v, 10) || 1000001),
  LOCAL_DEV_USER_NAME: z.string().optional().default("Nibo Athlete"),
  NOTION_API_KEY: z.string().optional().default(""),
  NOTION_PARENT_PAGE_ID: z.string().optional().default(""),
  NOTION_USERS_DB_ID: z.string().optional().default(""),
  NOTION_EXERCISES_DB_ID: z.string().optional().default(""),
  NOTION_ROUTINES_DB_ID: z.string().optional().default(""),
  NOTION_WORKOUTS_DB_ID: z.string().optional().default(""),
  NOTION_FOODS_DB_ID: z.string().optional().default(""),
  NOTION_NUTRITION_DB_ID: z.string().optional().default(""),
  NOTION_METRICS_DB_ID: z.string().optional().default(""),
  NOTION_PAYMENTS_DB_ID: z.string().optional().default(""),
  NOTION_PROMOS_DB_ID: z.string().optional().default(""),
  NOTION_ADS_DB_ID: z.string().optional().default(""),
  NOTION_CUSTOM_FOODS_DB_ID: z.string().optional().default(""),
  NOTION_ANNOUNCEMENTS_DB_ID: z.string().optional().default(""),
  VERIFY_ET_API_KEY: z.string().optional().default(""),
  TRIAL_DAYS: z
    .string()
    .optional()
    .default("3")
    .transform((v) => Math.max(0, parseInt(v, 10) || 3)),
  PRO_PRICE_ETB: z
    .string()
    .optional()
    .default("295")
    .transform((v) => Math.max(1, parseInt(v, 10) || 295)),
  PREMIUM_PRICE_ETB: z
    .string()
    .optional()
    .default("350")
    .transform((v) => Math.max(1, parseInt(v, 10) || 350)),
  PRO_STARS_PRICE: z
    .string()
    .optional()
    .default("150")
    .transform((v) => Math.max(1, parseInt(v, 10) || 150)),
  PREMIUM_STARS_PRICE: z
    .string()
    .optional()
    .default("180")
    .transform((v) => Math.max(1, parseInt(v, 10) || 180)),
  PRO_DURATION_DAYS: z
    .string()
    .optional()
    .default("30")
    .transform((v) => Math.max(1, parseInt(v, 10) || 30)),
  PRO_PROMO_CODES: z.string().optional().default(""),
  MANUAL_PAYMENT_INSTRUCTIONS: z.string().optional().default(""),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(rawEnv: Record<string, unknown>): Env {
  const effectiveRaw = {
    ...rawEnv,
    WEBAPP_URL: rawEnv.WEBAPP_URL || rawEnv.RENDER_EXTERNAL_URL,
  };
  const parsed = envSchema.safeParse(effectiveRaw);
  if (!parsed.success) {
    const errorMessages = parsed.error.issues
      .map((issue) => `[${issue.path.join(".") || "root"}]: ${issue.message}`)
      .join("; ");
    throw new Error(`Environment validation failed: ${errorMessages}`);
  }
  return parsed.data;
}

export const env = validateEnv(process.env);
