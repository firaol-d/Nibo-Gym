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

const parentPageId = extractNotionId(process.env.NOTION_PARENT_PAGE_ID);
const apiKey = process.env.NOTION_API_KEY;

if (!parentPageId || !apiKey) {
  console.error("❌ Missing NOTION_API_KEY or NOTION_PARENT_PAGE_ID in .env");
  process.exit(1);
}

const notion = new Client({ auth: apiKey });

async function getDataSourceId(databaseId: string): Promise<string> {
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
  const usersDbId = extractNotionId(process.env.NOTION_USERS_DB_ID);
  const paymentsDbId = extractNotionId(process.env.NOTION_PAYMENTS_DB_ID);

  if (usersDbId) {
    const usersDsId = await getDataSourceId(usersDbId);
    await notion.dataSources.update({
      data_source_id: usersDsId,
      properties: {
        Plan: {
          select: {
            options: [
              { name: "free", color: "gray" },
              { name: "pro", color: "purple" },
              { name: "premium", color: "yellow" },
            ],
          },
        },
      },
    });
    console.log("✅ Updated NiboGym · Users & Goals Plan options (added 'premium')");
  }

  if (paymentsDbId) {
    const paymentsDsId = await getDataSourceId(paymentsDbId);
    await notion.dataSources.update({
      data_source_id: paymentsDsId,
      properties: {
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
      },
    });
    console.log("✅ Updated NiboGym · Pro Payments schema (added 'verify_et' & 'Plan')");
  }

  const updates: Record<string, string> = {};

  if (!extractNotionId(process.env.NOTION_PROMOS_DB_ID)) {
    const promosDb: any = await notion.databases.create({
      parent: { type: "page_id", page_id: parentPageId! },
      title: [{ type: "text", text: { content: "NiboGym · Promo Codes" } }],
      initial_data_source: {
        properties: {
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
          "Expires At": { date: {} },
          Active: { checkbox: {} },
          Notes: { rich_text: {} },
          "Created At": { date: {} },
        },
      },
    } as any);
    updates.NOTION_PROMOS_DB_ID = promosDb.id;
    console.log(`✅ Created NiboGym · Promo Codes (${promosDb.id})`);
  } else {
    console.log("ℹ️ NOTION_PROMOS_DB_ID already set, skipping creation.");
  }

  const adsDbId = extractNotionId(process.env.NOTION_ADS_DB_ID);
  if (!adsDbId) {
    const adsDb: any = await notion.databases.create({
      parent: { type: "page_id", page_id: parentPageId! },
      title: [{ type: "text", text: { content: "NiboGym · Ads & Sponsors" } }],
      initial_data_source: {
        properties: {
          "Campaign Title": { title: {} },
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
              ],
            },
          },
          "Start Date": { date: {} },
          "Duration Days": { number: { format: "number" } },
          "Times Per Day": { number: { format: "number" } },
          "Schedule JSON": { rich_text: {} },
          "Scheduled At": { date: {} },
          "Expires At": { date: {} },
          "Created At": { date: {} },
        },
      },
    } as any);
    updates.NOTION_ADS_DB_ID = adsDb.id;
    console.log(`✅ Created NiboGym · Ads & Sponsors (${adsDb.id})`);
  } else {
    const adsDsId = await getDataSourceId(adsDbId);
    await notion.dataSources.update({
      data_source_id: adsDsId,
      properties: {
        "Start Date": { date: {} },
        "Duration Days": { number: { format: "number" } },
        "Times Per Day": { number: { format: "number" } },
        "Schedule JSON": { rich_text: {} },
      },
    });
    console.log("✅ Updated NiboGym · Ads & Sponsors schema with EAT schedule properties");
  }

  const customFoodsDbId = extractNotionId(process.env.NOTION_CUSTOM_FOODS_DB_ID);
  if (!customFoodsDbId) {
    const refDb: any = await notion.databases.create({
      parent: { type: "page_id", page_id: parentPageId! },
      title: [{ type: "text", text: { content: "NiboGym · Custom Foods Reference" } }],
      initial_data_source: {
        properties: {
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
        },
      },
    } as any);
    updates.NOTION_CUSTOM_FOODS_DB_ID = refDb.id;
    console.log(`✅ Created NiboGym · Custom Foods Reference (${refDb.id})`);
  } else {
    const cfDsId = await getDataSourceId(customFoodsDbId);
    await notion.dataSources.update({
      data_source_id: cfDsId,
      properties: {
        Source: {
          select: {
            options: [
              { name: "Custom Food", color: "blue" },
              { name: "Quick Add", color: "purple" },
              { name: "Admin", color: "green" },
            ],
          },
        },
      },
    });
    console.log("✅ Updated NiboGym · Custom Foods Reference schema with 'Source'");
  }

  if (Object.keys(updates).length > 0) {
    updateEnvFile(updates);
    console.log("✅ Saved new database IDs to .env:", updates);
  }
}

run().catch((err) => {
  console.error("❌ Migration v2 failed:", err);
  process.exit(1);
});
