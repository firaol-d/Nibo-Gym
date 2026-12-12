import { useState } from 'react';
import {
  Crown,
  ExternalLink,
  Lock,
  Megaphone,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import type { AdminAnnouncementItem, UserAccessState, UserProfile } from '../lib/api';
import { triggerHaptic } from '../lib/telegram';

interface HeaderProps {
  profile: UserProfile | null;
  isPro: boolean;
  access: UserAccessState | null;
  theme: 'light' | 'dark';
  announcements?: AdminAnnouncementItem[];
  onToggleTheme: () => void;
  onOpenPro: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  profile,
  isPro,
  access,
  theme,
  announcements = [],
  onToggleTheme,
  onOpenPro,
}) => {
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const visibleAnnouncements = announcements.filter(
    (a) => a.active && !dismissedIds.includes(a.id)
  );
  const firstName = profile?.firstName || 'Nibo';
  const lastName = profile?.lastName || '';
  const tier = access?.effectiveTier ?? (isPro ? 'pro' : 'trial');

  const badgeLabel =
    tier === 'premium'
      ? 'PREMIUM'
      : tier === 'pro'
        ? 'PRO'
        : tier === 'admin'
          ? 'ADMIN'
          : tier === 'locked'
            ? 'LOCKED'
            : `TRIAL · ${access?.trialDaysLeft ?? 3}d`;

  const badgeClass =
    tier === 'premium'
      ? 'bg-gradient-to-r from-amber-500/20 to-yellow-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/35'
      : tier === 'pro'
        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25'
        : tier === 'admin'
          ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25'
          : tier === 'locked'
            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25'
            : 'bg-[#0071e3]/10 text-[#0071e3] dark:text-[#2997ff] border border-[#0071e3]/20';

  return (
    <header className="sticky top-0 z-40 w-full apple-glass px-4 py-2.5 transition-colors">
      <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center space-x-2.5 min-w-0">
          <img
            src="/nibogym-avatar.jpg"
            alt="NiboGym"
            className="w-9 h-9 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/15 shadow-xs shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center space-x-1.5 truncate">
              <span className="text-sm font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                {firstName} {lastName}
              </span>
              {tier === 'premium' && <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
              {tier === 'pro' && <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
            </div>
            <div className="flex items-center space-x-1.5">
              <span className="text-[10px] font-bold tracking-wider uppercase text-[#0071e3] dark:text-[#2997ff]">
                NiboGym
              </span>
              <span className="text-[10px] text-[#86868b]">·</span>
              <span className="w-1.5 h-1.5 rounded-full bg-[#34c759] shrink-0" />
              <span className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6] font-medium truncate">
                Notion Synced
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onOpenPro();
            }}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center space-x-1 apple-press ${badgeClass}`}
          >
            {tier === 'premium' ? (
              <Sparkles className="w-3 h-3" />
            ) : tier === 'pro' ? (
              <Crown className="w-3 h-3" />
            ) : tier === 'admin' ? (
              <ShieldCheck className="w-3 h-3" />
            ) : tier === 'locked' ? (
              <Lock className="w-3 h-3" />
            ) : (
              <Zap className="w-3 h-3" />
            )}
            <span>{badgeLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="relative w-8 h-8 rounded-full bg-white dark:bg-[#1c1c1e] border border-black/10 dark:border-white/10 text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center apple-press shadow-xs overflow-hidden"
          >
            <Sun
              className={`w-4 h-4 text-amber-400 absolute transition-all duration-300 ${
                theme === 'dark' ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 -rotate-90 scale-50'
              }`}
            />
            <Moon
              className={`w-4 h-4 text-[#1d1d1f] absolute transition-all duration-300 ${
                theme === 'light' ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 rotate-90 scale-50'
              }`}
            />
          </button>
        </div>
      </div>

      {visibleAnnouncements.length > 0 && (
        <div className="max-w-lg mx-auto mt-2 space-y-1.5">
          {visibleAnnouncements.map((ann) => (
            <div
              key={ann.id}
              className="rounded-2xl bg-gradient-to-r from-[#0071e3]/12 via-indigo-500/10 to-[#34c759]/12 border border-[#0071e3]/25 px-3 py-2 flex items-start justify-between gap-2"
            >
              <div className="flex items-start space-x-2 min-w-0">
                <Megaphone className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0071e3] dark:text-[#2997ff]">
                      📢 Admin Announcement 📣
                    </span>
                    <span className="text-[9px] text-[#86868b]">· {ann.postedByName}</span>
                  </div>
                  {ann.title &&
                    ann.title.replace(/[📢📣]/g, '').trim() !== '' &&
                    ann.title.replace(/[📢📣]/g, '').trim().toLowerCase() !== 'admin announcement' && (
                      <div className="text-[11px] font-bold text-[#1d1d1f] dark:text-[#f5f5f7] leading-snug mt-0.5">
                        {ann.title}
                      </div>
                    )}
                  <p className="text-[11px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7] leading-snug break-words">
                    {ann.message}
                  </p>
                  {ann.linkUrl && (
                    <a
                      href={ann.linkUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center space-x-1 text-[10px] font-semibold text-[#0071e3] dark:text-[#2997ff] mt-0.5"
                    >
                      <span>Open Link</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedIds((prev) => [...prev, ann.id])}
                aria-label="Dismiss announcement"
                className="p-0.5 text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </header>
  );
};
