# NiboGym · Telegram Mini App, Bot & Notion Fitness Database

NiboGym is a full-stack Telegram Mini App (TWA) and Telegram Bot backed by **Notion** as a relational fitness datastore. Built on an Express 5 + TypeScript + GrammY + Vite + React 19 + Tailwind CSS v4 architecture with an Apple-inspired glass UI.

---

## Key Features

### 🏋️ Train (Gym & Progressive Overload)
- **Starter & Custom Splits**: Pre-seeded Push / Pull / Legs templates, routine creator & editor with customizable target sets, reps, and rest times per movement.
- **Exercise Library**: 34+ seeded gym exercises across Chest, Back, Legs, Shoulders, Arms, Core, and Cardio, plus custom exercises.
- **Active Workout Mode**: Live elapsed timer, auto-starting **Rest Timer** (audio chime + Telegram haptics), previous session lookup (`Last: 80 kg × 8`), set tags (`W` Warmup, Working, `D` Drop, `F` Failure), session notes, `localStorage` crash protection, Epley 1RM PR detection, and an in-workout **Plate Calculator** (Pro).
- **Workout History**: Review or delete past sessions with volume and PR badges.

### 🔥 Fuel (Calorie & Nutrition Tracker)
- **Daily Calorie & Macro Dashboard**: Calorie progress ring, Protein / Carbs / Fat targets, hydration tracker (`+250ml` / `+500ml`), and date navigation.
- **Fast Food Logging**: 32+ seeded foods (including gym staples & Ethiopian foods), **Recent Foods**, **Quick Add**, **Copy Yesterday**, custom food creator, and multi-ingredient **Saved Meals** builder.
- **Global Search & Barcodes**: Live **Open Food Facts** search and barcode `#` lookup.

### 📈 Progress & Goal Engine
- **Bodyweight & Measurements**: Daily check-ins with a **7-day rolling average** SVG trend chart, body fat %, and waist tracking.
- **Strength & Muscle Analytics**: Estimated 1RM progression per exercise, 7-day working sets per muscle group, consistency streak, and **Metric (`kg/cm`) ↔ Imperial (`lbs`)** unit toggle.
- **Mifflin-St Jeor TDEE Calculator**: Automatic calorie & macro calculation by goal (*Cut*, *Maintain*, *Lean Bulk*) plus manual target overrides and instant **Notion Sync**.

### 🤖 Telegram Bot (`@nibogymbot`) & Pro Features
- **Quick Chat Commands**:
  - `/start` — Welcome message & persistent **🏋️ Open NiboGym** Mini App button
  - `/today` — Live daily calorie, macro & water breakdown
  - `/eat <food text>` — Natural-language food logger (e.g. `/eat 2 eggs and 1 banana`, `/eat lunch: 150g chicken breast and 200g white rice`)
  - `/logweight <kg>` — Log morning weigh-in directly from chat
  - `/pro` — Upgrade to **NiboGym Pro**
  - `/export` — **(Pro)** Sends both a formatted Telegram summary (workouts, muscle sets, **7-day meal intake**) **and** a downloadable **PDF Weekly Report** (`pdfkit`)
- **Automated Check-Ins**: Daily 20:00 evening Telegram check-in reminders (opt-in per user).
- **NiboGym Pro Monetization**: Supports **Telegram Stars (`XTR`)** native Mini App checkout, promo code redemption (`NIBOPRO`), and optional manual bank-transfer proof submission with Admin inline **Approve / Reject** buttons on Telegram.

---

## Project Structure

