import { useState } from 'react';
import {
  Droplets,
  Dumbbell,
  Flame,
  Minus,
  Plus,
  RotateCcw,
  Scale,
  Share2,
  Sparkles,
  Tag,
  Utensils,
  Zap,
} from 'lucide-react';
import { api, type AnalyticsResponse, type DailyNutritionResponse, type UserProfile } from '../lib/api';
import { triggerHaptic } from '../lib/telegram';
import { formatWeight, fromDisplayWeight, toDisplayWeight, weightUnit } from '../lib/units';

interface TodayViewProps {
  profile: UserProfile;
  nutrition: DailyNutritionResponse | null;
  analytics: AnalyticsResponse | null;
  onStartWorkout: () => void;
  onGoFuel: () => void;
  onAddWater: (ml: number) => Promise<void>;
  onLogWeight: (kg: number) => Promise<void>;
  onOpenPro: () => void;
  onOpenShare: () => void;
  onPromoApplied?: () => Promise<void>;
}

export const TodayView: React.FC<TodayViewProps> = ({
  profile,
  nutrition,
  analytics,
  onStartWorkout,
  onGoFuel,
  onAddWater,
  onLogWeight,
  onOpenPro,
  onOpenShare,
  onPromoApplied,
}) => {
  const [weightInput, setWeightInput] = useState(
    String(toDisplayWeight(profile.currentWeightKg, profile.units))
  );
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightSaved, setWeightSaved] = useState(false);
  const [waterUndoStack, setWaterUndoStack] = useState<number[]>([]);
  const [refCode, setRefCode] = useState('');
  const [refBusy, setRefBusy] = useState(false);
  const [refMsg, setRefMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const targetCal = nutrition?.targets.calories ?? profile.calorieTarget;
  const consumedCal = nutrition?.consumed.calories ?? 0;
  const remainingCal = targetCal - consumedCal;
  const calPct = Math.min(100, Math.round((consumedCal / Math.max(1, targetCal)) * 100));

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (calPct / 100) * ringCircumference;

  const waterMl = nutrition?.consumed.waterMl ?? 0;
  const waterTarget = nutrition?.targets.waterMl ?? profile.waterTargetMl;
  const waterPct = Math.min(100, Math.round((waterMl / Math.max(1, waterTarget)) * 100));

  const macros = [
    {
      label: 'Protein',
      val: nutrition?.consumed.proteinG ?? 0,
      target: nutrition?.targets.proteinG ?? profile.proteinTargetG,
      color: 'bg-[#0071e3]',
    },
    {
      label: 'Carbs',
      val: nutrition?.consumed.carbsG ?? 0,
      target: nutrition?.targets.carbsG ?? profile.carbsTargetG,
      color: 'bg-[#34c759]',
    },
    {
      label: 'Fat',
      val: nutrition?.consumed.fatG ?? 0,
      target: nutrition?.targets.fatG ?? profile.fatTargetG,
      color: 'bg-amber-500',
    },
  ];

  const handleWeightSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawVal = parseFloat(weightInput);
    const kgVal = fromDisplayWeight(rawVal, profile.units);
    if (!Number.isFinite(kgVal) || kgVal < 25 || kgVal > 350) return;
    setSavingWeight(true);
    try {
      await onLogWeight(kgVal);
      triggerHaptic('success');
      setWeightSaved(true);
      setTimeout(() => setWeightSaved(false), 1800);
    } finally {
      setSavingWeight(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Streak & Weekly Snapshot Pill Row */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="apple-glass-card rounded-2xl p-3 text-center">
          <div className="text-lg font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
            {analytics?.streakDays ?? 0}d
          </div>
          <div className="text-[10px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">Streak</div>
        </div>
        <div className="apple-glass-card rounded-2xl p-3 text-center">
          <div className="text-lg font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
            {analytics?.weeklyWorkouts ?? 0}
          </div>
          <div className="text-[10px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">Workouts (7d)</div>
        </div>
        <div className="apple-glass-card rounded-2xl p-3 text-center">
          <div className="text-lg font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
            {formatWeight(profile.currentWeightKg, profile.units)}
          </div>
          <div className="text-[10px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">Current Weight</div>
        </div>
      </div>

      {/* Share Daily Snapshot Banner */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          onOpenShare();
        }}
        className="w-full apple-glass-card rounded-2xl px-4 py-3 flex items-center justify-between apple-press border border-[#0071e3]/15"
      >
        <div className="flex items-center space-x-3 text-left">
          <div className="w-9 h-9 rounded-xl bg-[#0071e3]/12 text-[#0071e3] dark:text-[#2997ff] flex items-center justify-center shrink-0">
            <Share2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Share Daily Snapshot
            </div>
            <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
              Post your {analytics?.streakDays ?? 0}d streak &amp; daily goals card
            </div>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#0071e3] text-white text-[11px] font-bold shrink-0">
          Share
        </span>
      </button>

      {/* Daily Calorie & Macro Ring Card */}
      <div className="apple-glass-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6e6e73] dark:text-[#a1a1a6]">
              Today's Energy
            </span>
            <h2 className="text-xl font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
              {remainingCal >= 0 ? `${remainingCal} kcal left` : `${Math.abs(remainingCal)} kcal over`}
            </h2>
            <p className="text-xs text-[#6e6e73] dark:text-[#a1a1a6]">
              {consumedCal} eaten · {targetCal} target
            </p>
          </div>

          <div className="relative w-28 h-28 flex items-center justify-center shrink-0">
            <svg className="w-28 h-28 -rotate-90" viewBox="0 0 112 112">
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                stroke="currentColor"
                strokeWidth="10"
                fill="none"
                className="text-black/[0.06] dark:text-white/10"
              />
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                stroke={remainingCal < 0 ? '#ff3b30' : '#0071e3'}
                strokeWidth="10"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <Flame className="w-4 h-4 text-[#0071e3] mb-0.5" />
              <span className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">{calPct}%</span>
            </div>
          </div>
        </div>

        {/* Macro Progress Bars */}
        <div className="grid grid-cols-3 gap-3 pt-1">
          {macros.map((m) => {
            const pct = Math.min(100, Math.round((m.val / Math.max(1, m.target)) * 100));
            return (
              <div key={m.label} className="apple-inset rounded-2xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{m.label}</span>
                  <span className="text-[#6e6e73] dark:text-[#a1a1a6]">{Math.round(m.val)}g</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div className={`h-full rounded-full ${m.color} transition-all duration-500`} style={{ width: `${pct}%` }} />
                </div>
                <div className="text-[10px] text-[#86868b]">of {m.target}g</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Primary Quick Actions */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('medium');
            onStartWorkout();
          }}
          className="apple-button-primary rounded-2xl p-4 text-left space-y-2 shadow-sm"
        >
          <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
            <Dumbbell className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight">Start Workout</div>
            <div className="text-[11px] text-white/80">Log sets, reps & PRs</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('medium');
            onGoFuel();
          }}
          className="apple-glass-card rounded-2xl p-4 text-left space-y-2 apple-press"
        >
          <div className="w-9 h-9 rounded-xl bg-[#34c759]/15 text-[#34c759] flex items-center justify-center">
            <Utensils className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
              Log Meal
            </div>
            <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">Track food & macros</div>
          </div>
        </button>
      </div>

      {/* Hydration & Quick Morning Weight */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="apple-glass-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Droplets className="w-4 h-4 text-sky-500" />
              <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">Hydration</span>
            </div>
            <div className="flex items-center space-x-2">
              {waterUndoStack.length > 0 && waterMl > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const lastDelta = waterUndoStack[waterUndoStack.length - 1];
                    setWaterUndoStack((prev) => prev.slice(0, -1));
                    triggerHaptic('light');
                    onAddWater(-lastDelta);
                  }}
                  title="Undo last water input"
                  className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 text-[10px] font-bold flex items-center space-x-1 apple-press"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Undo</span>
                </button>
              )}
              <span className="text-xs font-semibold text-sky-500">
                {waterMl} / {waterTarget} ml
              </span>
            </div>
          </div>
          <div className="h-2 w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
            <div className="h-full bg-sky-500 rounded-full transition-all duration-300" style={{ width: `${waterPct}%` }} />
          </div>
          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              disabled={waterMl <= 0}
              onClick={() => {
                triggerHaptic('light');
                onAddWater(-250);
              }}
              title="Reverse 250ml"
              className="py-1.5 px-2.5 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-semibold apple-press flex items-center justify-center space-x-0.5 disabled:opacity-40"
            >
              <Minus className="w-3 h-3" />
              <span>250</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setWaterUndoStack((prev) => [...prev, 250]);
                onAddWater(250);
              }}
              className="flex-1 py-1.5 rounded-xl apple-inset text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] apple-press flex items-center justify-center space-x-1"
            >
              <Plus className="w-3 h-3" />
              <span>250ml</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setWaterUndoStack((prev) => [...prev, 500]);
                onAddWater(500);
              }}
              className="flex-1 py-1.5 rounded-xl apple-inset text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] apple-press flex items-center justify-center space-x-1"
            >
              <Plus className="w-3 h-3" />
              <span>500ml</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleWeightSubmit} className="apple-glass-card rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Scale className="w-4 h-4 text-purple-500" />
              <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">Morning Weigh-In</span>
            </div>
            {weightSaved && <span className="text-[11px] font-semibold text-[#34c759]">Saved!</span>}
          </div>
          <div className="flex items-center space-x-2">
            <input
              type="number"
              step="0.1"
              min="25"
              max="770"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              className="flex-1 apple-inset rounded-xl px-3 py-2 text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] focus:outline-none focus:ring-2 focus:ring-[#0071e3]"
            />
            <button
              type="submit"
              disabled={savingWeight}
              className="px-4 py-2 rounded-xl apple-button-primary text-xs font-semibold"
            >
              {savingWeight ? '...' : `Log ${weightUnit(profile.units)}`}
            </button>
          </div>
        </form>
      </div>

      {/* Pro Adaptive Coach Banner */}
      {analytics && (
        <div
          onClick={!analytics.isPro ? onOpenPro : undefined}
          className={`apple-glass-card rounded-2xl p-4 flex items-start space-x-3 ${
            !analytics.isPro ? 'cursor-pointer apple-press border-amber-500/25' : ''
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
            {analytics.isPro ? <Sparkles className="w-4 h-4" /> : <Zap className="w-4 h-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {analytics.coachRecommendation.headline}
              </span>
              {!analytics.isPro && (
                <span className="text-[10px] font-bold uppercase text-amber-500">PRO</span>
              )}
            </div>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5 leading-relaxed">
              {analytics.coachRecommendation.detail}
            </p>
          </div>
        </div>
      )}

      {/* New User Referral / Promo Code Attribution Card */}
      {!profile.referredByPromoCode && (!profile.redeemedPromos || profile.redeemedPromos.length === 0) && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!refCode.trim()) return;
            setRefBusy(true);
            setRefMsg(null);
            try {
              const res = await api.redeemPromo(refCode.trim());
              triggerHaptic('success');
              setRefMsg({ type: 'ok', text: res.message || 'Promo code applied!' });
              setRefCode('');
              if (onPromoApplied) await onPromoApplied();
            } catch (err: any) {
              triggerHaptic('error');
              setRefMsg({ type: 'err', text: err.message });
            } finally {
              setRefBusy(false);
            }
          }}
          className="apple-glass-card rounded-2xl p-3.5 space-y-2"
        >
          <div className="flex items-center space-x-2">
            <Tag className="w-3.5 h-3.5 text-[#0071e3]" />
            <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Have a promoter or referral code?
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <input
              type="text"
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="Enter promo code"
              className="flex-1 apple-inset rounded-xl px-3 py-1.5 text-xs uppercase text-[#1d1d1f] dark:text-[#f5f5f7]"
            />
            <button
              type="submit"
              disabled={refBusy || !refCode.trim()}
              className="px-3.5 py-1.5 rounded-xl apple-button-primary text-xs font-semibold disabled:opacity-50"
            >
              {refBusy ? '...' : 'Apply'}
            </button>
          </div>
          {refMsg && (
            <p
              className={`text-[11px] font-medium ${
                refMsg.type === 'ok' ? 'text-[#34c759]' : 'text-rose-500'
              }`}
            >
              {refMsg.text}
            </p>
          )}
        </form>
      )}
    </div>
  );
};
