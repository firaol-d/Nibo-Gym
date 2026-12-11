import * as fs from "fs";
import * as path from "path";
import PDFDocument from "pdfkit";
import { fileURLToPath } from "url";
import type { MealType, NutritionLog, UserProfile, WorkoutSession } from "../../types/domain.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveAssetDir(subDir: "fonts" | "emojis"): string | null {
  const candidates = [
    path.resolve(__dirname, `../../../assets/${subDir}`),
    path.resolve(process.cwd(), `assets/${subDir}`),
    path.resolve(process.cwd(), `backend/assets/${subDir}`),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

const MEAL_GROUPS: Array<{ type: MealType; label: string }> = [
  { type: "breakfast", label: "Breakfast" },
  { type: "lunch", label: "Lunch" },
  { type: "dinner", label: "Dinner" },
  { type: "snack", label: "Snacks" },
];

export interface WeeklyPdfInput {
  profile: UserProfile;
  fromDate: string;
  toDate: string;
  streakDays: number;
  weeklyWorkouts: number;
  weeklyVolumeKg: number;
  muscleSets: Record<string, number>;
  avgDailyCalories: number;
  avgDailyProteinG: number;
  coachHeadline: string;
  coachDetail: string;
  recentSessions: WorkoutSession[];
  mealDays: Array<{
    date: string;
    totalCalories: number;
    totalProteinG: number;
    totalCarbsG: number;
    totalFatG: number;
    items: NutritionLog[];
  }>;
}

export async function generateWeeklyReportPdf(data: WeeklyPdfInput): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 46, size: "A4" });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const fontsDir = resolveAssetDir("fonts");
    const emojisDir = resolveAssetDir("emojis");

    let fontRegular = "Helvetica";
    let fontSemi = "Helvetica-Bold";
    let fontBold = "Helvetica-Bold";

    if (fontsDir) {
      const regPath = path.join(fontsDir, "DidactGothic-Regular.ttf");
      const semiPath = path.join(fontsDir, "Gothic-SemiBold.ttf");
      const boldPath = path.join(fontsDir, "Gothic-Bold.ttf");
      if (fs.existsSync(regPath)) {
        doc.registerFont("CenturyGothic", regPath);
        fontRegular = "CenturyGothic";
      }
      if (fs.existsSync(semiPath)) {
        doc.registerFont("CenturyGothic-Semi", semiPath);
        fontSemi = "CenturyGothic-Semi";
      }
      if (fs.existsSync(boldPath)) {
        doc.registerFont("CenturyGothic-Bold", boldPath);
        fontBold = "CenturyGothic-Bold";
      }
    }

    const emojiPath = (name: string): string | null => {
      if (!emojisDir) return null;
      const p = path.join(emojisDir, name);
      return fs.existsSync(p) ? p : null;
    };

    const PAGE_W = doc.page.width; // 595.28
    const MARGIN_X = 46;
    const CONTENT_W = PAGE_W - MARGIN_X * 2; // 503.28 centered column
    const BOTTOM_LIMIT = doc.page.height - 48;

    const paintPageBackdrop = () => {
      doc.save();
      doc.rect(0, 0, doc.page.width, doc.page.height).fill("#f6f8fc");
      doc.restore();
    };

    paintPageBackdrop();
    doc.on("pageAdded", () => {
      paintPageBackdrop();
      doc.y = 46;
    });

    const ensureSpace = (needed: number) => {
      if (doc.y + needed > BOTTOM_LIMIT) {
        doc.addPage();
      }
    };

    const drawEmoji = (file: string, x: number, y: number, size = 14) => {
      const p = emojiPath(file);
      if (p) {
        doc.image(p, x, y, { width: size, height: size });
      }
    };

    const drawSectionHeader = (emojiFile: string, title: string, accentColor = "#0071e3") => {
      ensureSpace(44);
      const y = doc.y;
      drawEmoji(emojiFile, MARGIN_X, y + 1, 15);
      doc
        .font(fontBold)
        .fontSize(12.5)
        .fillColor("#0f172a")
        .text(title, MARGIN_X + 22, y, { width: CONTENT_W - 22 });
      doc
        .moveTo(MARGIN_X, y + 20)
        .lineTo(MARGIN_X + 48, y + 20)
        .lineWidth(2.5)
        .strokeColor(accentColor)
        .stroke();
      doc.y = y + 28;
    };

    // =========================================================================
    // 1. CENTERED HERO HEADER CARD (Zero overlap with side emojis)
    // =========================================================================
    const heroY = 44;
    const heroH = 96;
    doc.save();
    doc.roundedRect(MARGIN_X, heroY, CONTENT_W, heroH, 14).fill("#0f172a");
    doc.roundedRect(MARGIN_X, heroY, CONTENT_W, 5, 2.5).fill("#0071e3");
    doc.restore();

    drawEmoji("lifter.png", MARGIN_X + 22, heroY + 34, 24);
    drawEmoji("trophy.png", MARGIN_X + CONTENT_W - 46, heroY + 34, 24);

    doc
      .font(fontBold)
      .fontSize(18)
      .fillColor("#ffffff")
      .text("NiboGym Pro Weekly Report", MARGIN_X + 56, heroY + 17, {
        width: CONTENT_W - 112,
        align: "center",
      });

    const fullName = `${data.profile.firstName} ${data.profile.lastName || ""}`.trim();
    const phonePart = data.profile.phone ? `  •  ${data.profile.phone}` : "";
    doc
      .font(fontRegular)
      .fontSize(9.5)
      .fillColor("#cbd5e1")
      .text(
        `${fullName}${phonePart}  •  ${data.fromDate} to ${data.toDate}  •  Goal: ${data.profile.goal.toUpperCase()}`,
        MARGIN_X + 56,
        heroY + 46,
        { width: CONTENT_W - 112, align: "center" }
      );

    doc
      .font(fontSemi)
      .fontSize(9.5)
      .fillColor("#60a5fa")
      .text(
        `Daily Target: ${data.profile.calorieTarget} kcal  (P ${data.profile.proteinTargetG}g / C ${data.profile.carbsTargetG}g / F ${data.profile.fatTargetG}g)`,
        MARGIN_X + 56,
        heroY + 67,
        { width: CONTENT_W - 112, align: "center" }
      );

    doc.y = heroY + heroH + 16;

    // =========================================================================
    // 2. FOUR SEPARATE CENTERED KPI BOXES
    // =========================================================================
    const gap = 10;
    const cardW = (CONTENT_W - gap * 3) / 4;
    const cardH = 68;
    const kpiY = doc.y;

    const kpis = [
      { emoji: "fire.png", label: "Streak", val: `${data.streakDays} Days`, color: "#f97316" },
      { emoji: "lifter.png", label: "Workouts (7d)", val: `${data.weeklyWorkouts}`, color: "#0071e3" },
      {
        emoji: "muscle.png",
        label: "Volume (7d)",
        val: `${data.weeklyVolumeKg.toLocaleString()} kg`,
        color: "#10b981",
      },
      {
        emoji: "scale.png",
        label: "Current Weight",
        val: `${data.profile.currentWeightKg} kg`,
        color: "#8b5cf6",
      },
    ];

    kpis.forEach((k, idx) => {
      const cx = MARGIN_X + idx * (cardW + gap);
      doc.save();
      doc.roundedRect(cx, kpiY, cardW, cardH, 12).fillAndStroke("#ffffff", "#dde4ee");
      doc.restore();

      drawEmoji(k.emoji, cx + cardW / 2 - 8, kpiY + 9, 16);
      doc
        .font(fontBold)
        .fontSize(12)
        .fillColor(k.color)
        .text(k.val, cx + 6, kpiY + 30, { width: cardW - 12, align: "center" });
      doc
        .font(fontRegular)
        .fontSize(8.5)
        .fillColor("#64748b")
        .text(k.label, cx + 6, kpiY + 48, { width: cardW - 12, align: "center" });
    });

    doc.y = kpiY + cardH + 14;

    // =========================================================================
    // 3. NUTRITION AVG & COACH INSIGHT (2 SEPARATE DYNAMIC BOXES)
    // =========================================================================
    const halfW = (CONTENT_W - 12) / 2;
    doc.font(fontRegular).fontSize(8.8);
    const coachDetailH = doc.heightOfString(data.coachDetail, { width: halfW - 28 });
    const boxH = Math.max(76, 40 + coachDetailH);
    ensureSpace(boxH + 14);
    const boxY = doc.y;

    doc.save();
    doc.roundedRect(MARGIN_X, boxY, halfW, boxH, 12).fillAndStroke("#ffffff", "#dde4ee");
    doc.restore();
    drawEmoji("salad.png", MARGIN_X + 14, boxY + 12, 15);
    doc
      .font(fontBold)
      .fontSize(10.5)
      .fillColor("#0f172a")
      .text("7-Day Nutrition Avg", MARGIN_X + 34, boxY + 12, { width: halfW - 44 });
    doc
      .font(fontBold)
      .fontSize(14)
      .fillColor("#10b981")
      .text(`${data.avgDailyCalories} kcal / day`, MARGIN_X + 14, boxY + 33, {
        width: halfW - 28,
        align: "center",
      });
    doc
      .font(fontRegular)
      .fontSize(9.5)
      .fillColor("#475569")
      .text(`Avg Protein: ${data.avgDailyProteinG}g / day`, MARGIN_X + 14, boxY + 54, {
        width: halfW - 28,
        align: "center",
      });

    const rightX = MARGIN_X + halfW + 12;
    doc.save();
    doc.roundedRect(rightX, boxY, halfW, boxH, 12).fillAndStroke("#eff6ff", "#bfdbfe");
    doc.restore();
    drawEmoji("robot.png", rightX + 14, boxY + 12, 15);
    doc
      .font(fontBold)
      .fontSize(10.5)
      .fillColor("#1d4ed8")
      .text(data.coachHeadline, rightX + 34, boxY + 12, { width: halfW - 44 });
    doc
      .font(fontRegular)
      .fontSize(8.8)
      .fillColor("#1e3a8a")
      .text(data.coachDetail, rightX + 14, boxY + 32, { width: halfW - 28 });

    doc.y = boxY + boxH + 18;

    // =========================================================================
    // 4. MUSCLE GROUP WORKING SETS BOX
    // =========================================================================
    const muscleEntries = Object.entries(data.muscleSets);
    drawSectionHeader("chart.png", "7-Day Muscle Group Working Sets", "#10b981");

    const muscleBoxH = Math.max(44, muscleEntries.length * 22 + 20);
    ensureSpace(muscleBoxH + 14);
    const mBoxY = doc.y;
    doc.save();
    doc.roundedRect(MARGIN_X, mBoxY, CONTENT_W, muscleBoxH, 12).fillAndStroke("#ffffff", "#dde4ee");
    doc.restore();

    if (muscleEntries.length === 0) {
      doc
        .font(fontRegular)
        .fontSize(10)
        .fillColor("#64748b")
        .text("No completed working sets logged in the past 7 days.", MARGIN_X + 16, mBoxY + 15, {
          width: CONTENT_W - 32,
          align: "center",
        });
    } else {
      let rowY = mBoxY + 12;
      for (const [muscle, sets] of muscleEntries) {
        doc
          .font(fontSemi)
          .fontSize(10)
          .fillColor("#0f172a")
          .text(muscle, MARGIN_X + 18, rowY, { width: 110 });
        const barW = 252;
        const barX = MARGIN_X + 135;
        const fillW = Math.min(barW, Math.max(8, (sets / 20) * barW));
        doc.save();
        doc.roundedRect(barX, rowY + 4, barW, 7, 3.5).fill("#e2e8f0");
        doc.roundedRect(barX, rowY + 4, fillW, 7, 3.5).fill("#10b981");
        doc.restore();
        doc
          .font(fontBold)
          .fontSize(10)
          .fillColor("#059669")
          .text(`${sets} sets`, barX + barW + 14, rowY, { width: 70, align: "right" });
        rowY += 22;
      }
    }
    doc.y = mBoxY + muscleBoxH + 18;

    // =========================================================================
    // 5. WORKOUT SESSIONS BOXES
    // =========================================================================
    drawSectionHeader("lifter.png", "Workout Sessions (Last 7 Days)", "#0071e3");

    if (data.recentSessions.length === 0) {
      ensureSpace(48);
      const emptyY = doc.y;
      doc.save();
      doc.roundedRect(MARGIN_X, emptyY, CONTENT_W, 42, 12).fillAndStroke("#ffffff", "#dde4ee");
      doc.restore();
      doc
        .font(fontRegular)
        .fontSize(10)
        .fillColor("#64748b")
        .text("No workout sessions logged in the past 7 days.", MARGIN_X + 16, emptyY + 14, {
          width: CONTENT_W - 32,
          align: "center",
        });
      doc.y = emptyY + 56;
    } else {
      for (const s of data.recentSessions) {
        const titleStr = `${s.startedAt.slice(0, 10)}  —  ${s.name}`;
        const exList = s.exercises
          .map((e) => `${e.exerciseName} (${e.sets.filter((st) => st.completed).length} sets)`)
          .join("  •  ");
        doc.font(fontBold).fontSize(10.5);
        const titleH = doc.heightOfString(titleStr, { width: CONTENT_W - 210 });
        doc.font(fontRegular).fontSize(9);
        const exH = exList ? doc.heightOfString(exList, { width: CONTENT_W - 36 }) : 0;
        const cardHeight = 20 + titleH + (exH > 0 ? exH + 8 : 0);

        ensureSpace(cardHeight + 10);
        const sy = doc.y;
        doc.save();
        doc.roundedRect(MARGIN_X, sy, CONTENT_W, cardHeight, 12).fillAndStroke("#ffffff", "#dde4ee");
        doc.restore();

        const mins = Math.round(s.durationSeconds / 60);
        drawEmoji("muscle.png", MARGIN_X + 14, sy + 11, 13);
        doc
          .font(fontBold)
          .fontSize(10.5)
          .fillColor("#0f172a")
          .text(titleStr, MARGIN_X + 32, sy + 10, { width: CONTENT_W - 210 });
        doc
          .font(fontSemi)
          .fontSize(9.5)
          .fillColor("#0071e3")
          .text(
            `${mins} min  •  ${s.totalVolumeKg.toLocaleString()} kg${s.prsAchieved > 0 ? `  •  ${s.prsAchieved} PR!` : ""}`,
            MARGIN_X + CONTENT_W - 172,
            sy + 11,
            { width: 158, align: "right" }
          );

        if (exList) {
          doc
            .font(fontRegular)
            .fontSize(9)
            .fillColor("#475569")
            .text(exList, MARGIN_X + 18, sy + 15 + titleH, { width: CONTENT_W - 36 });
        }
        doc.y = sy + cardHeight + 10;
      }
      doc.y += 8;
    }

    // =========================================================================
    // 6. MEAL INTAKE LOG — STRUCTURED TABLE PER DAY (GROUPED BY MEAL)
    // =========================================================================
    drawSectionHeader("plate.png", "Meal Intake Log (Last 7 Days)", "#f97316");

    // Table column layout totaling 503.28 pt
    const cols = {
      meal: { x: MARGIN_X, w: 62 },
      food: { x: MARGIN_X + 62, w: 170 },
      serving: { x: MARGIN_X + 232, w: 79.28 },
      cal: { x: MARGIN_X + 311.28, w: 48 },
      pro: { x: MARGIN_X + 359.28, w: 48 },
      carb: { x: MARGIN_X + 407.28, w: 48 },
      fat: { x: MARGIN_X + 455.28, w: 48 },
    };

    const drawTableHeader = () => {
      const hy = doc.y;
      const hh = 24;
      doc.save();
      doc.rect(MARGIN_X, hy, CONTENT_W, hh).fill("#1e293b");
      doc.restore();

      doc.font(fontBold).fontSize(8.5).fillColor("#ffffff");
      doc.text("MEAL", cols.meal.x + 8, hy + 7, { width: cols.meal.w - 10 });
      doc.text("FOOD ITEM", cols.food.x + 6, hy + 7, { width: cols.food.w - 8 });
      doc.text("SERVING", cols.serving.x + 6, hy + 7, { width: cols.serving.w - 8 });
      doc.text("KCAL", cols.cal.x + 2, hy + 7, { width: cols.cal.w - 8, align: "right" });
      doc.text("PROT", cols.pro.x + 2, hy + 7, { width: cols.pro.w - 8, align: "right" });
      doc.text("CARB", cols.carb.x + 2, hy + 7, { width: cols.carb.w - 8, align: "right" });
      doc.text("FAT", cols.fat.x + 2, hy + 7, { width: cols.fat.w - 8, align: "right" });
      doc.y = hy + hh;
    };

    const drawTableRow = (params: {
      meal: string;
      food: string;
      serving: string;
      cal: string;
      pro: string;
      carb: string;
      fat: string;
      bg: string;
      textColor: string;
      bold?: boolean;
      borderColor?: string;
    }) => {
      const f = params.bold ? fontBold : fontRegular;
      doc.font(f).fontSize(8.8);
      const foodH = doc.heightOfString(params.food, { width: cols.food.w - 10 });
      const servH = doc.heightOfString(params.serving, { width: cols.serving.w - 10 });
      const rowH = Math.max(22, Math.max(foodH, servH) + 10);

      if (doc.y + rowH > BOTTOM_LIMIT) {
        doc.addPage();
        drawTableHeader();
      }

      const ry = doc.y;
      doc.save();
      doc
        .rect(MARGIN_X, ry, CONTENT_W, rowH)
        .fillAndStroke(params.bg, params.borderColor || "#e2e8f0");
      doc.restore();

      doc.font(f).fontSize(8.8).fillColor(params.textColor);
      doc.text(params.meal, cols.meal.x + 8, ry + 6, { width: cols.meal.w - 10 });
      doc.text(params.food, cols.food.x + 6, ry + 6, { width: cols.food.w - 10 });
      doc.text(params.serving, cols.serving.x + 6, ry + 6, { width: cols.serving.w - 10 });
      doc.text(params.cal, cols.cal.x + 2, ry + 6, { width: cols.cal.w - 8, align: "right" });
      doc.text(params.pro, cols.pro.x + 2, ry + 6, { width: cols.pro.w - 8, align: "right" });
      doc.text(params.carb, cols.carb.x + 2, ry + 6, { width: cols.carb.w - 8, align: "right" });
      doc.text(params.fat, cols.fat.x + 2, ry + 6, { width: cols.fat.w - 8, align: "right" });

      doc.y = ry + rowH;
    };

    if (data.mealDays.length === 0) {
      ensureSpace(48);
      const emptyY = doc.y;
      doc.save();
      doc.roundedRect(MARGIN_X, emptyY, CONTENT_W, 42, 12).fillAndStroke("#ffffff", "#dde4ee");
      doc.restore();
      doc
        .font(fontRegular)
        .fontSize(10)
        .fillColor("#64748b")
        .text("No meals logged in the past 7 days.", MARGIN_X + 16, emptyY + 14, {
          width: CONTENT_W - 32,
          align: "center",
        });
      doc.y = emptyY + 56;
    } else {
      for (const day of data.mealDays) {
        // Ensure at least Day Header + Table Header + 1 row fit together
        ensureSpace(90);

        // Day Banner Header
        const dayHeaderY = doc.y;
        doc.save();
        doc.roundedRect(MARGIN_X, dayHeaderY, CONTENT_W, 28, 8).fill("#0f172a");
        doc.restore();
        drawEmoji("calendar.png", MARGIN_X + 12, dayHeaderY + 7, 13);
        doc
          .font(fontBold)
          .fontSize(10.5)
          .fillColor("#ffffff")
          .text(day.date, MARGIN_X + 31, dayHeaderY + 7, { width: 140 });
        doc
          .font(fontSemi)
          .fontSize(9.5)
          .fillColor("#fbbf24")
          .text(
            `Daily Total: ${day.totalCalories} kcal  (P ${day.totalProteinG}g / C ${day.totalCarbsG}g / F ${day.totalFatG}g)`,
            MARGIN_X + 160,
            dayHeaderY + 8,
            { width: CONTENT_W - 172, align: "right" }
          );
        doc.y = dayHeaderY + 30;

        drawTableHeader();

        for (const group of MEAL_GROUPS) {
          const mealItems = day.items.filter((it) => it.mealType === group.type);
          if (mealItems.length === 0) continue;

          mealItems.forEach((item, idx) => {
            drawTableRow({
              meal: idx === 0 ? group.label : "",
              food: item.name,
              serving: item.servingLabel,
              cal: String(item.calories),
              pro: `${item.proteinG}g`,
              carb: `${item.carbsG}g`,
              fat: `${item.fatG}g`,
              bg: idx % 2 === 0 ? "#ffffff" : "#f8fafc",
              textColor: "#1e293b",
            });
          });

          const mCal = Math.round(mealItems.reduce((s, x) => s + x.calories, 0));
          const mPro = Math.round(mealItems.reduce((s, x) => s + x.proteinG, 0) * 10) / 10;
          const mCarb = Math.round(mealItems.reduce((s, x) => s + x.carbsG, 0) * 10) / 10;
          const mFat = Math.round(mealItems.reduce((s, x) => s + x.fatG, 0) * 10) / 10;

          drawTableRow({
            meal: "",
            food: `${group.label} Subtotal (${mealItems.length} ${mealItems.length === 1 ? "item" : "items"})`,
            serving: "—",
            cal: String(mCal),
            pro: `${mPro}g`,
            carb: `${mCarb}g`,
            fat: `${mFat}g`,
            bg: "#eef2ff",
            textColor: "#3730a3",
            bold: true,
            borderColor: "#c7d2fe",
          });
        }

        // Day Grand Total Footer Row
        drawTableRow({
          meal: "TOTAL",
          food: `All Meals Combined (${day.date})`,
          serving: `${day.items.length} items`,
          cal: String(day.totalCalories),
          pro: `${day.totalProteinG}g`,
          carb: `${day.totalCarbsG}g`,
          fat: `${day.totalFatG}g`,
          bg: "#fff7ed",
          textColor: "#c2410c",
          bold: true,
          borderColor: "#fdba74",
        });

        doc.y += 14;
      }
    }

    doc.end();
  });
}
