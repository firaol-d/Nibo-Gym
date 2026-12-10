import { useEffect, useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { FuelView } from './components/FuelView';
import { Header } from './components/Header';
import { Navigation, type TabType } from './components/Navigation';
import { ProgressView } from './components/ProgressView';
import { ProUpgradeModal } from './components/ProUpgradeModal';
import { TodayView } from './components/TodayView';
import { TrainView, type ActiveWorkoutState } from './components/TrainView';
import {
  api,
  type AnalyticsResponse,
  type DailyNutritionResponse,
  type UserProfile,
} from './lib/api';
import { expandTelegramViewport, triggerHaptic } from './lib/telegram';

const ACTIVE_WORKOUT_STORAGE_KEY = 'nibogym_active_workout_v1';

export function App() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isPro, setIsPro] = useState(false);
  const [nutrition, setNutrition] = useState<DailyNutritionResponse | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);

  const [activeTab, setActiveTab] = useState<TabType>('today');
  const [showProModal, setShowProModal] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('nibogym_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkoutState | null>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_WORKOUT_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as ActiveWorkoutState) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (activeWorkout) {
        localStorage.setItem(ACTIVE_WORKOUT_STORAGE_KEY, JSON.stringify(activeWorkout));
      } else {
        localStorage.removeItem(ACTIVE_WORKOUT_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [activeWorkout]);

  useEffect(() => {
    try {
      localStorage.setItem('nibogym_theme', theme);
    } catch {}
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.body.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.body.classList.remove('dark');
    }
  }, [theme]);

  const refreshDashboard = async () => {
    const [meRes, dailyRes, analyticsRes] = await Promise.all([
      api.getMe(),
      api.getDailyNutrition(),
      api.getAnalytics(30),
    ]);
    setProfile(meRes.profile);
    setIsPro(meRes.isPro);
    setNutrition(dailyRes);
    setAnalytics(analyticsRes);
  };

  useEffect(() => {
    expandTelegramViewport();
    refreshDashboard()
      .then(() => setStatus('ready'))
      .catch((err) => {
        setErrorMsg(err.message || 'Could not connect to NiboGym backend.');
        setStatus('error');
      });
  }, []);

  return (
    <div
      className={`min-h-screen ${
        theme === 'dark' ? 'dark bg-[#000000] text-[#f5f5f7]' : 'bg-[#f5f5f7] text-[#1d1d1f]'
      } flex flex-col font-sans transition-colors duration-200 selection:bg-blue-600/30`}
    >
      {status === 'ready' && (
        <Header
          profile={profile}
          isPro={isPro}
          theme={theme}
          onToggleTheme={() => {
            triggerHaptic('light');
            setTheme((t) => (t === 'light' ? 'dark' : 'light'));
          }}
          onOpenPro={() => setShowProModal(true)}
        />
      )}

      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-4 pb-[max(96px,calc(env(safe-area-inset-bottom)+84px))]">
        {status === 'loading' && (
          <div className="flex flex-col items-center justify-center min-h-[65vh] text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
            <h2 className="text-base font-bold">Loading NiboGym</h2>
            <p className="text-xs text-[#6e6e73] dark:text-[#a1a1a6]">
              Syncing your workouts & macros from Notion...
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col items-center justify-center min-h-[65vh] text-center space-y-4 p-6">
            <div className="w-14 h-14 rounded-3xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold">Connection Issue</h2>
              <p className="text-xs text-[#6e6e73] dark:text-[#a1a1a6] max-w-xs">{errorMsg}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStatus('loading');
                refreshDashboard()
                  .then(() => setStatus('ready'))
                  .catch((err) => {
                    setErrorMsg(err.message);
                    setStatus('error');
                  });
              }}
              className="apple-button-primary px-6 py-2.5 rounded-full text-xs font-bold"
            >
              Retry
            </button>
          </div>
        )}

        {status === 'ready' && profile && (
          <>
            {activeTab === 'today' && (
              <TodayView
                profile={profile}
                nutrition={nutrition}
                analytics={analytics}
                onStartWorkout={() => setActiveTab('train')}
                onGoFuel={() => setActiveTab('fuel')}
                onAddWater={async (ml) => {
                  await api.addWater(ml);
                  await refreshDashboard();
                }}
                onLogWeight={async (kg) => {
                  await api.logWeight({ weightKg: kg });
                  await refreshDashboard();
                }}
                onOpenPro={() => setShowProModal(true)}
              />
            )}

            {activeTab === 'train' && (
              <TrainView
                isPro={isPro}
                units={profile.units}
                activeWorkout={activeWorkout}
                onChangeActiveWorkout={setActiveWorkout}
                onWorkoutCompleted={refreshDashboard}
                onOpenPro={() => setShowProModal(true)}
              />
            )}

            {activeTab === 'fuel' && <FuelView onNutritionUpdated={refreshDashboard} />}

            {activeTab === 'progress' && (
              <ProgressView
                profile={profile}
                isPro={isPro}
                onProfileUpdated={(nextProfile, nextPro) => {
                  setProfile(nextProfile);
                  setIsPro(nextPro);
                  refreshDashboard();
                }}
                onOpenPro={() => setShowProModal(true)}
              />
            )}
          </>
        )}
      </main>

      {status === 'ready' && (
        <Navigation
          activeTab={activeTab}
          onTabChange={setActiveTab}
          workoutActive={Boolean(activeWorkout)}
        />
      )}

      <ProUpgradeModal
        open={showProModal}
        onClose={() => setShowProModal(false)}
        onUnlocked={() => {
          refreshDashboard();
        }}
      />
    </div>
  );
}

export default App;
