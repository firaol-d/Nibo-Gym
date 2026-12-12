import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Lock, Megaphone, ShieldAlert, X } from 'lucide-react';
import { AdminView } from './components/AdminView';
import { FuelView } from './components/FuelView';
import { Header } from './components/Header';
import { Navigation, type TabType } from './components/Navigation';
import { ProgressView } from './components/ProgressView';
import { ProUpgradeModal } from './components/ProUpgradeModal';
import { ShareSnapshotModal } from './components/ShareSnapshotModal';
import { TodayView } from './components/TodayView';
import { TrainView, type ActiveWorkoutState } from './components/TrainView';
import {
  api,
  type AdBanner,
  type AdminAnnouncementItem,
  type AnalyticsResponse,
  type DailyNutritionResponse,
  type UserAccessState,
  type UserProfile,
} from './lib/api';
import { expandTelegramViewport, triggerHaptic } from './lib/telegram';

const ACTIVE_WORKOUT_STORAGE_KEY = 'nibogym_active_workout_v1';

export function App() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isPro, setIsPro] = useState(false);
  const [access, setAccess] = useState<UserAccessState | null>(null);
  const [nutrition, setNutrition] = useState<DailyNutritionResponse | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [bannerAds, setBannerAds] = useState<AdBanner[]>([]);
  const [dismissedAdIds, setDismissedAdIds] = useState<string[]>([]);
  const [announcements, setAnnouncements] = useState<AdminAnnouncementItem[]>([]);

  const [activeTab, setActiveTab] = useState<TabType>('today');
  const [showProModal, setShowProModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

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

  const refreshAnnouncements = async () => {
    const annRes = await api.getAnnouncements().catch(() => ({ announcements: [] as AdminAnnouncementItem[] }));
    setAnnouncements(annRes.announcements || []);
  };

  const refreshDashboard = async () => {
    const [meRes, annRes] = await Promise.all([
      api.getMe(),
      api.getAnnouncements().catch(() => ({ announcements: [] as AdminAnnouncementItem[] })),
    ]);
    setProfile(meRes.profile);
    setIsPro(meRes.isPro);
    setAccess(meRes.access);
    setAnnouncements(annRes.announcements || []);

    // If user's 3-day free trial ended and they haven't paid yet, don't call locked endpoints
    if (!meRes.access.hasAccess) {
      setNutrition(null);
      setAnalytics(null);
      setBannerAds([]);
      return;
    }

    const [dailyRes, analyticsRes, adsRes] = await Promise.all([
      api.getDailyNutrition(),
      api.getAnalytics(30),
      meRes.access.showAds ? api.getActiveAds().catch(() => ({ ads: [] as AdBanner[] })) : Promise.resolve({ ads: [] as AdBanner[] }),
    ]);
    setNutrition(dailyRes);
    setAnalytics(analyticsRes);
    setBannerAds(adsRes.ads);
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

  // Re-sync instantly when user focuses Mini App after paying or getting Admin approval on Telegram
  useEffect(() => {
    const onFocus = () => {
      if (status !== 'ready') return;
      api
        .syncNotion()
        .then((res) => {
          const changedTier = res.access.effectiveTier !== access?.effectiveTier;
          setProfile(res.profile);
          setIsPro(res.isPro);
          setAccess(res.access);
          if (!res.access.showAds) setBannerAds([]);
          if (changedTier) {
            refreshDashboard().catch(() => {});
          }
        })
        .catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [status, access?.effectiveTier]);

  const activeBanner =
    access?.showAds
      ? bannerAds.find((ad) => !dismissedAdIds.includes(ad.id))
      : undefined;

  const isLocked = Boolean(status === 'ready' && profile && access && !access.hasAccess);

  return (
    <div
      className={`theme-smooth min-h-screen ${
        theme === 'dark' ? 'dark bg-[#000000] text-[#f5f5f7]' : 'bg-[#f5f5f7] text-[#1d1d1f]'
      } flex flex-col font-sans selection:bg-blue-600/30`}
    >
      {status === 'ready' && (
        <Header
          profile={profile}
          isPro={isPro}
          access={access}
          theme={theme}
          announcements={announcements}
          onToggleTheme={() => {
            triggerHaptic('light');
            setTheme((t) => (t === 'light' ? 'dark' : 'light'));
          }}
          onOpenPro={() => setShowProModal(true)}
        />
      )}

      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-4 pb-[max(96px,calc(env(safe-area-inset-bottom)+84px))] space-y-4">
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

        {isLocked && (
          <div className="apple-glass-card rounded-3xl p-6 text-center space-y-4 mt-8">
            <div className="w-14 h-14 mx-auto rounded-3xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-[#1d1d1f] dark:text-[#f5f5f7]">
                3-Day Free Trial Ended
              </h2>
              <p className="text-xs text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed max-w-xs mx-auto">
                Your free trial period has finished. Choose <strong>NiboGym Pro (295 ETB/mo)</strong> or{' '}
                <strong>Premium Ad-Free (350 ETB/mo)</strong> to unlock your workouts, calorie tracking, and analytics immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowProModal(true)}
              className="w-full py-3 rounded-2xl apple-button-primary text-xs font-bold apple-press"
            >
              Unlock Now with Verify.et / Promo / Stars
            </button>
          </div>
        )}

        {status === 'ready' && profile && access?.hasAccess && (
          <>
            {activeBanner && (
              <div className="apple-glass-card rounded-2xl p-3 border border-amber-500/25 space-y-2 relative">
                <button
                  type="button"
                  onClick={() => setDismissedAdIds((ids) => [...ids, activeBanner.id])}
                  aria-label="Dismiss ad"
                  className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full apple-inset flex items-center justify-center text-[#86868b]"
                >
                  <X className="w-3 h-3" />
                </button>
                <div className="flex items-start space-x-3 pr-6">
                  {activeBanner.imageUrl ? (
                    <img
                      src={activeBanner.imageUrl}
                      alt={activeBanner.title}
                      className="w-14 h-14 rounded-xl object-cover shrink-0 bg-black/5"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                      <Megaphone className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center space-x-1.5">
                      <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                        Sponsored
                      </span>
                      <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                        {activeBanner.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] leading-snug">
                      {activeBanner.adText}
                    </p>
                    <div className="flex items-center justify-between pt-0.5">
                      {activeBanner.ctaUrl ? (
                        <a
                          href={activeBanner.ctaUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => {
                            triggerHaptic('light');
                            api.trackAdClick(activeBanner.id).catch(() => {});
                          }}
                          className="text-[11px] font-semibold text-[#0071e3] dark:text-[#2997ff] inline-flex items-center space-x-1"
                        >
                          <span>Learn More</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() => setShowProModal(true)}
                        className="text-[10px] font-medium text-[#86868b] hover:text-[#0071e3]"
                      >
                        Go Ad-Free (Premium)
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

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
                onOpenShare={() => setShowShareModal(true)}
                onPromoApplied={refreshDashboard}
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
                onOpenShare={() => setShowShareModal(true)}
              />
            )}

            {activeTab === 'admin' && access.isAdmin && (
              <AdminView onAnnouncementsChanged={refreshAnnouncements} />
            )}
          </>
        )}
      </main>

      {status === 'ready' && access?.hasAccess && (
        <Navigation
          activeTab={activeTab}
          onTabChange={setActiveTab}
          workoutActive={Boolean(activeWorkout)}
          isAdmin={access.isAdmin}
        />
      )}

      <ProUpgradeModal
        open={showProModal || isLocked}
        lockedMode={isLocked}
        onClose={() => setShowProModal(false)}
        onUnlocked={() => {
          refreshDashboard();
        }}
      />

      {profile && (
        <ShareSnapshotModal
          open={showShareModal}
          onClose={() => setShowShareModal(false)}
          data={{
            athleteName: `${profile.firstName}${profile.lastName ? ` ${profile.lastName}` : ''}`,
            tierLabel: access?.effectiveTier ?? (isPro ? 'pro' : 'trial'),
            dateLabel: new Date().toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }),
            streakDays: analytics?.streakDays ?? 0,
            weeklyWorkouts: analytics?.weeklyWorkouts ?? 0,
            weeklyVolumeKg: analytics?.weeklyVolumeKg ?? 0,
            caloriesConsumed: nutrition?.consumed.calories ?? 0,
            caloriesTarget: nutrition?.targets.calories ?? profile.calorieTarget,
            proteinG: nutrition?.consumed.proteinG ?? 0,
            proteinTargetG: nutrition?.targets.proteinG ?? profile.proteinTargetG,
            carbsG: nutrition?.consumed.carbsG ?? 0,
            carbsTargetG: nutrition?.targets.carbsG ?? profile.carbsTargetG,
            fatG: nutrition?.consumed.fatG ?? 0,
            fatTargetG: nutrition?.targets.fatG ?? profile.fatTargetG,
            waterMl: nutrition?.consumed.waterMl ?? 0,
            waterTargetMl: nutrition?.targets.waterMl ?? profile.waterTargetMl,
          }}
        />
      )}
    </div>
  );
}

export default App;
