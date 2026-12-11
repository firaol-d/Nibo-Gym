import { Router } from "express";
import { z } from "zod";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import type { WorkoutService } from "./workoutService.js";

const createExerciseSchema = z.object({
  name: z.string().min(2).max(80),
  muscleGroup: z.enum(["Chest", "Back", "Legs", "Shoulders", "Arms", "Core", "Cardio"]),
  equipment: z.enum(["Barbell", "Dumbbell", "Machine", "Cable", "Bodyweight", "Cardio"]),
  instructions: z.string().max(400).optional(),
});

const saveRoutineSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2).max(80),
  description: z.string().max(240).optional(),
  exercises: z
    .array(
      z.object({
        exerciseId: z.string().min(1),
        exerciseName: z.string().min(1),
        muscleGroup: z.string().min(1),
        targetSets: z.number().int().min(1).max(20),
        targetReps: z.string().min(1).max(20),
        targetWeightKg: z.number().min(0).max(1000).optional(),
        restSeconds: z.number().int().min(10).max(600),
      })
    )
    .min(1),
});

const completeSessionSchema = z.object({
  routineId: z.string().nullable().optional(),
  name: z.string().min(1).max(100),
  startedAt: z.string().min(1),
  endedAt: z.string().optional(),
  durationSeconds: z.number().min(0),
  notes: z.string().max(500).optional(),
  exercises: z.array(
    z.object({
      exerciseId: z.string().min(1),
      exerciseName: z.string().min(1),
      muscleGroup: z.string().min(1),
      restSeconds: z.number().int().min(0).max(600),
      sets: z.array(
        z.object({
          setNumber: z.number().int().min(1),
          type: z.enum(["warmup", "working", "drop", "failure"]),
          weightKg: z.number().min(0).max(1000),
          reps: z.number().int().min(0).max(1000),
          rpe: z.number().min(1).max(10).optional(),
          completed: z.boolean(),
        })
      ),
    })
  ),
});

export function createWorkoutRouter(workoutService: WorkoutService) {
  const router = Router();
  router.use(verifyTelegramAuth);

  router.get("/exercises", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const q = typeof req.query.q === "string" ? req.query.q : undefined;
      const muscleGroup = typeof req.query.muscleGroup === "string" ? req.query.muscleGroup : undefined;
      const exercises = await workoutService.listExercises(req.telegramUser.id, q, muscleGroup);
      res.json({ success: true, exercises });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/exercises", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = createExerciseSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid exercise", details: parsed.error.issues });
      }
      const exercise = await workoutService.createCustomExercise(req.telegramUser.id, parsed.data);
      res.status(201).json({ success: true, exercise });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete("/exercises/:id", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const ok = await workoutService.deleteCustomExercise(req.telegramUser.id, String(req.params.id));
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/routines", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const routines = await workoutService.listRoutines(req.telegramUser);
      res.json({ success: true, routines });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/routines", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = saveRoutineSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid routine", details: parsed.error.issues });
      }
      const routine = await workoutService.saveRoutine(req.telegramUser, parsed.data);
      res.status(201).json({ success: true, routine });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({ success: false, error: err.message, code: err.code });
    }
  });

  router.delete("/routines/:id", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const ok = await workoutService.deleteRoutine(req.telegramUser.id, String(req.params.id));
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/previous-stats", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const stats = await workoutService.getPreviousExerciseStats(req.telegramUser.id);
      res.json({ success: true, stats });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/sessions", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || "30"), 10) || 30));
      const sessions = await workoutService.listSessions(req.telegramUser, limit);
      res.json({ success: true, sessions });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/sessions", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = completeSessionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Invalid workout session", details: parsed.error.issues });
      }
      const session = await workoutService.completeSession(req.telegramUser, parsed.data as any);
      res.status(201).json({ success: true, session });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete("/sessions/:id", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const ok = await workoutService.deleteSession(req.telegramUser.id, String(req.params.id));
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
