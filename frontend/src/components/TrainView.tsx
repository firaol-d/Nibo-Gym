import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  History,
  Minus,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import {
  api,
  type Exercise,
  type PreviousExerciseStat,
  type Routine,
  type RoutineExercise,
  type SessionExercise,
  type SetType,
  type UnitSystem,
  type WorkoutSession,
} from '../lib/api';
import { setTelegramClosingConfirmation, triggerHaptic } from '../lib/telegram';
import { formatWeight, fromDisplayWeight, toDisplayWeight, weightUnit } from '../lib/units';

export interface ActiveWorkoutState {
  routineId: string | null;
  name: string;
  startedAt: string;
  notes: string;
  exercises: SessionExercise[];
}

interface TrainViewProps {
  isPro: boolean;
  units: UnitSystem;
  activeWorkout: ActiveWorkoutState | null;
  onChangeActiveWorkout: (next: ActiveWorkoutState | null) => void;
  onWorkoutCompleted: () => void;
  onOpenPro: () => void;
}

const MUSCLE_GROUPS = ['All', 'Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio'] as const;

function playRestCompleteTone() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // ignore audio blocks
  }
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function calculatePlatesPerSide(totalKg: number, barKg = 20): number[] {
  const plates = [25, 20, 15, 10, 5, 2.5, 1.25];
  let remaining = Math.max(0, (totalKg - barKg) / 2);
  const out: number[] = [];
  for (const p of plates) {
    while (remaining >= p - 0.001) {
      out.push(p);
      remaining -= p;
    }
  }
  return out;
}

