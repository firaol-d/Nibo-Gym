# 🏋️ NiboGym · Telegram Mini App, AI-Ready Bot & Notion Fitness Platform

<p align="center">
  <img src="./frontend/public/nibogym-avatar.jpg" alt="NiboGym Avatar" width="120" style="border-radius: 999px;" />
</p>

**NiboGym** is an all-in-one **Telegram Mini App (TWA)** and **Telegram Bot (`@nibogymbot`)** powered by **Notion** as its relational cloud database. Designed with a sleek Apple-inspired glass UI (smooth Light/Dark transition ✨), NiboGym tracks progressive-overload workouts, calories, macros, hydration, body metrics, weekly PDF reports, Ethiopian **Verify.et** payments, promo codes, and **Addis Ababa Time (EAT)** automated ad campaigns.

---

## 🌟 Core Features at a Glance

### 1. 💪 Train · Gym & Progressive Overload Engine
- **Starter & Custom Splits**: Comes pre-seeded with Push / Pull / Legs templates plus an interactive routine creator & editor (`targetSets`, `targetReps`, `targetWeightKg`, `restSeconds`).
- **Focused Selected-Exercise Editing**: Already-selected movements stay pinned at the top so you can tune sets, reps, rest timers, or target kg directly without clutter.
- **34+ Seeded Exercises + Custom Library**: Covers Chest, Back, Legs, Shoulders, Arms, Core, and Cardio across Barbell, Dumbbell, Machine, Cable, Bodyweight, and Cardio equipment.
- **Live Active Workout Mode**:
  - Elapsed session clock + auto-starting **Rest Timer** with audio chime & Telegram haptic feedback 📳
  - Inline previous-session comparison (`Last: 80 kg × 8`)
  - Set tags: **W** (Warmup), **Working**, **D** (Drop Set), **F** (Failure)
  - Automatic **Epley 1RM Personal Record (PR)** detection 🏆
  - In-workout **Barbell Plate Calculator**
  - `localStorage` crash recovery so active workouts survive accidental app closes

### 2. 🔥 Fuel · Calorie, Macro & Hydration Tracker
- **Live Daily Dashboard**: Animated calorie ring, Protein / Carbs / Fat macro bars, hydration tracker (`+250 ml` / `+500 ml`), and seamless date navigation.
- **32+ Ethiopian & Gym Staple Foods**: Includes injera, shiro, lentils, tibs, oats, whey protein, chicken breast, eggs, bananas, plus **Recent Foods**, **Quick Add**, **Copy Yesterday**, custom foods, and multi-ingredient **Saved Meals**.
- **Global Search & Barcodes**: Live **Open Food Facts** integration + barcode `#` lookup 🔍.

### 3. 📈 Progress · Analytics & Adaptive TDEE Coach
- **Body Metrics & Trend Smoothing**: Daily weigh-ins with a **7-day rolling average** SVG trend chart, body fat %, and waist circumference.
- **Strength & Muscle Volume**: Exercise 1RM curves, 7-day working sets per muscle group, consistency streak counter 🔥, and instant **Metric (`kg/cm`) ↔ Imperial (`lbs`)** switching.
- **Mifflin-St Jeor + Adaptive Calorie Calibration**: Automatically calculates BMR, TDEE, and goal macros (*Cut*, *Maintain*, *Lean Bulk*) and adapts weekly targets based on your real weight trend.

### 4. 🤖 Telegram Bot (`@nibogymbot`) & PDF Weekly Reports
- **Phone Verification Onboarding**: Upon `/start`, new users share their Telegram contact phone number once and immediately receive the persistent **🏋️ Open NiboGym** Mini App launcher.
- **Chat Commands**:
  - `/start` — Onboarding, phone capture, & full welcome guide
  - `/today` — Instant daily calories, macros, and water summary in chat
  - `/eat <food text>` — Natural-language meal logging (e.g., `/eat 2 eggs and 1 banana`, `/eat lunch: 150g chicken breast and 200g white rice`)
  - `/logweight <kg>` — Log bodyweight directly from chat (e.g., `/logweight 75.5`)
  - `/pro` — View Pro / Premium tiers and open instant upgrade checkout
  - `/export` — Generates **both**:
    1. A structured Telegram weekly digest (workouts, muscle volume, **full food-by-food meal intake**)
    2. A styled **Century Gothic PDF Weekly Report** (`pdfkit`) featuring itemized meal tables (Breakfast / Lunch / Dinner / Snack + daily totals), emojis, and separator cards 📄
- **Daily Check-In Scheduler**: Opt-in **20:00** evening nutrition check-in reminders via `node-cron`.

---

## 💳 Monetization, Verify.et & 3-Day Free Trial

NiboGym includes a full subscription & trial engine designed for Ethiopian and global athletes:

| Tier | Price | Features | Ads |
| :--- | :--- | :--- | :--- |
| 🆓 **Free Trial** | **3 Days Free** (`TRIAL_DAYS=3`) | Full access to Train, Fuel, Progress & Bot for first 3 days | Shown |
| 👑 **NiboGym Pro** | **295 ETB / month** (`150 Stars`) | Full unlimited access after trial ends, PDF exports, AI Coach | Shown |
| ✨ **NiboGym Premium** | **350 ETB / month** (`180 Stars`) | Everything in Pro + **100% Ad-Free** (WebApp & Bot) | **None 🚫** |

