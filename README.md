# NiboGym · Telegram Mini App, Bot & Notion Fitness Database

NiboGym is a full-stack Telegram Mini App (TWA) and Telegram Bot backed by **Notion** as a relational fitness datastore, built on the architecture of `Telegram-Sales-Webapp` (Express + TypeScript + GrammY + Vite + React + Tailwind CSS v4 + Apple Design UI).

---

## Architecture Overview

- **Frontend (`frontend/`)**: Vite + React + TypeScript + Tailwind CSS v4 + `@telegram-apps/sdk-react`
  - **Today**: Calorie ring, Protein/Carbs/Fat progress bars, water tracker, quick morning weigh-in, streak & Pro coach card.
  - **Train**: Starter & custom workout splits, exercise library, **Active Workout Mode** with live elapsed timer, auto-starting **Rest Timer** (with sound + Telegram haptics), previous session lookup (`Last: 80kg × 8`), PR detection, and Pro **Plate Calculator**.
  - **Fuel**: Calorie & macro logging by meal, **Recent Foods**, **Saved Meals**, **Quick Add**, **Copy Yesterday**, custom food builder.
  - **Progress**: Bodyweight + 7-day rolling average chart, 1RM strength progression, 7-day muscle set volume, TDEE & macro calculator (Mifflin-St Jeor).
  - **NiboGym Pro (Paid Feature)**: Telegram Stars (`XTR`) checkout, promo code redemption, and manual transfer proof approval via Admin Telegram Bot buttons.
- **Backend (`backend/`)**: Express 5 + TypeScript + Zod + GrammY + `node-cron` + `@notionhq/client` (rate-limited to 3 req/sec with exponential backoff and read-through caching).
- **Database (`Notion`)**: 8 linked Notion databases provisioned automatically via `npm run setup:notion` (with automatic local JSON fallback when Notion keys are not yet configured).

---

## Secrets & Setup Guide (`.env`)

A `.env` file has been created at the project root. Open `.env` and fill in:

1. **Telegram Bot (`@BotFather`)**:
   - `TELEGRAM_BOT_TOKEN` — Token from `@BotFather` (`/newbot`)
   - `TELEGRAM_BOT_USERNAME` — Your bot username without `@`
   - `TELEGRAM_ADMIN_CHAT_IDS` — Your numeric Telegram user ID (get it from `@userinfobot`)
2. **Notion Database (`notion.so/profile/integrations`)**:
   - Create an Internal Integration and copy the token into `NOTION_API_KEY`
   - Create a blank Notion page, click `••• -> Connections -> Add connection` and select your integration, then copy the Page ID (the 32-character ID in the Notion URL) into `NOTION_PARENT_PAGE_ID`
   - Run `npm run setup:notion` — this creates all 8 Notion databases automatically and saves their IDs to `.env.generated`. Copy those 8 `NOTION_*_DB_ID` lines into `.env`.
3. **Hosting / Webhook (Production)**:
   - `WEBAPP_URL` — Your public HTTPS URL (e.g. `https://nibogym.onrender.com`)
   - `TELEGRAM_WEBHOOK_SECRET` — Any random secret string
   - `ALLOW_LOCAL_DEV_AUTH=false` in production!
4. **Paid Pro Settings**:
   - `PRO_STARS_PRICE` (default `150` Telegram Stars)
   - `PRO_DURATION_DAYS` (default `30` days)
   - `PRO_PROMO_CODES` (comma-separated promo codes, default `NIBOPRO`)
   - `MANUAL_PAYMENT_INSTRUCTIONS` (optional bank/Telebirr/CBE instructions if accepting manual receipt proofs)

---

## Running Locally

```bash
# 1. Install dependencies (root + backend + frontend)
npm run build

# 2. Provision your Notion databases (once NOTION_API_KEY & NOTION_PARENT_PAGE_ID are in .env)
npm run setup:notion

# 3. Run backend tests
npm test

# 4. Start backend (port 3000) and frontend (port 5173) in two terminals
npm run dev:backend
npm run dev:frontend
```