export const TrainView: React.FC<TrainViewProps> = ({
  isPro,
  units,
  activeWorkout,
  onChangeActiveWorkout,
  onWorkoutCompleted,
  onOpenPro,
}) => {
  const [subTab, setSubTab] = useState<'routines' | 'exercises' | 'history'>('routines');
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [prevStats, setPrevStats] = useState<Record<string, PreviousExerciseStat>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQ, setSearchQ] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<string>('All');
  const [showExercisePicker, setShowExercisePicker] = useState(false);

  const [showCustomExModal, setShowCustomExModal] = useState(false);
  const [customExName, setCustomExName] = useState('');
  const [customExMuscle, setCustomExMuscle] = useState<Exercise['muscleGroup']>('Chest');
  const [customExEquip, setCustomExEquip] = useState<Exercise['equipment']>('Dumbbell');

  // Routine Create / Edit Modal
  const [showRoutineModal, setShowRoutineModal] = useState(false);
  const [routineModalView, setRoutineModalView] = useState<'selected' | 'picker'>('selected');
  const [routinePickerSearch, setRoutinePickerSearch] = useState('');
  const [routinePickerMuscle, setRoutinePickerMuscle] = useState('All');
  const [editingRoutineId, setEditingRoutineId] = useState<string | undefined>(undefined);
  const [routineName, setRoutineName] = useState('');
  const [routineDesc, setRoutineDesc] = useState('');
  const [routineExercises, setRoutineExercises] = useState<RoutineExercise[]>([]);

  // Active workout timers & modals
  const [elapsedSec, setElapsedSec] = useState(0);
  const [restSecondsLeft, setRestSecondsLeft] = useState<number>(0);
  const [savingSession, setSavingSession] = useState(false);
  const [completedBanner, setCompletedBanner] = useState<WorkoutSession | null>(null);
  const [plateWeight, setPlateWeight] = useState<number | null>(null);

  const unitLabel = weightUnit(units);
  const stepDeltaKg = units === 'imperial' ? 2.268 : 2.5; // ~5 lbs or 2.5 kg

  const loadData = async () => {
    setLoading(true);
    try {
      const [rRes, eRes, sRes, pRes] = await Promise.all([
        api.getRoutines(),
        api.getExercises(),
        api.getSessions(),
        api.getPreviousStats(),
      ]);
      setRoutines(rRes.routines);
      setExercises(eRes.exercises);
      setSessions(sRes.sessions);
      setPrevStats(pRes.stats);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    setTelegramClosingConfirmation(Boolean(activeWorkout));
    if (!activeWorkout) {
      setElapsedSec(0);
      setRestSecondsLeft(0);
      return;
    }

    const startMs = new Date(activeWorkout.startedAt).getTime();
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeWorkout?.startedAt]);

  useEffect(() => {
    if (restSecondsLeft <= 0) return;
    const id = setTimeout(() => {
      setRestSecondsLeft((prev) => {
        if (prev === 1) {
          triggerHaptic('success');
          playRestCompleteTone();
        }
        return Math.max(0, prev - 1);
      });
    }, 1000);
    return () => clearTimeout(id);
  }, [restSecondsLeft]);

  const filteredExercises = useMemo(() => {
    return exercises.filter((ex) => {
      if (muscleFilter !== 'All' && ex.muscleGroup !== muscleFilter) return false;
      if (searchQ.trim()) {
        const q = searchQ.toLowerCase();
        return ex.name.toLowerCase().includes(q) || ex.equipment.toLowerCase().includes(q);
      }
      return true;
    });
  }, [exercises, muscleFilter, searchQ]);

  const openRoutineModal = (routine?: Routine) => {
    setRoutinePickerSearch('');
    setRoutinePickerMuscle('All');
    if (routine) {
      setEditingRoutineId(routine.id);
      setRoutineName(routine.name);
      setRoutineDesc(routine.description);
      setRoutineExercises(routine.exercises.map((e) => ({ ...e })));
      setRoutineModalView('selected');
    } else {
      setEditingRoutineId(undefined);
      setRoutineName('');
      setRoutineDesc('');
      setRoutineExercises([]);
      setRoutineModalView('picker');
    }
    setShowRoutineModal(true);
  };

  const moveRoutineExercise = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= routineExercises.length) return;
    triggerHaptic('light');
    setRoutineExercises((prev) => {
      const next = [...prev];
      const item = next[idx]!;
      next[idx] = next[target]!;
      next[target] = item;
      return next;
    });
  };

  const startFromRoutine = (routine?: Routine) => {
    triggerHaptic('medium');
    setCompletedBanner(null);
    const mappedExercises: SessionExercise[] = routine
      ? routine.exercises.map((re) => {
          const prev = prevStats[re.exerciseId];
          const parsedTargetRep = parseInt(re.targetReps, 10);
          const sets = Array.from({ length: re.targetSets }).map((_, idx) => {
            const prevSet = prev?.lastSets[idx] ?? prev?.lastSets[0];
            const initialWeight =
              re.targetWeightKg !== undefined && re.targetWeightKg > 0
                ? re.targetWeightKg
                : prevSet?.weightKg ?? 20;
            const initialReps =
              prevSet?.reps ?? (Number.isFinite(parsedTargetRep) && parsedTargetRep > 0 ? parsedTargetRep : 10);
            return {
              setNumber: idx + 1,
              type: 'working' as SetType,
              weightKg: initialWeight,
              reps: initialReps,
              completed: false,
            };
          });
          return {
            exerciseId: re.exerciseId,
            exerciseName: re.exerciseName,
            muscleGroup: re.muscleGroup,
            restSeconds: re.restSeconds,
            sets,
          };
        })
      : [];

    onChangeActiveWorkout({
      routineId: routine?.id ?? null,
      name: routine?.name ?? 'Freestyle Workout',
      startedAt: new Date().toISOString(),
      notes: '',
      exercises: mappedExercises,
    });
  };

  const addExerciseToActive = (ex: Exercise) => {
    if (!activeWorkout) return;
    triggerHaptic('light');
    const prev = prevStats[ex.id];
    const firstPrev = prev?.lastSets[0];
    const nextEx: SessionExercise = {
      exerciseId: ex.id,
      exerciseName: ex.name,
      muscleGroup: ex.muscleGroup,
      restSeconds: 90,
      sets: [
        {
          setNumber: 1,
          type: 'working',
          weightKg: firstPrev?.weightKg ?? 20,
          reps: firstPrev?.reps ?? 10,
          completed: false,
        },
      ],
    };
    onChangeActiveWorkout({
      ...activeWorkout,
      exercises: [...activeWorkout.exercises, nextEx],
    });
    setShowExercisePicker(false);
  };

  const updateSet = (
    exIdx: number,
    setIdx: number,
    patch: Partial<SessionExercise['sets'][number]>
  ) => {
    if (!activeWorkout) return;
    const exercisesCopy = activeWorkout.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      const nextSets = ex.sets.map((st, j) => (j === setIdx ? { ...st, ...patch } : st));
      return { ...ex, sets: nextSets };
    });
    onChangeActiveWorkout({ ...activeWorkout, exercises: exercisesCopy });
  };

  const toggleSetComplete = (exIdx: number, setIdx: number) => {
    if (!activeWorkout) return;
    const targetEx = activeWorkout.exercises[exIdx];
    const targetSet = targetEx?.sets[setIdx];
    if (!targetEx || !targetSet) return;
    const nextDone = !targetSet.completed;
    triggerHaptic(nextDone ? 'success' : 'light');
    updateSet(exIdx, setIdx, { completed: nextDone });
    if (nextDone && targetEx.restSeconds > 0) {
      setRestSecondsLeft(targetEx.restSeconds);
    }
  };

  const addSetToExercise = (exIdx: number) => {
    if (!activeWorkout) return;
    triggerHaptic('light');
    const exercisesCopy = activeWorkout.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      const lastSet = ex.sets[ex.sets.length - 1];
      return {
        ...ex,
        sets: [
          ...ex.sets,
          {
            setNumber: ex.sets.length + 1,
            type: 'working' as SetType,
            weightKg: lastSet?.weightKg ?? 20,
            reps: lastSet?.reps ?? 10,
            completed: false,
          },
        ],
      };
    });
    onChangeActiveWorkout({ ...activeWorkout, exercises: exercisesCopy });
  };

  const removeSet = (exIdx: number, setIdx: number) => {
    if (!activeWorkout) return;
    const exercisesCopy = activeWorkout.exercises
      .map((ex, i) => {
        if (i !== exIdx) return ex;
        const filtered = ex.sets
          .filter((_, j) => j !== setIdx)
          .map((s, idx) => ({ ...s, setNumber: idx + 1 }));
        return { ...ex, sets: filtered };
      })
      .filter((ex) => ex.sets.length > 0);
    onChangeActiveWorkout({ ...activeWorkout, exercises: exercisesCopy });
  };

  const handleFinishWorkout = async () => {
    if (!activeWorkout) return;
    setSavingSession(true);
    setError(null);
    try {
      const res = await api.completeSession({
        routineId: activeWorkout.routineId,
        name: activeWorkout.name,
        startedAt: activeWorkout.startedAt,
        durationSeconds: elapsedSec,
        notes: activeWorkout.notes,
        exercises: activeWorkout.exercises,
      });
      triggerHaptic('success');
      setCompletedBanner(res.session);
      onChangeActiveWorkout(null);
      await loadData();
      onWorkoutCompleted();
    } catch (err: any) {
      triggerHaptic('error');
      setError(err.message);
    } finally {
      setSavingSession(false);
    }
  };

  const handleCreateCustomExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customExName.trim()) return;
    try {
      const res = await api.createExercise({
        name: customExName.trim(),
        muscleGroup: customExMuscle,
        equipment: customExEquip,
      });
      setExercises((prev) => [...prev, res.exercise]);
      setCustomExName('');
      setShowCustomExModal(false);
      triggerHaptic('success');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routineName.trim() || routineExercises.length === 0) return;
    try {
      await api.saveRoutine({
        ...(editingRoutineId ? { id: editingRoutineId } : {}),
        name: routineName.trim(),
        description: routineDesc.trim(),
        exercises: routineExercises,
      });
      setShowRoutineModal(false);
      setEditingRoutineId(undefined);
      setRoutineName('');
      setRoutineDesc('');
      setRoutineExercises([]);
      triggerHaptic('success');
      await loadData();
    } catch (err: any) {
      if (err.code === 'PRO_REQUIRED') {
        setShowRoutineModal(false);
        onOpenPro();
      } else {
        setError(err.message);
      }
    }
  };

  const updateRoutineExercise = (idx: number, patch: Partial<RoutineExercise>) => {
    setRoutineExercises((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  // ============================================================================
  // ACTIVE WORKOUT MODE
  // ============================================================================
  if (activeWorkout) {
    const completedCount = activeWorkout.exercises.reduce(
      (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
      0
    );

    return (
      <div className="space-y-4">
        <div className="apple-glass-card rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={activeWorkout.name}
                onChange={(e) => onChangeActiveWorkout({ ...activeWorkout, name: e.target.value })}
                className="w-full bg-transparent text-base font-bold text-[#1d1d1f] dark:text-[#f5f5f7] focus:outline-none"
              />
              <div className="flex items-center space-x-3 text-xs text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
                <span className="flex items-center space-x-1 font-semibold text-[#0071e3]">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formatDuration(elapsedSec)}</span>
                </span>
                <span>{completedCount} sets completed</span>
              </div>
            </div>

            <div className="flex items-center space-x-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('warning');
                  onChangeActiveWorkout(null);
                }}
                className="px-3 py-2 rounded-xl apple-inset text-xs font-semibold text-rose-500"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={savingSession}
                onClick={handleFinishWorkout}
                className="px-4 py-2 rounded-xl bg-[#34c759] text-white text-xs font-bold apple-press shadow-xs"
              >
                {savingSession ? 'Saving...' : 'Finish'}
              </button>
            </div>
          </div>

          <input
            type="text"
            value={activeWorkout.notes}
            onChange={(e) => onChangeActiveWorkout({ ...activeWorkout, notes: e.target.value })}
            placeholder="Session notes (e.g. felt strong, elbow tweak)..."
            className="w-full apple-inset rounded-xl px-3 py-2 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] focus:outline-none"
          />

          <div className="apple-inset rounded-2xl px-3 py-2 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Timer className={`w-4 h-4 ${restSecondsLeft > 0 ? 'text-[#0071e3] animate-pulse' : 'text-[#86868b]'}`} />
              <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {restSecondsLeft > 0 ? `Rest: ${formatDuration(restSecondsLeft)}` : 'Rest Timer Ready'}
              </span>
            </div>
            <div className="flex items-center space-x-1.5">
              {restSecondsLeft > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setRestSecondsLeft((s) => Math.max(0, s - 15))}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-[#1c1c1e] text-[11px] font-semibold"
                  >
                    -15s
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestSecondsLeft((s) => s + 15)}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-[#1c1c1e] text-[11px] font-semibold"
                  >
                    +15s
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestSecondsLeft(0)}
                    className="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-semibold"
                  >
                    Skip
                  </button>
                </>
              ) : (
                [60, 90, 120].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setRestSecondsLeft(sec)}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-[#1c1c1e] text-[11px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]"
                  >
                    {sec}s
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400 px-4 py-2.5 text-xs font-medium">
            {error}
          </div>
        )}

        {activeWorkout.exercises.map((ex, exIdx) => {
          const prev = prevStats[ex.exerciseId];
          return (
            <div key={`${ex.exerciseId}-${exIdx}`} className="apple-glass-card rounded-3xl p-4 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">{ex.exerciseName}</h3>
                  <div className="flex items-center space-x-2 text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    <span>{ex.muscleGroup}</span>
                    {prev?.lastSets[0] && (
                      <>
                        <span>·</span>
                        <span className="text-[#0071e3] font-medium">
                          Last: {formatWeight(prev.lastSets[0].weightKg, units)} × {prev.lastSets[0].reps}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const topWeight = ex.sets[0]?.weightKg ?? 60;
                    if (!isPro) {
                      onOpenPro();
                    } else {
                      setPlateWeight(topWeight);
                    }
                  }}
                  className="px-2.5 py-1 rounded-full apple-inset text-[10px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]"
                >
                  Plates {!isPro && '🔒'}
                </button>
              </div>

              <div className="grid grid-cols-12 gap-1.5 text-[10px] font-semibold uppercase text-[#86868b] px-1">
                <div className="col-span-2">Set</div>
                <div className="col-span-4 text-center">{unitLabel}</div>
                <div className="col-span-4 text-center">Reps</div>
                <div className="col-span-2 text-right">Done</div>
              </div>

              {ex.sets.map((set, setIdx) => (
                <div
                  key={set.setNumber}
                  className={`grid grid-cols-12 gap-1.5 items-center rounded-2xl p-1.5 transition-colors ${
                    set.completed
                      ? 'bg-[#34c759]/12 dark:bg-[#34c759]/15'
                      : 'apple-inset'
                  }`}
                >
                  <div className="col-span-2 flex items-center space-x-1">
                    <button
                      type="button"
                      onClick={() => {
                        const order: SetType[] = ['working', 'warmup', 'drop', 'failure'];
                        const next = order[(order.indexOf(set.type) + 1) % order.length] ?? 'working';
                        updateSet(exIdx, setIdx, { type: next });
                      }}
                      className="w-7 h-7 rounded-lg bg-white dark:bg-[#1c1c1e] text-[11px] font-bold text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center"
                    >
                      {set.type === 'warmup' ? 'W' : set.type === 'drop' ? 'D' : set.type === 'failure' ? 'F' : set.setNumber}
                    </button>
                  </div>

                  <div className="col-span-4 flex items-center justify-center space-x-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateSet(exIdx, setIdx, {
                          weightKg: Math.max(0, Math.round((set.weightKg - stepDeltaKg) * 10) / 10),
                        })
                      }
                      className="w-6 h-7 rounded-lg bg-white/80 dark:bg-[#1c1c1e] flex items-center justify-center text-[#6e6e73]"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      step="0.5"
                      value={toDisplayWeight(set.weightKg, units)}
                      onChange={(e) =>
                        updateSet(exIdx, setIdx, {
                          weightKg: fromDisplayWeight(parseFloat(e.target.value) || 0, units),
                        })
                      }
                      className="w-12 text-center bg-transparent text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateSet(exIdx, setIdx, {
                          weightKg: Math.round((set.weightKg + stepDeltaKg) * 10) / 10,
                        })
                      }
                      className="w-6 h-7 rounded-lg bg-white/80 dark:bg-[#1c1c1e] flex items-center justify-center text-[#6e6e73]"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="col-span-4 flex items-center justify-center space-x-1">
                    <button
                      type="button"
                      onClick={() => updateSet(exIdx, setIdx, { reps: Math.max(0, set.reps - 1) })}
                      className="w-6 h-7 rounded-lg bg-white/80 dark:bg-[#1c1c1e] flex items-center justify-center text-[#6e6e73]"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      value={set.reps}
                      onChange={(e) => updateSet(exIdx, setIdx, { reps: parseInt(e.target.value, 10) || 0 })}
                      className="w-10 text-center bg-transparent text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => updateSet(exIdx, setIdx, { reps: set.reps + 1 })}
                      className="w-6 h-7 rounded-lg bg-white/80 dark:bg-[#1c1c1e] flex items-center justify-center text-[#6e6e73]"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="col-span-2 flex items-center justify-end space-x-1">
                    <button
                      type="button"
                      onClick={() => toggleSetComplete(exIdx, setIdx)}
                      className={`w-8 h-7 rounded-xl flex items-center justify-center apple-press ${
                        set.completed
                          ? 'bg-[#34c759] text-white'
                          : 'bg-white dark:bg-[#1c1c1e] text-[#86868b]'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    {ex.sets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeSet(exIdx, setIdx)}
                        className="text-[#86868b] hover:text-rose-500 p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={() => addSetToExercise(exIdx)}
                className="w-full py-2 rounded-xl apple-inset text-xs font-semibold text-[#0071e3] flex items-center justify-center space-x-1 apple-press"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Set</span>
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => setShowExercisePicker(true)}
          className="w-full py-3 rounded-2xl apple-button-primary text-xs font-bold flex items-center justify-center space-x-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Add Exercise</span>
        </button>

        {showExercisePicker && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-w-md apple-glass-card rounded-3xl p-4 max-h-[82vh] flex flex-col space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">Add Exercise</h3>
                <button
                  type="button"
                  onClick={() => setShowExercisePicker(false)}
                  className="w-8 h-8 rounded-full apple-inset flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-[#86868b] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search exercises..."
                  className="w-full apple-inset rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none"
                />
              </div>
              <div className="flex space-x-1.5 overflow-x-auto pb-1">
                {MUSCLE_GROUPS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMuscleFilter(m)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                      muscleFilter === m ? 'apple-button-primary' : 'apple-inset text-[#6e6e73]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div className="flex-1 overflow-y-auto space-y-1.5">
                {filteredExercises.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => addExerciseToActive(ex)}
                    className="w-full text-left apple-inset rounded-2xl p-3 flex items-center justify-between apple-press"
                  >
                    <div>
                      <div className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">{ex.name}</div>
                      <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {ex.muscleGroup} · {ex.equipment}
                      </div>
                    </div>
                    <Plus className="w-4 h-4 text-[#0071e3]" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {plateWeight !== null && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm apple-glass-card rounded-3xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Plate Calculator (20kg Bar)
                </h3>
                <button
                  type="button"
                  onClick={() => setPlateWeight(null)}
                  className="w-7 h-7 rounded-full apple-inset flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="number"
                step="2.5"
                value={plateWeight}
                onChange={(e) => setPlateWeight(parseFloat(e.target.value) || 20)}
                className="w-full apple-inset rounded-xl px-3 py-2 text-sm font-bold text-center"
              />
              <div className="apple-inset rounded-2xl p-3 text-center">
                <div className="text-[11px] text-[#6e6e73] mb-1.5">Load on EACH side (kg plates):</div>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {calculatePlatesPerSide(plateWeight).length > 0 ? (
                    calculatePlatesPerSide(plateWeight).map((p, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-lg bg-[#0071e3]/15 text-[#0071e3] text-xs font-bold"
                      >
                        {p} kg
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[#86868b]">Empty barbell (20 kg)</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // NORMAL TRAIN HUB
  // ============================================================================
  return (
    <div className="space-y-4">
      {completedBanner && (
        <div className="apple-glass-card rounded-3xl p-4 border-[#34c759]/30 bg-[#34c759]/10 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-[#34c759] text-white flex items-center justify-center">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Workout Saved! {completedBanner.prsAchieved > 0 ? `🔥 ${completedBanner.prsAchieved} New PR!` : ''}
              </div>
              <div className="text-xs text-[#6e6e73] dark:text-[#a1a1a6]">
                {toDisplayWeight(completedBanner.totalVolumeKg, units).toLocaleString()} {unitLabel} volume ·{' '}
                {formatDuration(completedBanner.durationSeconds)}
              </div>
            </div>
          </div>
          <button type="button" onClick={() => setCompletedBanner(null)} className="text-[#86868b]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="apple-segmented flex items-center">
        {(['routines', 'exercises', 'history'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setSubTab(tab);
            }}
            className={`flex-1 py-1.5 rounded-full text-xs font-semibold capitalize transition-all ${
              subTab === tab
                ? 'bg-white dark:bg-[#323236] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-xs'
                : 'text-[#6e6e73] dark:text-[#a1a1a6]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400 px-4 py-2.5 text-xs font-medium">
          {error}
        </div>
      )}

      {subTab === 'routines' && (
        <div className="space-y-3">
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => startFromRoutine()}
              className="flex-1 apple-button-primary py-3 px-4 rounded-2xl text-xs font-bold flex items-center justify-center space-x-1.5 shadow-xs"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Quick Empty Workout</span>
            </button>
            <button
              type="button"
              onClick={() => openRoutineModal()}
              className="px-4 py-3 rounded-2xl apple-glass-card text-xs font-bold text-[#0071e3] flex items-center space-x-1 apple-press"
            >
              <Plus className="w-4 h-4" />
              <span>New Split</span>
            </button>
          </div>

          {loading ? (
            <div className="apple-glass-card rounded-3xl p-6 text-center text-xs text-[#6e6e73]">
              Loading your routines...
            </div>
          ) : (
            routines.map((routine) => (
              <div key={routine.id} className="apple-glass-card rounded-3xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">{routine.name}</h3>
                    {routine.description && (
                      <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">{routine.description}</p>
                    )}
                  </div>
                  <div className="flex items-center space-x-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openRoutineModal(routine)}
                      aria-label="Edit routine"
                      className="text-[#86868b] hover:text-[#0071e3] p-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteRoutine(routine.id);
                        await loadData();
                      }}
                      aria-label="Delete routine"
                      className="text-[#86868b] hover:text-rose-500 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {routine.exercises.map((ex, i) => (
                    <span
                      key={`${ex.exerciseId}-${i}`}
                      className="px-2.5 py-1 rounded-full apple-inset text-[11px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]"
                    >
                      {ex.exerciseName} ({ex.targetSets}×{ex.targetReps}
                      {ex.targetWeightKg ? ` @ ${formatWeight(ex.targetWeightKg, units)}` : ''})
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => startFromRoutine(routine)}
                  className="w-full py-2.5 rounded-2xl apple-button-primary text-xs font-bold flex items-center justify-center space-x-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start Routine</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'exercises' && (
        <div className="space-y-3">
          <div className="flex items-center space-x-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#86868b] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search movements..."
                className="w-full apple-glass-card rounded-2xl pl-9 pr-3 py-2.5 text-xs focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCustomExModal(true)}
              className="px-3.5 py-2.5 rounded-2xl apple-button-primary text-xs font-bold flex items-center space-x-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Custom</span>
            </button>
          </div>

          <div className="flex space-x-1.5 overflow-x-auto pb-1">
            {MUSCLE_GROUPS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMuscleFilter(m)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                  muscleFilter === m ? 'apple-button-primary' : 'apple-glass-card text-[#6e6e73]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {filteredExercises.map((ex) => {
              const stat = prevStats[ex.id];
              return (
                <div key={ex.id} className="apple-glass-card rounded-2xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">{ex.name}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full apple-inset text-[#0071e3]">
                      {ex.muscleGroup} · {ex.equipment}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">{ex.instructions}</p>
                  {stat && (
                    <div className="text-[10px] font-semibold text-[#34c759] pt-0.5">
                      Est. Best 1RM: {formatWeight(stat.best1RM, units)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="space-y-3">
          {sessions.length === 0 ? (
            <div className="apple-glass-card rounded-3xl p-8 text-center space-y-2">
              <History className="w-8 h-8 text-[#86868b] mx-auto" />
              <div className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">No workouts logged yet</div>
              <p className="text-xs text-[#6e6e73] dark:text-[#a1a1a6]">
                Start a routine to track progressive overload and PRs.
              </p>
            </div>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="apple-glass-card rounded-3xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">{s.name}</h4>
                    <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {s.startedAt.slice(0, 10)} · {formatDuration(s.durationSeconds)} ·{' '}
                      {toDisplayWeight(s.totalVolumeKg, units).toLocaleString()} {unitLabel}
                    </p>
                  </div>
                  <div className="flex items-center space-x-1.5 shrink-0">
                    {s.prsAchieved > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-500 text-[10px] font-bold flex items-center space-x-1">
                        <Sparkles className="w-3 h-3" />
                        <span>{s.prsAchieved} PR</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteSession(s.id);
                        await loadData();
                      }}
                      aria-label="Delete session"
                      className="text-[#86868b] hover:text-rose-500 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {s.notes && (
                  <p className="text-[11px] italic text-[#6e6e73] dark:text-[#a1a1a6]">{s.notes}</p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {s.exercises.map((ex, i) => (
                    <span key={i} className="px-2 py-0.5 rounded-lg apple-inset text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {ex.exerciseName} ({ex.sets.filter((st) => st.completed).length} sets)
                    </span>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {showCustomExModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleCreateCustomExercise} className="w-full max-w-sm apple-glass-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">New Custom Exercise</h3>
              <button type="button" onClick={() => setShowCustomExModal(false)}>
                <X className="w-4 h-4 text-[#86868b]" />
              </button>
            </div>
            <input
              type="text"
              required
              value={customExName}
              onChange={(e) => setCustomExName(e.target.value)}
              placeholder="Exercise name (e.g. Smith Incline Press)"
              className="w-full apple-inset rounded-xl px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={customExMuscle}
                onChange={(e) => setCustomExMuscle(e.target.value as Exercise['muscleGroup'])}
                className="apple-inset rounded-xl px-3 py-2 text-xs"
              >
                {MUSCLE_GROUPS.filter((m) => m !== 'All').map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <select
                value={customExEquip}
                onChange={(e) => setCustomExEquip(e.target.value as Exercise['equipment'])}
                className="apple-inset rounded-xl px-3 py-2 text-xs"
              >
                {(['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Cardio'] as const).map((eq) => (
                  <option key={eq} value={eq}>{eq}</option>
                ))}
              </select>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl apple-button-primary text-xs font-bold">
              Save Exercise
            </button>
          </form>
        </div>
      )}

      {showRoutineModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5">
          <form
            onSubmit={handleSaveRoutine}
            className="w-full max-w-md apple-glass-card rounded-3xl p-4 sm:p-5 h-[88vh] flex flex-col space-y-3"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2">
                <Dumbbell className="w-4 h-4 text-[#0071e3]" />
                <h3 className="text-sm font-bold">
                  {editingRoutineId ? 'Edit Routine Split' : 'Create Routine Split'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRoutineModal(false)}
                className="w-7 h-7 rounded-full apple-inset flex items-center justify-center"
              >
                <X className="w-4 h-4 text-[#86868b]" />
              </button>
            </div>

            {/* Mode Switcher: Selected Exercises (Main Focus) vs Add More Movements */}
            <div className="apple-segmented flex items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setRoutineModalView('selected');
                }}
                className={`flex-1 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  routineModalView === 'selected'
                    ? 'bg-white dark:bg-[#323236] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-xs'
                    : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                }`}
              >
                Selected ({routineExercises.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setRoutineModalView('picker');
                }}
                className={`flex-1 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  routineModalView === 'picker'
                    ? 'bg-white dark:bg-[#323236] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-xs'
                    : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                }`}
              >
                + Add Movements
              </button>
            </div>

            {routineModalView === 'selected' ? (
              <>
                <div className="space-y-2 shrink-0">
                  <input
                    type="text"
                    required
                    value={routineName}
                    onChange={(e) => setRoutineName(e.target.value)}
                    placeholder="Routine Name (e.g. Leg Day)"
                    className="w-full apple-inset rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={routineDesc}
                    onChange={(e) => setRoutineDesc(e.target.value)}
                    placeholder="Short description (optional)"
                    className="w-full apple-inset rounded-xl px-3 py-2 text-xs"
                  />
                </div>

                {/* Full-Height Scrollable Selected Exercises Editor */}
                <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
                  {routineExercises.length === 0 ? (
                    <div className="apple-inset rounded-2xl p-6 text-center space-y-3">
                      <p className="text-xs text-[#6e6e73]">
                        No movements added yet. Add movements to configure sets, reps & target {unitLabel}.
                      </p>
                      <button
                        type="button"
                        onClick={() => setRoutineModalView('picker')}
                        className="px-4 py-2 rounded-xl apple-button-primary text-xs font-bold inline-flex items-center space-x-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Choose Movements</span>
                      </button>
                    </div>
                  ) : (
                    routineExercises.map((re, idx) => {
                      const displayWeight =
                        re.targetWeightKg !== undefined && re.targetWeightKg > 0
                          ? toDisplayWeight(re.targetWeightKg, units)
                          : '';
                      return (
                        <div key={`${re.exerciseId}-${idx}`} className="apple-inset rounded-2xl p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                                {idx + 1}. {re.exerciseName}
                              </div>
                              <div className="text-[10px] text-[#6e6e73]">{re.muscleGroup}</div>
                            </div>
                            <div className="flex items-center space-x-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveRoutineExercise(idx, -1)}
                                className="w-6 h-6 rounded-lg bg-white dark:bg-[#1c1c1e] flex items-center justify-center text-[#6e6e73] disabled:opacity-30"
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === routineExercises.length - 1}
                                onClick={() => moveRoutineExercise(idx, 1)}
                                className="w-6 h-6 rounded-lg bg-white dark:bg-[#1c1c1e] flex items-center justify-center text-[#6e6e73] disabled:opacity-30"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setRoutineExercises((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="w-6 h-6 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* 2x2 Spacious Grid: Sets, Reps, Weight (kg/lbs), Rest (s) */}
                          <div className="grid grid-cols-2 gap-2">
                            <div className="bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                              <span className="text-[10px] font-semibold text-[#6e6e73]">Sets</span>
                              <div className="flex items-center space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRoutineExercise(idx, { targetSets: Math.max(1, re.targetSets - 1) })
                                  }
                                  className="w-5 h-5 rounded-md apple-inset flex items-center justify-center"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  max="20"
                                  value={re.targetSets}
                                  onChange={(e) =>
                                    updateRoutineExercise(idx, {
                                      targetSets: Math.max(1, parseInt(e.target.value, 10) || 1),
                                    })
                                  }
                                  className="w-7 bg-transparent text-xs font-bold text-center focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRoutineExercise(idx, { targetSets: Math.min(20, re.targetSets + 1) })
                                  }
                                  className="w-5 h-5 rounded-md apple-inset flex items-center justify-center"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            <div className="bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                              <span className="text-[10px] font-semibold text-[#6e6e73]">Reps</span>
                              <input
                                type="text"
                                value={re.targetReps}
                                onChange={(e) => updateRoutineExercise(idx, { targetReps: e.target.value })}
                                placeholder="8-12"
                                className="w-16 bg-transparent text-xs font-bold text-right focus:outline-none"
                              />
                            </div>

                            <div className="bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                              <span className="text-[10px] font-semibold text-[#6e6e73]">
                                Target {unitLabel}
                              </span>
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                value={displayWeight}
                                placeholder="Auto"
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (!raw) {
                                    updateRoutineExercise(idx, { targetWeightKg: undefined });
                                  } else {
                                    updateRoutineExercise(idx, {
                                      targetWeightKg: fromDisplayWeight(parseFloat(raw) || 0, units),
                                    });
                                  }
                                }}
                                className="w-16 bg-transparent text-xs font-bold text-right focus:outline-none"
                              />
                            </div>

                            <div className="bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                              <span className="text-[10px] font-semibold text-[#6e6e73]">Rest (s)</span>
                              <div className="flex items-center space-x-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRoutineExercise(idx, {
                                      restSeconds: Math.max(15, re.restSeconds - 15),
                                    })
                                  }
                                  className="w-5 h-5 rounded-md apple-inset flex items-center justify-center"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <input
                                  type="number"
                                  step="15"
                                  min="15"
                                  max="600"
                                  value={re.restSeconds}
                                  onChange={(e) =>
                                    updateRoutineExercise(idx, {
                                      restSeconds: Math.max(15, parseInt(e.target.value, 10) || 60),
                                    })
                                  }
                                  className="w-9 bg-transparent text-xs font-bold text-center focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRoutineExercise(idx, {
                                      restSeconds: Math.min(600, re.restSeconds + 15),
                                    })
                                  }
                                  className="w-5 h-5 rounded-md apple-inset flex items-center justify-center"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!routineName.trim() || routineExercises.length === 0}
                  className="w-full py-3 rounded-2xl apple-button-primary text-xs font-bold disabled:opacity-50 shrink-0"
                >
                  {editingRoutineId ? 'Save Changes' : 'Save Routine'}
                </button>
              </>
            ) : (
              <>
                <div className="relative shrink-0">
                  <Search className="w-4 h-4 text-[#86868b] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={routinePickerSearch}
                    onChange={(e) => setRoutinePickerSearch(e.target.value)}
                    placeholder="Search movements to add..."
                    className="w-full apple-inset rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none"
                  />
                </div>
                <div className="flex space-x-1.5 overflow-x-auto pb-1 shrink-0">
                  {MUSCLE_GROUPS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setRoutinePickerMuscle(m)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                        routinePickerMuscle === m ? 'apple-button-primary' : 'apple-inset text-[#6e6e73]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <div className="flex-1 overflow-y-auto space-y-1.5">
                  {exercises
                    .filter((ex) => {
                      if (routinePickerMuscle !== 'All' && ex.muscleGroup !== routinePickerMuscle) return false;
                      if (routinePickerSearch.trim()) {
                        const q = routinePickerSearch.toLowerCase();
                        return ex.name.toLowerCase().includes(q) || ex.equipment.toLowerCase().includes(q);
                      }
                      return true;
                    })
                    .map((ex) => {
                      const selected = routineExercises.some((re) => re.exerciseId === ex.id);
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            if (selected) {
                              setRoutineExercises((prev) => prev.filter((re) => re.exerciseId !== ex.id));
                            } else {
                              const prev = prevStats[ex.id]?.lastSets[0];
                              setRoutineExercises((prevList) => [
                                ...prevList,
                                {
                                  exerciseId: ex.id,
                                  exerciseName: ex.name,
                                  muscleGroup: ex.muscleGroup,
                                  targetSets: 3,
                                  targetReps: '8-12',
                                  ...(prev?.weightKg ? { targetWeightKg: prev.weightKg } : {}),
                                  restSeconds: 90,
                                },
                              ]);
                            }
                          }}
                          className={`w-full text-left rounded-xl px-3 py-2.5 text-xs flex items-center justify-between ${
                            selected ? 'bg-[#0071e3]/15 text-[#0071e3] font-semibold' : 'apple-inset'
                          }`}
                        >
                          <div>
                            <div>{ex.name}</div>
                            <div className="text-[10px] opacity-75">
                              {ex.muscleGroup} · {ex.equipment}
                            </div>
                          </div>
                          {selected ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                        </button>
                      );
                    })}
                </div>
                <button
                  type="button"
                  onClick={() => setRoutineModalView('selected')}
                  className="w-full py-2.5 rounded-2xl apple-button-primary text-xs font-bold flex items-center justify-center space-x-1.5 shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Done — Edit Selected ({routineExercises.length})</span>
                </button>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