### 🔒 Automatic Trial Lockout
- After **3 days** from account creation without an active `pro` or `premium` plan, `/api/workouts`, `/api/nutrition`, and `/api/metrics` return `402 TRIAL_EXPIRED`.
- The Mini App locks behind a dedicated upgrade screen until the athlete completes checkout (admins in `TELEGRAM_ADMIN_CHAT_IDS` remain exempt).

### ⚡ Instant Status Activation & Verify.et Gateway
- **Verify.et Bank & Mobile Money Gateway**: Athletes pay via **Telebirr, CBE, CBE Birr, Dashen, BOA, Awash, or Amole**, paste their transaction reference, and NiboGym verifies via `POST https://api.verify.et/api/v1/verify` (with automatic duplicate-reference protection `409`, ETB amount verification, and sandbox mode when `VERIFY_ET_API_KEY` is blank).
- **Zero-Wait Account Flip**: Paying via **Verify.et**, **Telegram Stars (`XTR`)**, **Promo Codes**, or **Admin Approval** immediately clears the Notion user cache (`clearUserCache`) and flips the user badge to **PRO** or **PREMIUM** right away.

---

## 🛠️ Admin Control Center (Promos & EAT Scheduled Ads)

Accessible exclusively to Telegram IDs listed in `TELEGRAM_ADMIN_CHAT_IDS`:

### 🎟️ Promo Code Manager (`NiboGym · Promo Codes`)
- Create promo codes with custom rules:
  - **Effect**: Percentage Discount (`% OFF`, e.g. `50% OFF`) or **Free Days** unlock
  - **Target Plan**: `pro`, `premium`, or `both`
  - **Max Uses Cap**: Limit redemptions to e.g. `4`, `5`, or `6` people (`currentUses < maxUses`)
  - **Expiry Window**: Active for `N` days + per-user duplicate redemption check
- **Broadcast to All Users**: One-click button announces any promo code via Telegram Bot to all registered athletes.
- **Delete** promo codes anytime from Admin UI or Notion.

### 📣 Ads & Sponsors Scheduler (`NiboGym · Ads & Sponsors` · Addis Ababa Time `EAT / UTC+3`)
- **Simple, Predictable Scheduling**:
  - Pick **Starting Date** (EAT), **Days Up** (e.g., `3` days), and **Times / Day** (`1x` to `6x`).
  - Automatically generates editable **East African Standard Time (EAT, Addis Ababa)** time slots (e.g., `09:00`, `13:00`, `19:00` for `3x/day`).
- **Google Drive Assets & Contracts**:
  - Paste a **Google Drive share link** (`Anyone with the link → Viewer`) in **Image URL** — NiboGym auto-resolves & pre-fetches the image buffer so Telegram photo broadcasts & Mini App banners load reliably.
  - Store sponsor **Contract Agreement** Google Drive links right on each campaign row.
- **Placements**: `WebApp Banner + Telegram Broadcast`, `WebApp Banner Only`, or `Telegram Broadcast Only`.
- **Premium Ad-Free Guarantee**: Both WebApp banners (`GET /api/ads/active`) and Telegram broadcasts **automatically skip** `Premium` members (`350 ETB/mo`) and `Admins`.

---

## 🗂️ Notion Relational Architecture (10 Databases)

Provisioned automatically via `npm run setup:notion` (or upgraded in-place via `npx tsx backend/scripts/migrate-notion-v2.ts`):

1. `NiboGym · Users & Goals` (`NOTION_USERS_DB_ID`)
2. `NiboGym · Custom Exercises` (`NOTION_EXERCISES_DB_ID`)
3. `NiboGym · Routines` (`NOTION_ROUTINES_DB_ID`) — linked relationally to Users
4. `NiboGym · Workout Sessions` (`NOTION_WORKOUTS_DB_ID`) — linked relationally to Users
5. `NiboGym · Foods & Saved Meals` (`NOTION_FOODS_DB_ID`)
6. `NiboGym · Nutrition Logs` (`NOTION_NUTRITION_DB_ID`)
7. `NiboGym · Body Metrics` (`NOTION_METRICS_DB_ID`)
8. `NiboGym · Pro Payments` (`NOTION_PAYMENTS_DB_ID`)
9. `NiboGym · Promo Codes` (`NOTION_PROMOS_DB_ID`)
10. `NiboGym · Ads & Sponsors` (`NOTION_ADS_DB_ID`)

---

## 📁 Project Structure

