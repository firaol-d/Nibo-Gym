import { Client } from "@notionhq/client";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, "../../.env");

dotenv.config({ path: envPath });

function extractNotionId(rawInput?: string): string | null {
  if (!rawInput) return null;
  const cleaned = rawInput.trim();
  const match =
    cleaned.match(/([a-f0-9]{32})/i) ||
    cleaned.match(/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i);
  return match?.[1] ? match[1].replace(/-/g, "") : null;
}

const rawParent = process.env.NOTION_PARENT_PAGE_ID;
const parentPageId = extractNotionId(rawParent);
const apiKey = process.env.NOTION_API_KEY;

if (!parentPageId || !apiKey || apiKey.startsWith("REPLACE_")) {
  console.error("❌ Missing valid NOTION_API_KEY or NOTION_PARENT_PAGE_ID in .env");
  console.error(`Received NOTION_PARENT_PAGE_ID: "${rawParent ?? ""}"`);
  process.exit(1);
}

const notion = new Client({ auth: apiKey });

async function createDb(title: string, properties: Record<string, any>) {
  const db: any = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId! },
    title: [{ type: "text", text: { content: title } }],
    initial_data_source: { properties },
  } as any);
  const dataSourceId = db.data_sources?.[0]?.id as string | undefined;
  return { id: db.id as string, dataSourceId };
}

async function getDataSourceId(databaseId: string, knownDsId?: string): Promise<string> {
  if (knownDsId) return knownDsId;
  const db: any = await notion.databases.retrieve({ database_id: databaseId });
  const dsId = db.data_sources?.[0]?.id;
  if (!dsId) throw new Error(`No data source found for database ${databaseId}`);
  return dsId;
}

function updateEnvFile(vars: Record<string, string>) {
  if (!fs.existsSync(envPath)) return;
  let content = fs.readFileSync(envPath, "utf8");
  for (const [key, val] of Object.entries(vars)) {
    const regex = new RegExp(`^${key}=.*$`, "m");
    if (regex.test(content)) {
      content = content.replace(regex, `${key}=${val}`);
    } else {
      content += `\n${key}=${val}`;
    }
  }
  fs.writeFileSync(envPath, content, "utf8");
}

