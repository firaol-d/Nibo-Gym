import { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Calculator,
  Crown,
  RefreshCw,
  Scale,
  Share2,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  api,
  type ActivityLevel,
  type AnalyticsResponse,
  type FitnessGoal,
  type Sex,
  type UnitSystem,
  type UserProfile,
} from '../lib/api';
import { triggerHaptic } from '../lib/telegram';
import { formatWeight, fromDisplayWeight, toDisplayWeight, weightUnit } from '../lib/units';

interface ProgressViewProps {
  profile: UserProfile;
  isPro: boolean;
  onProfileUpdated: (profile: UserProfile, isPro: boolean) => void;
  onOpenPro: () => void;
  onOpenShare: () => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  profile,
  isPro,
  onProfileUpdated,
  onOpenPro,
  onOpenShare,
}) => {
  const [subTab, setSubTab] = useState<'analytics' | 'body' | 'profile'>('analytics');
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [days, setDays] = useState<number>(30);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [weightInput, setWeightInput] = useState(
    String(toDisplayWeight(profile.currentWeightKg, profile.units))
  );
  const [bodyFatInput, setBodyFatInput] = useState('');
  const [waistInput, setWaistInput] = useState('');

  const [age, setAge] = useState(String(profile.age));
  const [sex, setSex] = useState<Sex>(profile.sex);
  const [heightCm, setHeightCm] = useState(String(profile.heightCm));
  const [currentWeightKg, setCurrentWeightKg] = useState(
    String(toDisplayWeight(profile.currentWeightKg, profile.units))
  );
  const [targetWeightKg, setTargetWeightKg] = useState(
    String(toDisplayWeight(profile.targetWeightKg, profile.units))
  );
  const [units, setUnits] = useState<UnitSystem>(profile.units);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(profile.activityLevel);
  const [goal, setGoal] = useState<FitnessGoal>(profile.goal);
  const [calorieTarget, setCalorieTarget] = useState(String(profile.calorieTarget));
  const [proteinTargetG, setProteinTargetG] = useState(String(profile.proteinTargetG));
  const [carbsTargetG, setCarbsTargetG] = useState(String(profile.carbsTargetG));
  const [fatTargetG, setFatTargetG] = useState(String(profile.fatTargetG));
  const [remindersEnabled, setRemindersEnabled] = useState(profile.remindersEnabled);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const loadAnalytics = async (rangeDays = days) => {
    setLoading(true);
    try {
      const res = await api.getAnalytics(rangeDays);
      setAnalytics(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics(days);
  }, [days]);

  const handleUnitSwitch = (nextUnit: UnitSystem) => {
    if (nextUnit === units) return;
    triggerHaptic('light');
    const curKg = fromDisplayWeight(parseFloat(currentWeightKg) || profile.currentWeightKg, units);
    const tgtKg = fromDisplayWeight(parseFloat(targetWeightKg) || profile.targetWeightKg, units);
    const bodyKg = fromDisplayWeight(parseFloat(weightInput) || profile.currentWeightKg, units);
    setUnits(nextUnit);
    setCurrentWeightKg(String(toDisplayWeight(curKg, nextUnit)));
    setTargetWeightKg(String(toDisplayWeight(tgtKg, nextUnit)));
    setWeightInput(String(toDisplayWeight(bodyKg, nextUnit)));
  };

  const handleLogBodyMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = parseFloat(weightInput);
    const kg = fromDisplayWeight(raw, profile.units);
    if (!Number.isFinite(kg) || kg < 25 || kg > 350) return;
    await api.logWeight({
      weightKg: kg,
      bodyFatPct: bodyFatInput ? parseFloat(bodyFatInput) : null,
      waistCm: waistInput ? parseFloat(waistInput) : null,
    });
    triggerHaptic('success');
    setBodyFatInput('');
    setWaistInput('');
    await loadAnalytics(days);
    const me = await api.getMe();
    onProfileUpdated(me.profile, me.isPro);
  };

  const handleSaveProfile = async (recalculateTargets: boolean) => {
    setSavingProfile(true);
    try {
      const curKg = fromDisplayWeight(parseFloat(currentWeightKg) || profile.currentWeightKg, units);
      const tgtKg = fromDisplayWeight(parseFloat(targetWeightKg) || profile.targetWeightKg, units);
      const res = await api.updateProfile({
        age: parseInt(age, 10) || profile.age,
        sex,
        heightCm: parseFloat(heightCm) || profile.heightCm,
        currentWeightKg: curKg,
        targetWeightKg: tgtKg,
        units,
        activityLevel,
        goal,
        remindersEnabled,
        recalculateTargets,
        ...(!recalculateTargets
          ? {
              calorieTarget: parseInt(calorieTarget, 10) || profile.calorieTarget,
              proteinTargetG: parseInt(proteinTargetG, 10) || profile.proteinTargetG,
              carbsTargetG: parseInt(carbsTargetG, 10) || profile.carbsTargetG,
              fatTargetG: parseInt(fatTargetG, 10) || profile.fatTargetG,
            }
          : {}),
      });
      setCalorieTarget(String(res.profile.calorieTarget));
      setProteinTargetG(String(res.profile.proteinTargetG));
      setCarbsTargetG(String(res.profile.carbsTargetG));
      setFatTargetG(String(res.profile.fatTargetG));
      onProfileUpdated(res.profile, res.isPro);
      triggerHaptic('success');
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSyncNotion = async () => {
    setSyncing(true);
    triggerHaptic('light');
    try {
      const res = await api.syncNotion();
      onProfileUpdated(res.profile, res.isPro);
      await loadAnalytics(days);
      triggerHaptic('success');
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSyncing(false);
    }
  };

  const weightSeries = analytics?.weightSeries || [];
  const renderWeightChart = () => {
    if (weightSeries.length < 2) {
      return (
        <div className="h-36 flex items-center justify-center text-xs text-[#6e6e73]">
          Log at least 2 weigh-ins to view your 7-day trend curve.
        </div>
      );
    }
    const vals = weightSeries.flatMap((p) => [
      toDisplayWeight(p.weightKg, profile.units),
      toDisplayWeight(p.rolling7DayKg, profile.units),
    ]);
    const min = Math.min(...vals) - 0.5;
    const max = Math.max(...vals) + 0.5;
    const span = Math.max(1, max - min);
    const width = 320;
    const height = 120;

    const toX = (i: number) => (i / Math.max(1, weightSeries.length - 1)) * (width - 20) + 10;
    const toY = (v: number) => height - 14 - ((v - min) / span) * (height - 28);

    const rawPoints = weightSeries
      .map((p, i) => `${toX(i)},${toY(toDisplayWeight(p.weightKg, profile.units))}`)
      .join(' ');
    const avgPoints = weightSeries
      .map((p, i) => `${toX(i)},${toY(toDisplayWeight(p.rolling7DayKg, profile.units))}`)
      .join(' ');

    return (
      <div className="space-y-1.5">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
          <polyline
            fill="none"
            stroke="rgba(142,142,147,0.4)"
            strokeWidth="1.5"
            strokeDasharray="3 3"
            points={rawPoints}
          />
          <polyline
            fill="none"
            stroke="#0071e3"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={avgPoints}
          />
          {weightSeries.map((p, i) => (
            <circle
              key={p.date + i}
              cx={toX(i)}
              cy={toY(toDisplayWeight(p.weightKg, profile.units))}
              r="2.5"
              fill="#0071e3"
            />
          ))}
        </svg>
        <div className="flex items-center justify-between text-[10px] text-[#6e6e73] px-1">
          <span>{weightSeries[0]?.date}</span>
          <span className="text-[#0071e3] font-semibold">
            Blue = 7-day avg ({weightUnit(profile.units)})
          </span>
          <span>{weightSeries[weightSeries.length - 1]?.date}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="apple-segmented flex items-center">
        {([
          { id: 'analytics', label: 'Analytics' },
          { id: 'body', label: 'Body' },
          { id: 'profile', label: 'Goals' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setSubTab(t.id);
            }}
            className={`flex-1 py-1.5 rounded-full text-xs font-semibold transition-all ${
              subTab === t.id
                ? 'bg-white dark:bg-[#323236] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-xs'
                : 'text-[#6e6e73] dark:text-[#a1a1a6]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'analytics' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Performance & Trends
            </span>
            <div className="flex items-center space-x-1">
              {[14, 30, 90].map((d) => {
                const locked = d > 14 && !isPro;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      if (locked) onOpenPro();
                      else setDays(d);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      days === d ? 'apple-button-primary' : 'apple-glass-card text-[#6e6e73]'
                    }`}
                  >
                    {d}d {locked && '🔒'}
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="apple-glass-card rounded-3xl p-6 text-center text-xs text-[#6e6e73]">
              Calculating analytics...
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenShare();
                }}
                className="w-full apple-glass-card rounded-2xl px-4 py-2.5 flex items-center justify-between apple-press border border-[#0071e3]/15"
              >
                <div className="flex items-center space-x-2.5">
                  <Share2 className="w-4 h-4 text-[#0071e3]" />
                  <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Share Progress & Streak Card
                  </span>
                </div>
                <span className="text-[11px] font-bold text-[#0071e3] dark:text-[#2997ff]">
                  Open Card →
                </span>
              </button>

              <div className="apple-glass-card rounded-3xl p-4 space-y-2">
                <div className="flex items-center space-x-2">
                  <TrendingUp className="w-4 h-4 text-[#0071e3]" />
                  <h3 className="text-sm font-bold">Bodyweight Trend</h3>
                </div>
                {renderWeightChart()}
              </div>

              <div className="apple-glass-card rounded-3xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Activity className="w-4 h-4 text-[#34c759]" />
                    <h3 className="text-sm font-bold">7-Day Muscle Sets</h3>
                  </div>
                  <span className="text-[11px] font-semibold text-[#6e6e73]">
                    {formatWeight(analytics?.weeklyVolumeKg ?? 0, profile.units)} total
                  </span>
                </div>
                {Object.keys(analytics?.muscleSets || {}).length === 0 ? (
                  <p className="text-xs text-[#6e6e73]">Complete a workout to see muscle volume balance.</p>
                ) : (
                  <div className="space-y-2">
                    {Object.entries(analytics?.muscleSets || {}).map(([muscle, sets]) => (
                      <div key={muscle} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">{muscle}</span>
                          <span className="font-bold">{sets} sets</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full bg-[#34c759] rounded-full"
                            style={{ width: `${Math.min(100, (sets / 20) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="apple-glass-card rounded-3xl p-4 space-y-2.5">
                <div className="flex items-center space-x-2">
                  <Award className="w-4 h-4 text-amber-500" />
                  <h3 className="text-sm font-bold">Estimated 1RM Progression</h3>
                </div>
                {(analytics?.strengthTrends || []).length === 0 ? (
                  <p className="text-xs text-[#6e6e73]">Log working sets to track estimated 1RM PRs.</p>
                ) : (
                  <div className="space-y-2">
                    {analytics?.strengthTrends.map((t) => (
                      <div
                        key={t.exerciseId}
                        className="apple-inset rounded-2xl px-3 py-2.5 flex items-center justify-between"
                      >
                        <div>
                          <div className="text-xs font-bold">{t.exerciseName}</div>
                          <div className="text-[10px] text-[#6e6e73]">{t.points.length} logged sessions</div>
                        </div>
                        <div className="text-right">
                          <div className="text-xs font-bold text-[#0071e3]">
                            {formatWeight(t.best1RM, profile.units)} PR
                          </div>
                          <div className="text-[10px] text-[#6e6e73]">
                            Latest: {formatWeight(t.latest1RM, profile.units)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'body' && (
        <div className="space-y-4">
          <form onSubmit={handleLogBodyMetric} className="apple-glass-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center space-x-2">
              <Scale className="w-4 h-4 text-purple-500" />
              <h3 className="text-sm font-bold">Log Body Check-In ({weightUnit(profile.units)})</h3>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                step="0.1"
                required
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder={`Weight (${weightUnit(profile.units)})`}
                className="apple-inset rounded-xl px-3 py-2 text-xs font-semibold"
              />
              <input
                type="number"
                step="0.1"
                value={bodyFatInput}
                onChange={(e) => setBodyFatInput(e.target.value)}
                placeholder="Body Fat %"
                className="apple-inset rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="number"
                step="0.1"
                value={waistInput}
                onChange={(e) => setWaistInput(e.target.value)}
                placeholder="Waist (cm)"
                className="apple-inset rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl apple-button-primary text-xs font-bold">
              Save Check-In
            </button>
          </form>

          <div className="space-y-2">
            {(analytics?.weightHistory || []).map((m) => (
              <div
                key={m.id}
                className="apple-glass-card rounded-2xl px-4 py-3 flex items-center justify-between"
              >
                <div>
                  <div className="text-xs font-bold">{formatWeight(m.weightKg, profile.units)}</div>
                  <div className="text-[10px] text-[#6e6e73]">
                    {m.recordedDate}
                    {m.bodyFatPct ? ` · ${m.bodyFatPct}% BF` : ''}
                    {m.waistCm ? ` · ${m.waistCm} cm waist` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteWeight(m.id);
                    await loadAnalytics(days);
                  }}
                  className="text-[#86868b] hover:text-rose-500 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'profile' && (
        <div className="space-y-4">
          {!isPro && (
            <button
              type="button"
              onClick={onOpenPro}
              className="w-full apple-glass-card rounded-3xl p-4 flex items-center justify-between border-amber-500/30 apple-press"
            >
              <div className="flex items-center space-x-3 text-left">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold">Upgrade to NiboGym Pro</div>
                  <div className="text-[11px] text-[#6e6e73]">Adaptive Coach, 90d charts, unlimited splits</div>
                </div>
              </div>
              <span className="text-xs font-bold text-[#0071e3]">Unlock</span>
            </button>
          )}

          <div className="apple-glass-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Calculator className="w-4 h-4 text-[#0071e3]" />
                <h3 className="text-sm font-bold">TDEE & Macro Goals</h3>
              </div>
              {savedToast && <span className="text-xs font-bold text-[#34c759]">Synced!</span>}
            </div>

            {/* Unit System Switcher */}
            <div className="flex items-center justify-between apple-inset rounded-2xl p-2">
              <span className="text-xs font-semibold pl-1.5">Weight Units</span>
              <div className="apple-segmented flex items-center p-0.5">
                {(['metric', 'imperial'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => handleUnitSwitch(u)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
                      units === u ? 'bg-white dark:bg-[#323236] shadow-xs' : 'text-[#6e6e73]'
                    }`}
                  >
                    {u === 'metric' ? 'kg / cm' : 'lbs'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-semibold text-[#6e6e73]">Age</label>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full apple-inset rounded-xl px-3 py-2 text-xs mt-0.5"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-[#6e6e73]">Sex</label>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as Sex)}
                  className="w-full apple-inset rounded-xl px-3 py-2 text-xs mt-0.5"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold text-[#6e6e73]">Height (cm)</label>
                <input
                  type="number"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full apple-inset rounded-xl px-3 py-2 text-xs mt-0.5"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-[#6e6e73]">
                  Weight ({weightUnit(units)})
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={currentWeightKg}
                  onChange={(e) => setCurrentWeightKg(e.target.value)}
                  className="w-full apple-inset rounded-xl px-3 py-2 text-xs mt-0.5"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-[#6e6e73]">
                  Target ({weightUnit(units)})
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={targetWeightKg}
                  onChange={(e) => setTargetWeightKg(e.target.value)}
                  className="w-full apple-inset rounded-xl px-3 py-2 text-xs mt-0.5"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-[#6e6e73]">Goal</label>
                <select
                  value={goal}
                  onChange={(e) => setGoal(e.target.value as FitnessGoal)}
                  className="w-full apple-inset rounded-xl px-3 py-2 text-xs mt-0.5"
                >
                  <option value="cut">Cut (Fat Loss)</option>
                  <option value="maintain">Maintain</option>
                  <option value="bulk">Lean Bulk</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-semibold text-[#6e6e73]">Activity Level</label>
              <select
                value={activityLevel}
                onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
                className="w-full apple-inset rounded-xl px-3 py-2 text-xs mt-0.5"
              >
                <option value="sedentary">Sedentary</option>
                <option value="light">Light (1-2x/wk)</option>
                <option value="moderate">Moderate (3-5x/wk)</option>
                <option value="active">Active (6-7x/wk)</option>
                <option value="very_active">Athlete (2x/day)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={savingProfile}
              onClick={() => handleSaveProfile(true)}
              className="w-full py-2.5 rounded-xl apple-inset text-xs font-bold text-[#0071e3] apple-press"
            >
              Auto-Calculate Calories & Macros (Mifflin-St Jeor)
            </button>

            <div className="grid grid-cols-4 gap-2 pt-1">
              <div>
                <label className="text-[10px] text-[#6e6e73]">kcal</label>
                <input
                  type="number"
                  value={calorieTarget}
                  onChange={(e) => setCalorieTarget(e.target.value)}
                  className="w-full apple-inset rounded-xl px-2 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#6e6e73]">Protein</label>
                <input
                  type="number"
                  value={proteinTargetG}
                  onChange={(e) => setProteinTargetG(e.target.value)}
                  className="w-full apple-inset rounded-xl px-2 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#6e6e73]">Carbs</label>
                <input
                  type="number"
                  value={carbsTargetG}
                  onChange={(e) => setCarbsTargetG(e.target.value)}
                  className="w-full apple-inset rounded-xl px-2 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#6e6e73]">Fat</label>
                <input
                  type="number"
                  value={fatTargetG}
                  onChange={(e) => setFatTargetG(e.target.value)}
                  className="w-full apple-inset rounded-xl px-2 py-1.5 text-xs font-bold"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-medium">Telegram Evening Check-In Reminders</span>
              <input
                type="checkbox"
                checked={remindersEnabled}
                onChange={(e) => setRemindersEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#0071e3]"
              />
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => handleSaveProfile(false)}
                className="flex-1 py-2.5 rounded-xl apple-button-primary text-xs font-bold"
              >
                {savingProfile ? 'Saving...' : 'Save Settings'}
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncNotion}
                className="px-3.5 py-2.5 rounded-xl apple-inset text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center space-x-1 apple-press"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