```text
├── backend/
│   ├── scripts/
│   │   ├── setup-notion.ts           # Creates & links all 10 Notion databases
│   │   ├── migrate-notion-v2.ts      # Upgrades existing 8-DB workspaces to v2 (Promos + EAT Ads)
│   │   └── setup-telegram-bot.ts     # Registers commands, welcome text, menu button & webhook
│   └── src/
│       ├── config/env.ts             # Zod environment validation (pricing, trial, Notion, Verify.et)
│       ├── data/seedCatalog.ts       # Seeded exercises, foods & starter splits
│       ├── modules/
│       │   ├── admin/adminRoutes.ts  # Admin stats, Promo CRUD/broadcast & EAT Ad scheduler API
│       │   ├── ads/                  # EAT multi-slot ad engine, Google Drive resolver & active banner API
│       │   ├── auth/                 # Telegram HMAC-SHA256 auth + 3-day trial lockout middleware
│       │   ├── bot/                  # GrammY bot (/start phone capture, /eat, /export PDF, Stars, Admin callbacks)
│       │   ├── cron/scheduler.ts     # Daily 20:00 reminders & 1-minute EAT ad slot dispatcher
│       │   ├── metrics/              # Rolling bodyweight averages, 1RM curves & weekly export aggregator
│       │   ├── notion/               # Rate-limited (3 req/s) Notion SDK v5 client with retries
│       │   ├── nutrition/            # Logs, Saved Meals, Open Food Facts & /eat parser
│       │   ├── payments/             # Verify.et gateway, Telegram Stars, Promo engine & manual receipts
│       │   ├── reports/              # PDFKit weekly workout + Century Gothic meal-intake PDF generator
│       │   ├── users/                # Onboarding, access state engine & Mifflin-St Jeor TDEE calculator
│       │   └── workouts/             # Splits, active sessions, progressive overload & PR detection
│       ├── services/datastore/       # NotionStore (TTL cache) & JsonStore test/dev fallback
│       ├── app.ts                    # Express 5 app, routes, lockout guards & SPA serving
│       └── server.ts                 # HTTP server, webhook/polling & scheduler entrypoint
├── frontend/
│   ├── public/nibogym-avatar.jpg     # NiboGym branding avatar & favicon
│   └── src/
│       ├── components/
│       │   ├── AdminView.tsx         # Admin Control Center (Stats, Promo Manager, EAT Ad Scheduler)
│       │   ├── Header.tsx            # PRO / PREMIUM / TRIAL / LOCKED badges & smooth theme toggle
│       │   ├── Navigation.tsx        # Bottom glass pill bar (+ Admin tab for admins)
│       │   ├── ProUpgradeModal.tsx   # Pro (295 ETB) vs Premium (350 ETB) + Verify.et + Promos + Stars
│       │   ├── TodayView.tsx         # Overview rings, water & quick weight logging
│       │   ├── TrainView.tsx         # Selected-first routine editor, live session & Plate Calculator
│       │   ├── FuelView.tsx          # Macro dashboard, saved meals & Open Food Facts search
│       │   └── ProgressView.tsx      # Weight/1RM SVG charts, TDEE settings & Notion sync
│       └── lib/api.ts                # Typed Telegram Mini App API client
├── .env.example                      # Complete environment variable template
├── render.yaml                       # Render single-service production deployment blueprint
└── package.json                      # Root workspace commands
```

---

## ⚙️ Local Setup & Deployment

### 1. Install Dependencies & Build
Requires **Node.js 20+ LTS**:
```powershell
npm run build
```

### 2. Configure `.env`
Copy `.env.example` to `.env` and fill in your credentials:
- **Telegram**: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_ADMIN_CHAT_IDS`, `TELEGRAM_WEBHOOK_SECRET`, `WEBAPP_URL`
- **Notion**: `NOTION_API_KEY`, `NOTION_PARENT_PAGE_ID`
- **Verify.et & Pricing**: `VERIFY_ET_API_KEY` *(optional: sandbox runs when blank)*, `TRIAL_DAYS=3`, `PRO_PRICE_ETB=295`, `PREMIUM_PRICE_ETB=350`, `PRO_STARS_PRICE=150`, `PREMIUM_STARS_PRICE=180`

### 3. Provision Notion Databases
```powershell
npm run setup:notion
```
*(Already on an earlier 8-DB setup? Run `npx tsx backend/scripts/migrate-notion-v2.ts` to upgrade in place without losing data!)*

### 4. Run Tests & Verify Typecheck
```powershell
npm run typecheck
npm test
```

### 5. Local Development (2 Terminals)
```powershell
# Terminal 1 — Backend API + Bot + Cron Scheduler (port 3000)
npm run dev:backend

# Terminal 2 — Vite React Frontend (port 5173, proxies /api -> 3000)
npm run dev:frontend
```

### 6. Production Deployment on Render (`render.yaml`)
1. Connect your GitHub repository to **Render** as a Web Service (using the included [render.yaml](file:///c:/Users/firaol.l/Videos/Nibo%20Gym/render.yaml)).
2. Set `DATA_STORE_PROVIDER=notion`, `ALLOW_LOCAL_DEV_AUTH=false`, `WEBAPP_URL=https://<your-app>.onrender.com`, all 10 `NOTION_*_DB_ID` keys, and `VERIFY_ET_API_KEY`.
3. Every `git push` builds both frontend & backend (`npm run build`), serves the Mini App from Express, activates the Telegram webhook (`/api/bot/webhook`), and starts the EAT Ad & Check-In schedulers automatically! 🚀