async function run() {
  console.log(`🚀 Provisioning NiboGym Notion databases under parent page ${parentPageId}...`);

  const usersDb = await createDb("NiboGym · Users & Goals", {
    "Telegram ID": { title: {} },
    Name: { rich_text: {} },
    Username: { rich_text: {} },
    Phone: { phone_number: {} },
    Goal: {
      select: {
        options: [
          { name: "cut", color: "orange" },
          { name: "maintain", color: "blue" },
          { name: "bulk", color: "green" },
        ],
      },
    },
    Activity: {
      select: {
        options: [
          { name: "sedentary", color: "gray" },
          { name: "light", color: "blue" },
          { name: "moderate", color: "green" },
          { name: "active", color: "yellow" },
          { name: "very_active", color: "red" },
        ],
      },
    },
    Sex: {
      select: {
        options: [
          { name: "male", color: "blue" },
          { name: "female", color: "pink" },
        ],
      },
    },
    Age: { number: { format: "number" } },
    "Height (cm)": { number: { format: "number" } },
    "Weight (kg)": { number: { format: "number" } },
    "Target Weight (kg)": { number: { format: "number" } },
    Units: {
      select: {
        options: [
          { name: "metric", color: "blue" },
          { name: "imperial", color: "purple" },
        ],
      },
    },
    "Calorie Target": { number: { format: "number" } },
    "Protein Target (g)": { number: { format: "number" } },
    "Carbs Target (g)": { number: { format: "number" } },
    "Fat Target (g)": { number: { format: "number" } },
    "Water Target (ml)": { number: { format: "number" } },
    Reminders: { checkbox: {} },
    Plan: {
      select: {
        options: [
          { name: "free", color: "gray" },
          { name: "pro", color: "purple" },
          { name: "premium", color: "yellow" },
        ],
      },
    },
    "Pro Expires At": { date: {} },
    "Profile JSON": { rich_text: {} },
  });

  const exercisesDb = await createDb("NiboGym · Custom Exercises", {
    Name: { title: {} },
    "Telegram ID": { rich_text: {} },
    "Muscle Group": {
      select: {
        options: [
          { name: "Chest", color: "red" },
          { name: "Back", color: "blue" },
          { name: "Legs", color: "green" },
          { name: "Shoulders", color: "orange" },
          { name: "Arms", color: "purple" },
          { name: "Core", color: "yellow" },
          { name: "Cardio", color: "pink" },
        ],
      },
    },
    Equipment: {
      select: {
        options: [
          { name: "Barbell", color: "gray" },
          { name: "Dumbbell", color: "blue" },
          { name: "Machine", color: "purple" },
          { name: "Cable", color: "orange" },
          { name: "Bodyweight", color: "green" },
          { name: "Cardio", color: "pink" },
        ],
      },
    },
    Instructions: { rich_text: {} },
  });

  const routinesDb = await createDb("NiboGym · Routines", {
    "Routine Name": { title: {} },
    "Telegram ID": { rich_text: {} },
    Description: { rich_text: {} },
    "Exercises JSON": { rich_text: {} },
    "Updated At": { date: {} },
  });

  const workoutsDb = await createDb("NiboGym · Workout Sessions", {
    "Session Title": { title: {} },
    "Telegram ID": { rich_text: {} },
    "Routine ID": { rich_text: {} },
    "Started At": { date: {} },
    "Ended At": { date: {} },
    "Duration (sec)": { number: { format: "number" } },
    "Total Volume (kg)": { number: { format: "number" } },
    "PRs Achieved": { number: { format: "number" } },
    Notes: { rich_text: {} },
    "Exercises JSON": { rich_text: {} },
  });

  const foodsDb = await createDb("NiboGym · Foods & Saved Meals", {
    Name: { title: {} },
    "Telegram ID": { rich_text: {} },
    "Item Type": {
      select: {
        options: [
          { name: "Food", color: "green" },
          { name: "Saved Meal", color: "blue" },
        ],
      },
    },
    "Serving Size": { number: { format: "number" } },
    "Serving Unit": { rich_text: {} },
    Calories: { number: { format: "number" } },
    "Protein (g)": { number: { format: "number" } },
    "Carbs (g)": { number: { format: "number" } },
    "Fat (g)": { number: { format: "number" } },
    "Items JSON": { rich_text: {} },
  });

  const nutritionDb = await createDb("NiboGym · Nutrition Logs", {
    "Food Name": { title: {} },
    "Telegram ID": { rich_text: {} },
    "Entry Type": {
      select: {
        options: [
          { name: "Food", color: "green" },
          { name: "Daily Snapshot", color: "blue" },
        ],
      },
    },
    "Logged Date": { date: {} },
    "Meal Type": {
      select: {
        options: [
          { name: "breakfast", color: "yellow" },
          { name: "lunch", color: "orange" },
          { name: "dinner", color: "purple" },
          { name: "snack", color: "green" },
          { name: "snapshot", color: "gray" },
        ],
      },
    },
    "Food ID": { rich_text: {} },
    Servings: { number: { format: "number" } },
    "Serving Label": { rich_text: {} },
    Calories: { number: { format: "number" } },
    "Protein (g)": { number: { format: "number" } },
    "Carbs (g)": { number: { format: "number" } },
    "Fat (g)": { number: { format: "number" } },
    "Water (ml)": { number: { format: "number" } },
  });

  const metricsDb = await createDb("NiboGym · Body Metrics", {
    "Entry Title": { title: {} },
    "Telegram ID": { rich_text: {} },
    "Recorded Date": { date: {} },
    "Weight (kg)": { number: { format: "number" } },
    "Body Fat (%)": { number: { format: "number" } },
    "Waist (cm)": { number: { format: "number" } },
    Notes: { rich_text: {} },
  });

  const paymentsDb = await createDb("NiboGym · Pro Payments", {
    "Payment ID": { title: {} },
    "Telegram ID": { rich_text: {} },
    Provider: {
      select: {
        options: [
          { name: "verify_et", color: "green" },
          { name: "telegram_stars", color: "purple" },
          { name: "promo_code", color: "blue" },
          { name: "manual_proof", color: "orange" },
        ],
      },
    },
    Plan: {
      select: {
        options: [
          { name: "pro", color: "purple" },
          { name: "premium", color: "yellow" },
        ],
      },
    },
    Amount: { rich_text: {} },
    Currency: { rich_text: {} },
    Status: {
      select: {
        options: [
          { name: "pending", color: "yellow" },
          { name: "approved", color: "green" },
          { name: "rejected", color: "red" },
        ],
      },
    },
    Reference: { rich_text: {} },
    "Promo Code": { rich_text: {} },
    "Proof URL": { url: {} },
    "Created At": { date: {} },
    "Resolved At": { date: {} },
  });

  const promosDb = await createDb("NiboGym · Promo Codes", {
    Code: { title: {} },
    Effect: {
      select: {
        options: [
          { name: "discount_pct", color: "blue" },
          { name: "free_days", color: "green" },
        ],
      },
    },
    Value: { number: { format: "number" } },
    "Target Plan": {
      select: {
        options: [
          { name: "pro", color: "purple" },
          { name: "premium", color: "yellow" },
          { name: "both", color: "blue" },
        ],
      },
    },
    "Max Uses": { number: { format: "number" } },
    "Current Uses": { number: { format: "number" } },
    Promoter: { rich_text: {} },
    "Payout Rate (ETB)": { number: { format: "number" } },
    "Paid Conversions": { number: { format: "number" } },
    "Total Owed (ETB)": { number: { format: "number" } },
    "Used By": { rich_text: {} },
    "Expires At": { date: {} },
    Active: { checkbox: {} },
    Notes: { rich_text: {} },
    "Created At": { date: {} },
  });

  const adsDb = await createDb("NiboGym · Ads & Sponsors", {
    "Campaign Title": { title: {} },
    Sponsor: { rich_text: {} },
    "Ad Text": { rich_text: {} },
    "Image URL": { url: {} },
    "CTA URL": { url: {} },
    "Contract URL": { url: {} },
    Placement: {
      select: {
        options: [
          { name: "both", color: "purple" },
          { name: "webapp_banner", color: "blue" },
          { name: "telegram_broadcast", color: "green" },
        ],
      },
    },
    Status: {
      select: {
        options: [
          { name: "Scheduled", color: "yellow" },
          { name: "Active", color: "green" },
          { name: "Paused", color: "gray" },
          { name: "Sent", color: "blue" },
          { name: "Archived", color: "brown" },
        ],
      },
    },
    Showcase: { checkbox: {} },
    "Broadcasts Sent": { number: { format: "number" } },
    "CTA Clicks": { number: { format: "number" } },
    "CTA Clicked By": { rich_text: {} },
    "Start Date": { date: {} },
    "Duration Days": { number: { format: "number" } },
    "Times Per Day": { number: { format: "number" } },
    "Schedule JSON": { rich_text: {} },
    "Scheduled At": { date: {} },
    "Expires At": { date: {} },
    "Created At": { date: {} },
  });

  const customFoodsRefDb = await createDb("NiboGym · Custom Foods Reference", {
    Name: { title: {} },
    Brand: { rich_text: {} },
    "Submitted By": { rich_text: {} },
    "Telegram ID": { rich_text: {} },
    "Serving Size": { number: { format: "number" } },
    "Serving Unit": { rich_text: {} },
    Calories: { number: { format: "number" } },
    "Protein (g)": { number: { format: "number" } },
    "Carbs (g)": { number: { format: "number" } },
    "Fat (g)": { number: { format: "number" } },
    Source: {
      select: {
        options: [
          { name: "Custom Food", color: "blue" },
          { name: "Quick Add", color: "purple" },
          { name: "Admin", color: "green" },
        ],
      },
    },
    Status: {
      select: {
        options: [
          { name: "Pending Review", color: "yellow" },
          { name: "Approved", color: "green" },
          { name: "Rejected", color: "red" },
        ],
      },
    },
    "Created At": { date: {} },
  });

  const announcementsDb = await createDb("NiboGym · Admin Announcements", {
    Title: { title: {} },
    Message: { rich_text: {} },
    "Link URL": { url: {} },
    "Posted By": { rich_text: {} },
    "Telegram ID": { rich_text: {} },
    Active: { checkbox: {} },
    "Created At": { date: {} },
  });

  console.log("🔗 Linking relational properties to Users...");
  const usersDsId = await getDataSourceId(usersDb.id, usersDb.dataSourceId);
  const routinesDsId = await getDataSourceId(routinesDb.id, routinesDb.dataSourceId);
  const workoutsDsId = await getDataSourceId(workoutsDb.id, workoutsDb.dataSourceId);

  await notion.dataSources.update({
    data_source_id: routinesDsId,
    properties: {
      User: {
        relation: {
          data_source_id: usersDsId,
          type: "dual_property",
          dual_property: { synced_property_name: "Routines" },
        },
      },
    },
  });

  await notion.dataSources.update({
    data_source_id: workoutsDsId,
    properties: {
      User: {
        relation: {
          data_source_id: usersDsId,
          type: "dual_property",
          dual_property: { synced_property_name: "Workout Sessions" },
        },
      },
    },
  });

  const generatedVars: Record<string, string> = {
    NOTION_USERS_DB_ID: usersDb.id,
    NOTION_EXERCISES_DB_ID: exercisesDb.id,
    NOTION_ROUTINES_DB_ID: routinesDb.id,
    NOTION_WORKOUTS_DB_ID: workoutsDb.id,
    NOTION_FOODS_DB_ID: foodsDb.id,
    NOTION_NUTRITION_DB_ID: nutritionDb.id,
    NOTION_METRICS_DB_ID: metricsDb.id,
    NOTION_PAYMENTS_DB_ID: paymentsDb.id,
    NOTION_PROMOS_DB_ID: promosDb.id,
    NOTION_ADS_DB_ID: adsDb.id,
    NOTION_CUSTOM_FOODS_DB_ID: customFoodsRefDb.id,
    NOTION_ANNOUNCEMENTS_DB_ID: announcementsDb.id,
  };

  updateEnvFile(generatedVars);

  const envBlock = [
    `# NiboGym Notion Database IDs (generated ${new Date().toISOString()})`,
    ...Object.entries(generatedVars).map(([k, v]) => `${k}=${v}`),
    "",
  ].join("\n");

  const outPath = path.resolve(__dirname, "../../.env.generated");
  fs.writeFileSync(outPath, envBlock, "utf8");
  console.log("✅ All 12 NiboGym Notion databases created, linked, and saved to .env!");
  console.log(envBlock);
}

run().catch((err) => {
  console.error("❌ Notion setup failed:", err);
  process.exit(1);
});
