import * as fs from "fs";
import * as path from "path";
import PDFDocument from "pdfkit";
import { fileURLToPath } from "url";
import type { NutritionLog, UserProfile, WorkoutSession } from "../../types/domain.js";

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
    const doc = new PDFDocument({ margin: 48, size: "A4" });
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
    const MARGIN_X = 48;
    const CONTENT_W = PAGE_W - MARGIN_X * 2; // 499.28 centered column
    const BOTTOM_LIMIT = doc.page.height - 52;

    const paintPageBackdrop = () => {
      doc.save();
      doc.rect(0, 0, doc.page.width, doc.page.height).fill("#f4f6fb");
      doc.restore();
    };

    paintPageBackdrop();
    doc.on("pageAdded", () => {
      paintPageBackdrop();
      doc.y = 48;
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
      ensureSpace(46);
      const y = doc.y;
      drawEmoji(emojiFile, MARGIN_X + 2, y + 1, 15);
      doc
        .font(fontBold)
        .fontSize(12.5)
        .fillColor("#0f172a")
        .text(title, MARGIN_X + 23, y, { width: CONTENT_W - 25 });
      doc
        .moveTo(MARGIN_X, y + 20)
        .lineTo(MARGIN_X + 42, y + 20)
        .lineWidth(2.5)
        .strokeColor(accentColor)
        .stroke();
      doc.y = y + 28;
    };

    // =========================================================================
    // 1. CENTERED HERO HEADER CARD
    // =========================================================================
    const heroY = 44;
    const heroH = 92;
    doc.save();
    doc.roundedRect(MARGIN_X, heroY, CONTENT_W, heroH, 16).fill("#0f172a");
    doc.roundedRect(MARGIN_X, heroY, CONTENT_W, 6, 3).fill("#0071e3");
    doc.restore();

    drawEmoji("lifter.png", MARGIN_X + 108, heroY + 20, 20);
    drawEmoji("trophy.png", MARGIN_X + CONTENT_W - 128, heroY + 20, 20);

    doc
      .font(fontBold)
      .fontSize(19)
      .fillColor("#ffffff")
      .text("NiboGym Pro Weekly Report", MARGIN_X + 24, heroY + 18, {
        width: CONTENT_W - 48,
        align: "center",
      });

    const fullName = `${data.profile.firstName} ${data.profile.lastName || ""}`.trim();
    doc
      .font(fontRegular)
      .fontSize(10.5)
      .fillColor("#cbd5e1")
      .text(
        `${fullName}  •  ${data.fromDate} to ${data.toDate}  •  Goal: ${data.profile.goal.toUpperCase()}`,
        MARGIN_X + 24,
        heroY + 48,
        { width: CONTENT_W - 48, align: "center" }
      );

    doc
      .font(fontSemi)
      .fontSize(9.5)
      .fillColor("#60a5fa")
      .text(
        `Daily Target: ${data.profile.calorieTarget} kcal  (P ${data.profile.proteinTargetG}g / C ${data.profile.carbsTargetG}g / F ${data.profile.fatTargetG}g)`,
        MARGIN_X + 24,
        heroY + 66,
        { width: CONTENT_W - 48, align: "center" }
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
        label: "Weight",
        val: `${data.profile.currentWeightKg} kg`,
        color: "#8b5cf6",
      },
    ];

    kpis.forEach((k, idx) => {
      const cx = MARGIN_X + idx * (cardW + gap);
      doc.save();
      doc
        .roundedRect(cx, kpiY, cardW, cardH, 12)
        .fillAndStroke("#ffffff", "#e2e8f0");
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
    // 3. NUTRITION SUMMARY & COACH INSIGHT (2 SEPARATE BOXES)
    // =========================================================================
    const halfW = (CONTENT_W - 12) / 2;
    const boxY = doc.y;
    const boxH = 74;

    // Left Box: 7-Day Average Intake
    doc.save();
    doc.roundedRect(MARGIN_X, boxY, halfW, boxH, 12).fillAndStroke("#ffffff", "#e2e8f0");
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
      .text(`Avg Protein: ${data.avgDailyProteinG}g / day`, MARGIN_X + 14, boxY + 53, {
        width: halfW - 28,
        align: "center",
      });

    // Right Box: Coach Insight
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
      .text(data.coachDetail, rightX + 14, boxY + 32, {
        width: halfW - 28,
        height: 36,
      });

    doc.y = boxY + boxH + 18;

    // =========================================================================
    // 4. MUSCLE GROUP WORKING SETS BOX
    // =========================================================================
    const muscleEntries = Object.entries(data.muscleSets);
    drawSectionHeader("chart.png", "7-Day Muscle Group Working Sets", "#10b981");

    const muscleBoxH = Math.max(44, muscleEntries.length * 22 + 20);
    ensureSpace(muscleBoxH + 10);
    const mBoxY = doc.y;
    doc.save();
    doc.roundedRect(MARGIN_X, mBoxY, CONTENT_W, muscleBoxH, 12).fillAndStroke("#ffffff", "#e2e8f0");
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
        const barW = 250;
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
      doc.roundedRect(MARGIN_X, emptyY, CONTENT_W, 42, 12).fillAndStroke("#ffffff", "#e2e8f0");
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
        const exList = s.exercises
          .map((e) => `${e.exerciseName} (${e.sets.filter((st) => st.completed).length} sets)`)
          .join("  •  ");
        doc.font(fontRegular).fontSize(9);
        const exHeight = exList ? doc.heightOfString(exList, { width: CONTENT_W - 32 }) : 0;
        const cardHeight = 38 + exHeight;
        ensureSpace(cardHeight + 10);

        const sy = doc.y;
        doc.save();
        doc.roundedRect(MARGIN_X, sy, CONTENT_W, cardHeight, 12).fillAndStroke("#ffffff", "#e2e8f0");
        doc.restore();

        const mins = Math.round(s.durationSeconds / 60);
        drawEmoji("muscle.png", MARGIN_X + 14, sy + 11, 13);
        doc
          .font(fontBold)
          .fontSize(10.5)
          .fillColor("#0f172a")
          .text(`${s.startedAt.slice(0, 10)}  —  ${s.name}`, MARGIN_X + 32, sy + 10, {
            width: CONTENT_W - 190,
          });
        doc
          .font(fontSemi)
          .fontSize(9.5)
          .fillColor("#0071e3")
          .text(
            `${mins} min  •  ${s.totalVolumeKg.toLocaleString()} kg${s.prsAchieved > 0 ? `  •  ${s.prsAchieved} PR!` : ""}`,
            MARGIN_X + 14,
            sy + 11,
            { width: CONTENT_W - 28, align: "right" }
          );

        if (exList) {
          doc
            .font(fontRegular)
            .fontSize(9)
            .fillColor("#475569")
            .text(exList, MARGIN_X + 16, sy + 29, { width: CONTENT_W - 32 });
        }
        doc.y = sy + cardHeight + 10;
      }
      doc.y += 8;
    }

    // =========================================================================
    // 6. MEAL INTAKE LOG — SEPARATE DAY BOXES WITH ALL EATEN FOODS
    // =========================================================================
    drawSectionHeader("plate.png", "Meal Intake Log (Last 7 Days)", "#f97316");

    if (data.mealDays.length === 0) {
      ensureSpace(48);
      const emptyY = doc.y;
      doc.save();
      doc.roundedRect(MARGIN_X, emptyY, CONTENT_W, 42, 12).fillAndStroke("#ffffff", "#e2e8f0");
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
        const lineHeights = day.items.map((item) => {
          const line = `• [${item.mealType.toUpperCase()}] ${item.name} (${item.servingLabel})  —  ${item.calories} kcal  (P ${item.proteinG}g / C ${item.carbsG}g / F ${item.fatG}g)`;
          doc.font(fontRegular).fontSize(9.2);
          return Math.max(16, doc.heightOfString(line, { width: CONTENT_W - 36 }) + 4);
        });
        const itemsTotalH = lineHeights.reduce((a, b) => a + b, 0);
        const dayBoxH = 44 + itemsTotalH + 8;

        ensureSpace(Math.min(dayBoxH + 12, 160));
        const dy = doc.y;

        // If a single day has many items and overflows page, render header box + items cleanly
        if (dy + dayBoxH <= BOTTOM_LIMIT) {
          doc.save();
          doc.roundedRect(MARGIN_X, dy, CONTENT_W, dayBoxH, 12).fillAndStroke("#ffffff", "#e2e8f0");
          doc.roundedRect(MARGIN_X, dy, CONTENT_W, 32, 12).fill("#fff7ed");
          doc.rect(MARGIN_X, dy + 20, CONTENT_W, 12).fill("#fff7ed");
          doc.restore();

          drawEmoji("calendar.png", MARGIN_X + 14, dy + 9, 13);
          doc
            .font(fontBold)
            .fontSize(10.5)
            .fillColor("#9a3412")
            .text(day.date, MARGIN_X + 33, dy + 9, { width: 120 });

          drawEmoji("meat.png", MARGIN_X + CONTENT_W - 258, dy + 9, 13);
          doc
            .font(fontSemi)
            .fontSize(9.5)
            .fillColor("#c2410c")
            .text(
              `${day.totalCalories} kcal  •  P ${day.totalProteinG}g  •  C ${day.totalCarbsG}g  •  F ${day.totalFatG}g`,
              MARGIN_X + 14,
              dy + 10,
              { width: CONTENT_W - 28, align: "right" }
            );

          let iy = dy + 40;
          day.items.forEach((item, idx) => {
            const line = `• [${item.mealType.toUpperCase()}] ${item.name} (${item.servingLabel})  —  ${item.calories} kcal  (P ${item.proteinG}g / C ${item.carbsG}g / F ${item.fatG}g)`;
            doc
              .font(fontRegular)
              .fontSize(9.2)
              .fillColor("#1e293b")
              .text(line, MARGIN_X + 18, iy, { width: CONTENT_W - 36 });
            iy += lineHeights[idx] ?? 16;
          });

          doc.y = dy + dayBoxH + 12;
        } else {
          // Paginated fallback for very long daily meal lists
          doc.save();
          doc.roundedRect(MARGIN_X, dy, CONTENT_W, 32, 10).fillAndStroke("#fff7ed", "#fed7aa");
          doc.restore();
          drawEmoji("calendar.png", MARGIN_X + 14, dy + 9, 13);
          doc
            .font(fontBold)
            .fontSize(10.5)
            .fillColor("#9a3412")
            .text(day.date, MARGIN_X + 33, dy + 9, { width: 120 });
          doc
            .font(fontSemi)
            .fontSize(9.5)
            .fillColor("#c2410c")
            .text(
              `${day.totalCalories} kcal  •  P ${day.totalProteinG}g  •  C ${day.totalCarbsG}g  •  F ${day.totalFatG}g`,
              MARGIN_X + 14,
              dy + 10,
              { width: CONTENT_W - 28, align: "right" }
            );
          doc.y = dy + 38;
          for (const item of day.items) {
            ensureSpace(22);
            const line = `• [${item.mealType.toUpperCase()}] ${item.name} (${item.servingLabel})  —  ${item.calories} kcal  (P ${item.proteinG}g / C ${item.carbsG}g / F ${item.fatG}g)`;
            doc
              .font(fontRegular)
              .fontSize(9.2)
              .fillColor("#1e293b")
              .text(line, MARGIN_X + 16, doc.y, { width: CONTENT_W - 32 });
          }
          doc.y += 10;
        }
      }
    }

    doc.end();
  });
}
