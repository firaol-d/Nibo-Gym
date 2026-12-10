import * as crypto from "crypto";
import type { NiboStore } from "../../services/datastore/types.js";
import type {
  Exercise,
  LoggedSet,
  Routine,
  RoutineExercise,
  SessionExercise,
  WorkoutSession,
} from "../../types/domain.js";
import { isUserProActive, type UserService } from "../users/userService.js";
import type { TelegramUser } from "../auth/telegramAuth.js";

export const FREE_ROUTINE_LIMIT = 4; // 3 starter + 1 custom routine on Free; unlimited on Pro

export function calculateEpley1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export interface PreviousExerciseStats {
  exerciseId: string;
  lastDate: string;
  lastSets: Array<{ weightKg: number; reps: number; type: string }>;
  best1RM: number;
}

export class WorkoutService {
  constructor(private store: NiboStore, private userService: UserService) {}

  async listExercises(telegramId: number, query?: string, muscleGroup?: string): Promise<Exercise[]> {
    const all = await this.store.listExercises(telegramId);
    return all.filter((ex) => {
      if (muscleGroup && muscleGroup !== "All" && ex.muscleGroup !== muscleGroup) return false;
      if (query) {
        const q = query.toLowerCase();
        return ex.name.toLowerCase().includes(q) || ex.equipment.toLowerCase().includes(q);
      }
      return true;
    });
  }

  async createCustomExercise(
    telegramId: number,
    input: {
      name: string;
      muscleGroup: Exercise["muscleGroup"];
      equipment: Exercise["equipment"];
      instructions?: string | undefined;
    }
  ): Promise<Exercise> {
    const exercise: Exercise = {
      id: `ex-custom-${crypto.randomUUID().slice(0, 8)}`,
      telegramId,
      name: input.name.trim(),
      muscleGroup: input.muscleGroup,
      equipment: input.equipment,
      instructions: input.instructions?.trim() || "",
      isCustom: true,
    };
    return this.store.createExercise(exercise);
  }

  async deleteCustomExercise(telegramId: number, exerciseId: string): Promise<boolean> {
    return this.store.deleteExercise(telegramId, exerciseId);
  }

  async listRoutines(tgUser: TelegramUser): Promise<Routine[]> {
    await this.userService.getOrCreateUser(tgUser);
    return this.store.listRoutines(tgUser.id);
  }

  async saveRoutine(
    tgUser: TelegramUser,
    input: {
      id?: string | undefined;
      name: string;
      description?: string | undefined;
      exercises: RoutineExercise[];
    }
  ): Promise<Routine> {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const existing = await this.store.listRoutines(tgUser.id);
    const isUpdate = Boolean(input.id && existing.some((r) => r.id === input.id));

    if (!isUpdate && !isUserProActive(profile) && existing.length >= FREE_ROUTINE_LIMIT) {
      const err = new Error(
        `Free plan supports up to ${FREE_ROUTINE_LIMIT} routines. Upgrade to NiboGym Pro for unlimited custom splits.`
      );
      (err as any).statusCode = 403;
      (err as any).code = "PRO_REQUIRED";
      throw err;
    }

    const now = new Date().toISOString();
    const routine: Routine = {
      id: input.id || `rtn-${crypto.randomUUID().slice(0, 8)}`,
      telegramId: tgUser.id,
      name: input.name.trim(),
      description: input.description?.trim() || "",
      exercises: input.exercises,
      createdAt: now,
      updatedAt: now,
    };
    return this.store.saveRoutine(routine);
  }

  async deleteRoutine(telegramId: number, routineId: string): Promise<boolean> {
    return this.store.deleteRoutine(telegramId, routineId);
  }

  async getPreviousExerciseStats(telegramId: number): Promise<Record<string, PreviousExerciseStats>> {
    const sessions = await this.store.listSessions(telegramId, 100);
    const statsMap: Record<string, PreviousExerciseStats> = {};

    // sessions are sorted newest first
    for (const session of sessions) {
      for (const ex of session.exercises) {
        const completedSets = ex.sets.filter((s) => s.completed && s.reps > 0);
        if (completedSets.length === 0) continue;

        let sessionBest1RM = 0;
        for (const s of completedSets) {
          const est = calculateEpley1RM(s.weightKg, s.reps);
          if (est > sessionBest1RM) sessionBest1RM = est;
        }

        const existing = statsMap[ex.exerciseId];
        if (!existing) {
          statsMap[ex.exerciseId] = {
            exerciseId: ex.exerciseId,
            lastDate: session.startedAt,
            lastSets: completedSets.map((s) => ({
              weightKg: s.weightKg,
              reps: s.reps,
              type: s.type,
            })),
            best1RM: sessionBest1RM,
          };
        } else if (sessionBest1RM > existing.best1RM) {
          existing.best1RM = sessionBest1RM;
        }
      }
    }

    return statsMap;
  }

  async listSessions(tgUser: TelegramUser, limit = 30): Promise<WorkoutSession[]> {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const effectiveLimit = isUserProActive(profile) ? Math.min(limit, 200) : Math.min(limit, 15);
    return this.store.listSessions(tgUser.id, effectiveLimit);
  }

  async completeSession(
    tgUser: TelegramUser,
    input: {
      routineId?: string | null | undefined;
      name: string;
      startedAt: string;
      endedAt?: string | undefined;
      durationSeconds: number;
      notes?: string | undefined;
      exercises: SessionExercise[];
    }
  ): Promise<WorkoutSession> {
    await this.userService.getOrCreateUser(tgUser);
    const prevStats = await this.getPreviousExerciseStats(tgUser.id);

    let totalVolumeKg = 0;
    let prsAchieved = 0;

    const processedExercises: SessionExercise[] = input.exercises.map((ex) => {
      const priorBest = prevStats[ex.exerciseId]?.best1RM ?? 0;
      let exercisePrHit = false;

      const updatedSets: LoggedSet[] = ex.sets.map((set) => {
        if (!set.completed) return set;
        if (set.type !== "warmup") {
          totalVolumeKg += set.weightKg * set.reps;
        }
        const est1RM = calculateEpley1RM(set.weightKg, set.reps);
        const isPr = priorBest > 0 && est1RM > priorBest;
        if (isPr && !exercisePrHit) {
          prsAchieved++;
          exercisePrHit = true;
        }
        return { ...set, isPr };
      });

      return { ...ex, sets: updatedSets };
    });

    const session: WorkoutSession = {
      id: `sess-${crypto.randomUUID().slice(0, 8)}`,
      telegramId: tgUser.id,
      routineId: input.routineId ?? null,
      name: input.name.trim() || "Workout Session",
      startedAt: input.startedAt,
      endedAt: input.endedAt || new Date().toISOString(),
      durationSeconds: Math.max(0, Math.round(input.durationSeconds)),
      notes: input.notes?.trim() || "",
      totalVolumeKg: Math.round(totalVolumeKg * 10) / 10,
      prsAchieved,
      exercises: processedExercises,
    };

    return this.store.createSession(session);
  }

  async deleteSession(telegramId: number, sessionId: string): Promise<boolean> {
    return this.store.deleteSession(telegramId, sessionId);
  }
}