```text
├── backend/
│   ├── scripts/
│   │   ├── setup-notion.ts         # Creates & links all 8 Notion databases
│   │   └── setup-telegram-bot.ts   # Registers commands, welcome text, menu button & webhook
│   └── src/
│       ├── config/env.ts           # Zod environment validation
│       ├── data/seedCatalog.ts     # Seeded exercises, foods & starter splits
│       ├── modules/
│       │   ├── auth/               # Telegram HMAC-SHA256 initData validation
│       │   ├── bot/                # GrammY bot commands, Stars & admin callbacks
│       │   ├── cron/               # Daily evening check-in scheduler
│       │   ├── metrics/            # Bodyweight rolling average, 1RM & weekly export data
│       │   ├── notion/             # Rate-limited (3 req/s) Notion client with retries
│       │   ├── nutrition/          # Food logs, saved meals, Open Food Facts & /eat parser
│       │   ├── payments/           # Telegram Stars, promo codes & manual proof approvals
│       │   ├── reports/            # PDFKit weekly fitness & meal intake report generator
│       │   ├── users/              # Onboarding & Mifflin-St Jeor TDEE calculator
│       │   └── workouts/           # Routines, sessions, progressive overload & PRs
│       ├── services/datastore/     # NotionStore (2m TTL cache) & JsonStore fallback
│       ├── app.ts                  # Express app & static frontend serving
│       └── server.ts               # Server, bot polling/webhook & cron entrypoint
├── frontend/
│   ├── public/nibogym-avatar.jpg   # NiboGym profile avatar & favicon
│   └── src/
│       ├── components/             # Header, Navigation, Today, Train, Fuel, Progress, Pro modal
│       └── lib/                    # API client, Telegram WebApp SDK helpers & unit conversions
├── .env.example                    # Environment variables template
├── render.yaml                     # Render single-service production blueprint
└── package.json                    # Root workspace scripts
```

---

## Setup & Local Development

### 1. Prerequisites & Install
Install **Node.js 20+ LTS**, then install dependencies and build the frontend:
```powershell
npm run build
```

### 2. Configure Secrets (`.env`)
Copy `.env.example` to `.env` and fill in:
- **Telegram (`@BotFather` & `@userinfobot`)**:
  - `TELEGRAM_BOT_TOKEN` — Token from `@BotFather`
  - `TELEGRAM_BOT_USERNAME` — Bot username without `@`
  - `TELEGRAM_ADMIN_CHAT_IDS` — Your numeric Telegram user ID (for manual Pro approvals)
  - `TELEGRAM_WEBHOOK_SECRET` — Any random secret string for webhook verification
- **Notion (`notion.so/profile/integrations`)**:
  - `NOTION_API_KEY` — Internal integration secret (`ntn_...`)
  - `NOTION_PARENT_PAGE_ID` — ID/URL of a Notion page shared with your integration (`••• → Connections`)
- **Provision Notion Databases**:
  ```powershell
  npm run setup:notion
  ```
  This creates and links all 8 Notion databases automatically (`Users`, `Exercises`, `Routines`, `Workouts`, `Foods`, `Nutrition`, `Metrics`, `Payments`) and writes their IDs into `.env`.

### 3. Run Tests & Start Locally
```powershell
npm test
npm run typecheck
npm start
```
Open **`http://localhost:3000`** in your browser (`ALLOW_LOCAL_DEV_AUTH=true` enables local browser preview). For UI hot-reload during development, run `npm run dev:backend` and `npm run dev:frontend` in two terminals.

---

## Deploying to Render

1. Push your repository to GitHub (`.env` is gitignored).
2. On **Render** (`dashboard.render.com`), click **New + → Blueprint** and connect your repository — Render uses `render.yaml`.
3. Add all `sync: false` secrets from `.env` in Render's **Environment** tab (keeping `ALLOW_LOCAL_DEV_AUTH=false` and `DATA_STORE_PROVIDER=notion`).
4. Once live, set `WEBAPP_URL=https://<your-app>.onrender.com` in your local `.env` and run once:
   ```powershell
   npm run setup:webhook
   ```
   This registers bot commands, the pre-start welcome description, the persistent **🏋️ Open NiboGym** menu button, and the Telegram webhook.
5. *(Bot Profile Picture)*: Open **`@BotFather`** on Telegram → `/setuserpic` → select your bot → upload `frontend/public/nibogym-avatar.jpg`.
