import PDFDocument from "pdfkit";
import type { NutritionLog, UserProfile, WorkoutSession } from "../../types/domain.js";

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
    const doc = new PDFDocument({ margin: 42, size: "A4" });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const ensureSpace = (neededHeight = 60) => {
      if (doc.y + neededHeight > doc.page.height - 50) {
        doc.addPage();
      }
    };

    // Header
    doc.fontSize(20).fillColor("#0071e3").text("NiboGym Pro · Weekly Fitness & Meal Report");
    doc
      .fontSize(10)
      .fillColor("#6e6e73")
      .text(
        `Athlete: ${data.profile.firstName} ${data.profile.lastName || ""}  |  Period: ${data.fromDate} to ${data.toDate}  |  Goal: ${data.profile.goal.toUpperCase()}`
      );
    doc.moveDown(0.8);

    // Summary Box
    doc
      .fontSize(11)
      .fillColor("#1d1d1f")
      .text("Weekly Highlights", { underline: true });
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor("#1d1d1f");
    doc.text(
      `• Streak: ${data.streakDays} days   |   Workouts (7d): ${data.weeklyWorkouts}   |   Volume (7d): ${data.weeklyVolumeKg.toLocaleString()} kg`
    );
    doc.text(
      `• Current Weight: ${data.profile.currentWeightKg} kg (Target: ${data.profile.targetWeightKg} kg)`
    );
    doc.text(
      `• Daily Targets: ${data.profile.calorieTarget} kcal  (P ${data.profile.proteinTargetG}g / C ${data.profile.carbsTargetG}g / F ${data.profile.fatTargetG}g)`
    );
    doc.text(
      `• 7-Day Logged Average: ${data.avgDailyCalories} kcal/day  |  ${data.avgDailyProteinG}g protein/day`
    );
    doc.moveDown(0.4);
    doc.fillColor("#0071e3").text(`Coach Insight: ${data.coachHeadline} — ${data.coachDetail}`);
    doc.moveDown(0.9);

    // Muscle Volume Section
    ensureSpace(80);
    doc.fontSize(12).fillColor("#1d1d1f").text("7-Day Muscle Group Working Sets", { underline: true });
    doc.moveDown(0.3);
    const muscleEntries = Object.entries(data.muscleSets);
    if (muscleEntries.length === 0) {
      doc.fontSize(10).fillColor("#6e6e73").text("No completed working sets logged in the past 7 days.");
    } else {
      doc.fontSize(10).fillColor("#1d1d1f");
      for (const [muscle, sets] of muscleEntries) {
        doc.text(`• ${muscle}: ${sets} sets`);
      }
    }
    doc.moveDown(0.9);

    // Workout Sessions Section
    ensureSpace(80);
    doc.fontSize(12).fillColor("#1d1d1f").text("Workout Sessions (Last 7 Days)", { underline: true });
    doc.moveDown(0.3);
    if (data.recentSessions.length === 0) {
      doc.fontSize(10).fillColor("#6e6e73").text("No workout sessions logged in the past 7 days.");
    } else {
      for (const s of data.recentSessions) {
        ensureSpace(45);
        const mins = Math.round(s.durationSeconds / 60);
        doc
          .fontSize(10)
          .fillColor("#1d1d1f")
          .text(
            `• ${s.startedAt.slice(0, 10)} — ${s.name} (${mins} min, ${s.totalVolumeKg.toLocaleString()} kg${s.prsAchieved > 0 ? `, ${s.prsAchieved} PR` : ""})`
          );
        const exSummary = s.exercises
          .map((e) => `${e.exerciseName} (${e.sets.filter((st) => st.completed).length} sets)`)
          .join(", ");
        if (exSummary) {
          doc.fontSize(9).fillColor("#6e6e73").text(`   ${exSummary}`);
        }
      }
    }
    doc.moveDown(0.9);

    // Meal Intake Export Section
    ensureSpace(80);
    doc.fontSize(12).fillColor("#1d1d1f").text("Meal Intake Log (Last 7 Days)", { underline: true });
    doc.moveDown(0.3);
    if (data.mealDays.length === 0) {
      doc.fontSize(10).fillColor("#6e6e73").text("No meals logged in the past 7 days.");
    } else {
      for (const day of data.mealDays) {
        ensureSpace(55);
        doc
          .fontSize(10.5)
          .fillColor("#0071e3")
          .text(
            `${day.date}  —  ${day.totalCalories} kcal  (P ${day.totalProteinG}g | C ${day.totalCarbsG}g | F ${day.totalFatG}g)`
          );
        for (const item of day.items) {
          ensureSpace(22);
          doc
            .fontSize(9.5)
            .fillColor("#1d1d1f")
            .text(
              `   • [${item.mealType}] ${item.name} (${item.servingLabel}) — ${item.calories} kcal (P ${item.proteinG}g / C ${item.carbsG}g / F ${item.fatG}g)`
            );
        }
        doc.moveDown(0.35);
      }
    }

    doc.end();
  });
}
