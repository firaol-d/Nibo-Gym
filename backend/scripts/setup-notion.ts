import { Client } from "@notionhq/client";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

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

async function run() {
  console.log(`🚀 Provisioning NiboGym Notion databases under parent page ${parentPageId}...`);

  const usersDb = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId! },
    title: [{ type: "text", text: { content: "NiboGym · Users & Goals" } }],
    properties: {
      "Telegram ID": { title: {} },
      Name: { rich_text: {} },
      Username: { rich_text: {} },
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
          ],
        },
      },
      "Pro Expires At": { date: {} },
      "Profile JSON": { rich_text: {} },
    },
  } as any);

  const exercisesDb = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId! },
    title: [{ type: "text", text: { content: "NiboGym · Custom Exercises" } }],
    properties: {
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
    },
  } as any);

  const routinesDb = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId! },
    title: [{ type: "text", text: { content: "NiboGym · Routines" } }],
    properties: {
      "Routine Name": { title: {} },
      "Telegram ID": { rich_text: {} },
      Description: { rich_text: {} },
      "Exercises JSON": { rich_text: {} },
      "Updated At": { date: {} },
    },
  } as any);

  const workoutsDb = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId! },
    title: [{ type: "text", text: { content: "NiboGym · Workout Sessions" } }],
    properties: {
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
    },
  } as any);

  const foodsDb = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId! },
    title: [{ type: "text", text: { content: "NiboGym · Foods & Saved Meals" } }],
    properties: {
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
    },
  } as any);

  const nutritionDb = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId! },
    title: [{ type: "text", text: { content: "NiboGym · Nutrition Logs" } }],
    properties: {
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
    },
  } as any);

  const metricsDb = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId! },
    title: [{ type: "text", text: { content: "NiboGym · Body Metrics" } }],
    properties: {
      "Entry Title": { title: {} },
      "Telegram ID": { rich_text: {} },
      "Recorded Date": { date: {} },
      "Weight (kg)": { number: { format: "number" } },
      "Body Fat (%)": { number: { format: "number" } },
      "Waist (cm)": { number: { format: "number" } },
      Notes: { rich_text: {} },
    },
  } as any);

  const paymentsDb = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId! },
    title: [{ type: "text", text: { content: "NiboGym · Pro Payments" } }],
    properties: {
      "Payment ID": { title: {} },
      "Telegram ID": { rich_text: {} },
      Provider: {
        select: {
          options: [
            { name: "telegram_stars", color: "purple" },
            { name: "promo_code", color: "blue" },
            { name: "manual_proof", color: "orange" },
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
      "Proof URL": { url: {} },
      "Created At": { date: {} },
      "Resolved At": { date: {} },
    },
  } as any);

  console.log("🔗 Linking relational properties to Users...");
  await notion.databases.update({
    database_id: routinesDb.id,
    properties: {
      User: {
        relation: {
          database_id: usersDb.id,
          type: "dual_property",
          dual_property: { synced_property_name: "Routines" },
        },
      },
    },
  } as any);

  await notion.databases.update({
    database_id: workoutsDb.id,
    properties: {
      User: {
        relation: {
          database_id: usersDb.id,
          type: "dual_property",
          dual_property: { synced_property_name: "Workout Sessions" },
        },
      },
    },
  } as any);

  const envBlock = [
    `# NiboGym Notion Database IDs (generated ${new Date().toISOString()})`,
    `NOTION_USERS_DB_ID=${usersDb.id}`,
    `NOTION_EXERCISES_DB_ID=${exercisesDb.id}`,
    `NOTION_ROUTINES_DB_ID=${routinesDb.id}`,
    `NOTION_WORKOUTS_DB_ID=${workoutsDb.id}`,
    `NOTION_FOODS_DB_ID=${foodsDb.id}`,
    `NOTION_NUTRITION_DB_ID=${nutritionDb.id}`,
    `NOTION_METRICS_DB_ID=${metricsDb.id}`,
    `NOTION_PAYMENTS_DB_ID=${paymentsDb.id}`,
    "",
  ].join("\n");

  const outPath = path.resolve(__dirname, "../../.env.generated");
  fs.writeFileSync(outPath, envBlock, "utf8");
  console.log("✅ All 8 NiboGym Notion databases created and linked!");
  console.log(`📄 Saved database IDs to ${outPath}:\n`);
  console.log(envBlock);
}

run().catch((err) => {
  console.error("❌ Notion setup failed:", err);
  process.exit(1);
});
