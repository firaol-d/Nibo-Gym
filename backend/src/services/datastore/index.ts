import * as path from "path";
import { fileURLToPath } from "url";
import { env } from "../../config/env.js";
import { getNotionClient } from "../../modules/notion/notionClient.js";
import { JsonStore } from "./jsonStore.js";
import { NotionStore } from "./notionStore.js";
import type { NiboStore } from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedStore: NiboStore | null = null;

function hasNotionConfig(): boolean {
  return Boolean(
    env.NOTION_API_KEY &&
      !env.NOTION_API_KEY.startsWith("REPLACE_") &&
      env.NOTION_USERS_DB_ID &&
      env.NOTION_EXERCISES_DB_ID &&
      env.NOTION_ROUTINES_DB_ID &&
      env.NOTION_WORKOUTS_DB_ID &&
      env.NOTION_FOODS_DB_ID &&
      env.NOTION_NUTRITION_DB_ID &&
      env.NOTION_METRICS_DB_ID &&
      env.NOTION_PAYMENTS_DB_ID
  );
}

export function createDataStore(): NiboStore {
  const notionReady = hasNotionConfig();
  const useNotion =
    env.NODE_ENV !== "test" &&
    (env.DATA_STORE_PROVIDER === "notion" ||
      (env.DATA_STORE_PROVIDER === "auto" && notionReady));

  if (useNotion) {
    if (!notionReady) {
      throw new Error(
        "DATA_STORE_PROVIDER=notion requires NOTION_API_KEY and all 8 NOTION_*_DB_ID variables. Run `npm run setup:notion` first."
      );
    }
    console.log("🗄️ Using Notion as NiboGym relational database");
    return new NotionStore(getNotionClient(), {
      usersDbId: env.NOTION_USERS_DB_ID,
      exercisesDbId: env.NOTION_EXERCISES_DB_ID,
      routinesDbId: env.NOTION_ROUTINES_DB_ID,
      workoutsDbId: env.NOTION_WORKOUTS_DB_ID,
      foodsDbId: env.NOTION_FOODS_DB_ID,
      nutritionDbId: env.NOTION_NUTRITION_DB_ID,
      metricsDbId: env.NOTION_METRICS_DB_ID,
      paymentsDbId: env.NOTION_PAYMENTS_DB_ID,
      promosDbId: env.NOTION_PROMOS_DB_ID || undefined,
      adsDbId: env.NOTION_ADS_DB_ID || undefined,
      customFoodsRefDbId: env.NOTION_CUSTOM_FOODS_DB_ID || undefined,
      announcementsDbId: env.NOTION_ANNOUNCEMENTS_DB_ID || undefined,
      parentPageId: env.NOTION_PARENT_PAGE_ID || undefined,
    });
  }

  if (env.NODE_ENV === "test") {
    return new JsonStore(null);
  }

  const dbPath = path.resolve(__dirname, "../../../data/nibogym-db.json");
  console.log(`💾 Notion DB IDs not configured yet; using local JSON fallback (${dbPath})`);
  return new JsonStore(dbPath);
}

export function getDataStore(): NiboStore {
  if (!cachedStore) {
    cachedStore = createDataStore();
  }
  return cachedStore;
}

export type { NiboStore };
