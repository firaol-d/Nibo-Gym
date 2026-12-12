import { useEffect, useState } from 'react';
import {
  Archive,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Megaphone,
  Pause,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Tag,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../lib/api';
import { triggerHaptic } from '../lib/telegram';

function getDefaultEatTimes(timesPerDay: number): string[] {
  const n = Math.max(1, Math.min(12, timesPerDay));
  const presets: Record<number, string[]> = {
    1: ['09:00'],
    2: ['09:00', '18:00'],
    3: ['09:00', '13:00', '19:00'],
    4: ['08:00', '12:00', '16:00', '20:00'],
    5: ['08:00', '11:00', '14:00', '17:00', '20:00'],
    6: ['07:00', '10:00', '13:00', '16:00', '19:00', '21:00'],
  };
  if (presets[n]) return [...presets[n]];
  const startMin = 7 * 60;
  const endMin = 21 * 60;
  const step = Math.floor((endMin - startMin) / (n - 1));
  return Array.from({ length: n }, (_, i) => {
    const mins = startMin + i * step;
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  });
}

function getEatTodayDate(): string {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

export const AdminView: React.FC<{ onAnnouncementsChanged?: () => void }> = ({
  onAnnouncementsChanged,
}) => {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Header Admin Announcements state
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annLinkUrl, setAnnLinkUrl] = useState('');
  const [annBroadcastTg, setAnnBroadcastTg] = useState(false);

  // Promo form state
  const [promoCode, setPromoCode] = useState('');
  const [promoEffect, setPromoEffect] = useState<'discount_pct' | 'free_days'>('discount_pct');
  const [promoValue, setPromoValue] = useState('50');
  const [promoTarget, setPromoTarget] = useState<'pro' | 'premium' | 'both'>('both');
  const [promoMaxUses, setPromoMaxUses] = useState('5');
  const [promoDays, setPromoDays] = useState('7');
  const [promoPromoter, setPromoPromoter] = useState('');
  const [promoPayoutEtb, setPromoPayoutEtb] = useState('0');
  const [promoNotes, setPromoNotes] = useState('');
  const [promoBroadcastNow, setPromoBroadcastNow] = useState(true);

  // Ad form state (Addis Ababa Time / EAT)
  const [adTitle, setAdTitle] = useState('');
  const [adSponsor, setAdSponsor] = useState('');
  const [adText, setAdText] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adCtaUrl, setAdCtaUrl] = useState('');
  const [adContractUrl, setAdContractUrl] = useState('');
  const [adPlacement, setAdPlacement] = useState<'both' | 'webapp_banner' | 'telegram_broadcast'>('both');
  const [adShowcase, setAdShowcase] = useState(true);
  const [adStartDate, setAdStartDate] = useState<string>(getEatTodayDate);
  const [adDurationDays, setAdDurationDays] = useState('3');
  const [adTimesPerDay, setAdTimesPerDay] = useState(3);
  const [adDailyTimes, setAdDailyTimes] = useState<string[]>(() => getDefaultEatTimes(3));
  const [adDeployNow, setAdDeployNow] = useState(false);

  // Admin Public Food form state
  const [cfName, setCfName] = useState('');
  const [cfSize, setCfSize] = useState('100');
  const [cfUnit, setCfUnit] = useState('g');
  const [cfCal, setCfCal] = useState('');
  const [cfPro, setCfPro] = useState('');
  const [cfCarb, setCfCarb] = useState('');
  const [cfFat, setCfFat] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.adminGetOverview();
      setData(res);
      if (res.eatNow?.dateStr && !adStartDate) {
        setAdStartDate(res.eatNow.dateStr);
      }
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleTimesPerDayChange = (nextCount: number) => {
    const count = Math.max(1, Math.min(8, nextCount));
    setAdTimesPerDay(count);
    const defaults = getDefaultEatTimes(count);
    setAdDailyTimes((prev) =>
      Array.from({ length: count }, (_, idx) => prev[idx] || defaults[idx] || '09:00')
    );
  };

  const handleTimeSlotEdit = (index: number, value: string) => {
    setAdDailyTimes((prev) => prev.map((t, i) => (i === index ? value : t)));
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) return;
    setBusy(true);
    setMsg(null);
    triggerHaptic('medium');
    try {
      const res = await api.adminCreatePromo({
        code: promoCode.trim().toUpperCase(),
        effect: promoEffect,
        value: Number(promoValue) || 10,
        targetPlan: promoTarget,
        maxUses: Math.max(1, Number(promoMaxUses) || 5),
        promoterName: promoPromoter.trim() || undefined,
        payoutPerUseEtb: Math.max(0, Number(promoPayoutEtb) || 0),
        validDays: Math.max(1, Number(promoDays) || 7),
        notes: promoNotes.trim() || undefined,
        broadcastNow: promoBroadcastNow,
      });
      triggerHaptic('success');
      setMsg({
        type: 'ok',
        text: `Promo ${res.promo.code} created${
          res.broadcast ? ` & sent to ${res.broadcast.sentCount}/${res.broadcast.totalUsers} users!` : ' in Notion!'
        }`,
      });
      setPromoCode('');
      setPromoPromoter('');
      setPromoPayoutEtb('0');
      setPromoNotes('');
      await load();
    } catch (err: any) {
      triggerHaptic('error');
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleBroadcastPromo = async (id: string, code: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.adminBroadcastPromo(id);
      triggerHaptic('success');
      setMsg({
        type: 'ok',
        text: `Promo ${code} broadcasted to ${res.sentCount}/${res.totalUsers} Telegram users.`,
      });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePromo = async (id: string) => {
    setBusy(true);
    try {
      await api.adminDeletePromo(id);
      triggerHaptic('light');
      await load();
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adTitle.trim() || !adText.trim() || !adCtaUrl.trim()) {
      setMsg({ type: 'err', text: 'Campaign Title, Ad Copy, and CTA Link are all required.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    triggerHaptic('medium');
    try {
      const res = await api.adminCreateAd({
        title: adTitle.trim(),
        sponsorName: adSponsor.trim() || undefined,
        adText: adText.trim(),
        imageUrl: adImageUrl.trim() || undefined,
        ctaUrl: adCtaUrl.trim(),
        contractUrl: adContractUrl.trim() || undefined,
        placement: adPlacement,
        showcase: adShowcase,
        startDate: adStartDate || getEatTodayDate(),
        durationDays: Math.max(1, Number(adDurationDays) || 3),
        timesPerDay: adTimesPerDay,
        dailyTimes: adDailyTimes,
        deployNow: adDeployNow,
      });
      triggerHaptic('success');
      const errSuffix = res.lastError ? ` (Bot note: ${res.lastError})` : '';
      setMsg({
        type: 'ok',
        text: adDeployNow
          ? `Ad "${res.ad.title}" deployed! Sent to ${res.sentCount ?? 0} users${errSuffix}.`
          : `Ad "${res.ad.title}" scheduled (${res.ad.durationDays} days · ${res.ad.timesPerDay}x/day EAT)!`,
      });
      setAdTitle('');
      setAdSponsor('');
      setAdText('');
      setAdImageUrl('');
      setAdCtaUrl('');
      setAdContractUrl('');
      await load();
    } catch (err: any) {
      triggerHaptic('error');
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-[#0071e3]" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Admin Header & Membership Stats */}
      <div className="apple-glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-5 h-5 text-[#0071e3]" />
            <h2 className="text-base font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Admin Control Center
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
            {data?.stats.totalUsers ?? 0} Users
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="apple-inset rounded-2xl p-2">
            <div className="text-sm font-bold text-[#0071e3]">{data?.stats.trialUsers ?? 0}</div>
            <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">Trial</div>
          </div>
          <div className="apple-inset rounded-2xl p-2">
            <div className="text-sm font-bold text-amber-500">{data?.stats.proUsers ?? 0}</div>
            <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">Pro</div>
          </div>
          <div className="apple-inset rounded-2xl p-2">
            <div className="text-sm font-bold text-[#34c759]">{data?.stats.premiumUsers ?? 0}</div>
            <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">Premium</div>
          </div>
          <div className="apple-inset rounded-2xl p-2">
            <div className="text-sm font-bold text-rose-500">{data?.stats.lockedUsers ?? 0}</div>
            <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">Locked</div>
          </div>
        </div>
      </div>

      {msg && (
        <div
          className={`text-xs rounded-2xl px-3.5 py-2.5 font-medium ${
            msg.type === 'ok'
              ? 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#34c759]'
              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Header Admin Announcements (Visible to Free, Pro, Premium & Admins) */}
      <div className="apple-glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Megaphone className="w-4 h-4 text-[#0071e3]" />
            <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Header Admin Announcements
            </h3>
          </div>
          <span className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">
            Shown to All Users, Pro, Premium &amp; Admins
          </span>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!annMessage.trim()) return;
            setBusy(true);
            setMsg(null);
            try {
              const res = await api.adminCreateAnnouncement({
                title: annTitle.trim() || undefined,
                message: annMessage.trim(),
                linkUrl: annLinkUrl.trim() || undefined,
                broadcastTelegram: annBroadcastTg,
              });
              triggerHaptic('success');
              setMsg({
                type: 'ok',
                text: `Announcement posted to Header${
                  res.broadcast
                    ? ` & sent on Telegram to ${res.broadcast.sentCount}/${res.broadcast.totalUsers} users!`
                    : '!'
                }`,
              });
              setAnnTitle('');
              setAnnMessage('');
              setAnnLinkUrl('');
              await load();
              onAnnouncementsChanged?.();
            } catch (err: any) {
              triggerHaptic('error');
              setMsg({ type: 'err', text: err.message });
            } finally {
              setBusy(false);
            }
          }}
          className="apple-inset rounded-2xl p-3 space-y-2"
        >
          <input
            type="text"
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            placeholder="Headline (optional, e.g. Gym Maintenance Notice)"
            className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
          />
          <textarea
            rows={2}
            required
            value={annMessage}
            onChange={(e) => setAnnMessage(e.target.value)}
            placeholder="Write announcement for all users, Pro, Premium & Admins..."
            className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
          />
          <input
            type="url"
            value={annLinkUrl}
            onChange={(e) => setAnnLinkUrl(e.target.value)}
            placeholder="Optional link URL (https://...)"
            className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
          />
          <label className="flex items-center space-x-2 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] cursor-pointer">
            <input
              type="checkbox"
              checked={annBroadcastTg}
              onChange={(e) => setAnnBroadcastTg(e.target.checked)}
              className="rounded accent-[#0071e3]"
            />
            <span>Also send Telegram notification to all users (incl. Pro &amp; Premium)</span>
          </label>
          <button
            type="submit"
            disabled={busy || !annMessage.trim()}
            className="w-full py-2.5 rounded-xl apple-button-primary text-xs font-semibold flex items-center justify-center space-x-1.5 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Post Announcement</span>
          </button>
        </form>

        <div className="space-y-2">
          {(data?.announcements || []).map((ann) => (
            <div
              key={ann.id}
              className="apple-inset rounded-2xl p-3 flex items-start justify-between gap-2"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                    {ann.title}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                      ann.active
                        ? 'bg-[#34c759]/15 text-[#34c759]'
                        : 'bg-black/5 dark:bg-white/10 text-[#6e6e73]'
                    }`}
                  >
                    {ann.active ? 'Live' : 'Hidden'}
                  </span>
                </div>
                <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] break-words">
                  {ann.message}
                </p>
              </div>
              <div className="flex items-center space-x-1 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await api.adminUpdateAnnouncementStatus(ann.id, !ann.active);
                      await load();
                      onAnnouncementsChanged?.();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  title={ann.active ? 'Hide from Header' : 'Show in Header'}
                  className="p-1.5 rounded-xl bg-amber-500/10 text-amber-500"
                >
                  {ann.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await api.adminDeleteAnnouncement(ann.id);
                      await load();
                      onAnnouncementsChanged?.();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  title="Delete announcement"
                  className="p-1.5 rounded-xl bg-rose-500/10 text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
          {(!data?.announcements || data.announcements.length === 0) && (
            <p className="text-xs text-[#86868b] text-center py-1">
              No header announcements posted yet.
            </p>
          )}
        </div>
      </div>

      {/* Promo Codes Manager */}
      <div className="apple-glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center space-x-2">
          <Tag className="w-4 h-4 text-[#0071e3]" />
          <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
            Promo Code Manager
          </h3>
        </div>

        <form onSubmit={handleCreatePromo} className="apple-inset rounded-2xl p-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              placeholder="Code (e.g. NIBO50)"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs uppercase border border-black/10 dark:border-white/10"
            />
            <select
              value={promoEffect}
              onChange={(e) => setPromoEffect(e.target.value as 'discount_pct' | 'free_days')}
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
            >
              <option value="discount_pct">% Discount Off</option>
              <option value="free_days">Free Days Unlock</option>
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">
                {promoEffect === 'discount_pct' ? '% Off' : 'Free Days'}
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={promoValue}
                onChange={(e) => setPromoValue(e.target.value)}
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 text-xs border border-black/10 dark:border-white/10"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Max Users</label>
              <input
                type="number"
                min={1}
                max={10000}
                value={promoMaxUses}
                onChange={(e) => setPromoMaxUses(e.target.value)}
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 text-xs border border-black/10 dark:border-white/10"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Days Active</label>
              <input
                type="number"
                min={1}
                max={365}
                value={promoDays}
                onChange={(e) => setPromoDays(e.target.value)}
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 text-xs border border-black/10 dark:border-white/10"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Promoter Name</label>
              <input
                type="text"
                value={promoPromoter}
                onChange={(e) => setPromoPromoter(e.target.value)}
                placeholder="e.g. Coach Abebe"
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Payout / Use (ETB)</label>
              <input
                type="number"
                min={0}
                max={10000}
                value={promoPayoutEtb}
                onChange={(e) => setPromoPayoutEtb(e.target.value)}
                placeholder="e.g. 30"
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={promoTarget}
              onChange={(e) => setPromoTarget(e.target.value as 'pro' | 'premium' | 'both')}
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
            >
              <option value="both">Target: Both Plans</option>
              <option value="pro">Target: Pro (295 ETB)</option>
              <option value="premium">Target: Premium (350 ETB)</option>
            </select>
            <input
              type="text"
              value={promoNotes}
              onChange={(e) => setPromoNotes(e.target.value)}
              placeholder="Note (optional)"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
            />
          </div>

          <label className="flex items-center space-x-2 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] cursor-pointer">
            <input
              type="checkbox"
              checked={promoBroadcastNow}
              onChange={(e) => setPromoBroadcastNow(e.target.checked)}
              className="rounded accent-[#0071e3]"
            />
            <span>Announce promo code to all Telegram users immediately</span>
          </label>

          <button
            type="submit"
            disabled={busy || !promoCode.trim()}
            className="w-full py-2.5 rounded-xl apple-button-primary text-xs font-semibold flex items-center justify-center space-x-1.5 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Create Promo Code</span>
          </button>
        </form>

        <div className="space-y-2">
          {(data?.promos || []).map((promo) => {
            const botUser = (data?.botUsername || 'NiboGymBot').replace(/^@/, '');
            const referralUrl = `https://t.me/${botUser}?start=${promo.code}`;
            const owedEtb =
              promo.totalOwedEtb ??
              Math.round(promo.currentUses * (promo.payoutPerUseEtb || 0) * 100) / 100;
            return (
              <div
                key={promo.id}
                className="apple-inset rounded-2xl p-3 flex items-start justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-extrabold tracking-wide text-[#0071e3] dark:text-[#2997ff]">
                      {promo.code}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 font-semibold">
                      {promo.effect === 'discount_pct'
                        ? `${promo.value}% OFF`
                        : `${promo.value}d FREE`}
                    </span>
                    {!promo.active && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 font-semibold">
                        Paused
                      </span>
                    )}
                    <span className="text-[10px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {promo.currentUses}/{promo.maxUses} used
                    </span>
                    {(promo.paidConversions ?? 0) > 0 && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#34c759]/15 text-[#34c759] font-semibold">
                        {promo.paidConversions} paid
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {promo.promoterName ? `Promoter: ${promo.promoterName} · ` : ''}
                    {(promo.payoutPerUseEtb || 0) > 0
                      ? `Rate: ${promo.payoutPerUseEtb} ETB/use · Owed: ${owedEtb} ETB · `
                      : ''}
                    Plan: {promo.targetPlan.toUpperCase()} · Exp {promo.expiresAt.slice(0, 10)}
                  </div>
                  {promo.usedBySummary && (
                    <div className="text-[10px] text-[#86868b] truncate">
                      Used by: {promo.usedBySummary}
                    </div>
                  )}
                </div>
                <div className="flex items-center space-x-1 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      await navigator.clipboard?.writeText(referralUrl).catch(() => {});
                      triggerHaptic('light');
                      setMsg({
                        type: 'ok',
                        text: `Copied promoter link: ${referralUrl}`,
                      });
                    }}
                    title="Copy Telegram Referral Link"
                    className="p-2 rounded-xl bg-black/5 dark:bg-white/10 text-[#1d1d1f] dark:text-[#f5f5f7] apple-press"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await api.adminUpdatePromoStatus(promo.id, !promo.active);
                        await load();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    title={promo.active ? 'Pause promo (keeps payout stats)' : 'Activate promo'}
                    className="p-2 rounded-xl bg-amber-500/10 text-amber-500 apple-press"
                  >
                    {promo.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleBroadcastPromo(promo.id, promo.code)}
                    title="Send promo to all users"
                    className="p-2 rounded-xl bg-[#0071e3]/10 text-[#0071e3] apple-press"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDeletePromo(promo.id)}
                    title="Delete promo"
                    className="p-2 rounded-xl bg-rose-500/10 text-rose-500 apple-press"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
          {data?.promos.length === 0 && (
            <p className="text-xs text-[#86868b] text-center py-2">No promo codes yet.</p>
          )}
        </div>
      </div>

      {/* Notion Ads & Sponsors Manager (Addis Ababa Time EAT) */}
      <div className="apple-glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Megaphone className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Ads & Sponsors (EAT)
            </h3>
          </div>
          <div className="flex items-center space-x-1.5">
            {data?.eatNow && (
              <span className="text-[10px] font-semibold text-[#0071e3] dark:text-[#2997ff]">
                EAT {data.eatNow.timeStr}
              </span>
            )}
            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}/showcase`;
                await navigator.clipboard?.writeText(url).catch(() => {});
                triggerHaptic('light');
                setMsg({
                  type: 'ok',
                  text: `Copied Client Ad Showcase link: ${url}`,
                });
              }}
              className="px-2 py-1 rounded-xl bg-[#0071e3]/10 text-[#0071e3] text-[10px] font-semibold inline-flex items-center space-x-1"
            >
              <Copy className="w-3 h-3" />
              <span>Copy Portfolio</span>
            </button>
            <a
              href="/showcase"
              target="_blank"
              rel="noreferrer"
              className="px-2 py-1 rounded-xl bg-black/5 dark:bg-white/10 text-[10px] font-semibold inline-flex items-center space-x-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>View</span>
            </a>
          </div>
        </div>

        <form onSubmit={handleCreateAd} className="apple-inset rounded-2xl p-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={adTitle}
              onChange={(e) => setAdTitle(e.target.value)}
              placeholder="Campaign Title (e.g. 30% OFF Protein)"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
            />
            <input
              type="text"
              value={adSponsor}
              onChange={(e) => setAdSponsor(e.target.value)}
              placeholder="Sponsor / Client (e.g. Ethio Fitness)"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
            />
          </div>
          <textarea
            rows={2}
            required
            value={adText}
            onChange={(e) => setAdText(e.target.value)}
            placeholder="Ad copy / offer message..."
            className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
          />
          <input
            type="url"
            value={adImageUrl}
            onChange={(e) => setAdImageUrl(e.target.value)}
            placeholder="Image URL or Google Drive link (Anyone with link)"
            className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="url"
              required
              value={adCtaUrl}
              onChange={(e) => setAdCtaUrl(e.target.value)}
              placeholder="CTA Link * (Required, https://...)"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
            />
            <input
              type="url"
              value={adContractUrl}
              onChange={(e) => setAdContractUrl(e.target.value)}
              placeholder="Contract Google Drive URL"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Starting Date</label>
              <input
                type="date"
                required
                value={adStartDate}
                onChange={(e) => setAdStartDate(e.target.value)}
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2 py-1.5 text-[11px] border border-black/10 dark:border-white/10"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Days Up</label>
              <input
                type="number"
                min={1}
                max={365}
                value={adDurationDays}
                onChange={(e) => setAdDurationDays(e.target.value)}
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 text-xs border border-black/10 dark:border-white/10"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Times / Day</label>
              <select
                value={adTimesPerDay}
                onChange={(e) => handleTimesPerDayChange(Number(e.target.value))}
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2 py-1.5 text-xs border border-black/10 dark:border-white/10"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}x / day
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dynamic Editable Daily Times in East African Standard Time (EAT / UTC+3) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">
              <span className="flex items-center space-x-1 font-medium">
                <Clock className="w-3 h-3 text-[#0071e3]" />
                <span>Daily Deploy Times (East African Time · Addis Ababa)</span>
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {adDailyTimes.map((timeVal, idx) => (
                <div key={idx} className="space-y-0.5">
                  <span className="block text-[9px] font-semibold text-[#86868b]">
                    Slot #{idx + 1}
                  </span>
                  <input
                    type="time"
                    required
                    value={timeVal}
                    onChange={(e) => handleTimeSlotEdit(idx, e.target.value)}
                    className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2 py-1.5 text-xs border border-black/10 dark:border-white/10"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2">
            <select
              value={adPlacement}
              onChange={(e) =>
                setAdPlacement(e.target.value as 'both' | 'webapp_banner' | 'telegram_broadcast')
              }
              className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-2 text-xs border border-black/10 dark:border-white/10"
            >
              <option value="both">Placement: WebApp Banner + Telegram Broadcast</option>
              <option value="webapp_banner">Placement: WebApp Banner Only</option>
              <option value="telegram_broadcast">Placement: Telegram Broadcast Only</option>
            </select>
          </div>

          <label className="flex items-center space-x-2 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] cursor-pointer">
            <input
              type="checkbox"
              checked={adShowcase}
              onChange={(e) => setAdShowcase(e.target.checked)}
              className="rounded accent-[#0071e3]"
            />
            <span>Include in Public Client Ad Showcase (/showcase)</span>
          </label>

          <label className="flex items-center space-x-2 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] cursor-pointer">
            <input
              type="checkbox"
              checked={adDeployNow}
              onChange={(e) => setAdDeployNow(e.target.checked)}
              className="rounded accent-[#0071e3]"
            />
            <span>Deploy first blast immediately now (+ keep scheduled EAT times)</span>
          </label>

          <button
            type="submit"
            disabled={busy || !adTitle.trim() || !adText.trim() || !adCtaUrl.trim()}
            className="w-full py-2.5 rounded-xl apple-button-primary text-xs font-semibold flex items-center justify-center space-x-1.5 disabled:opacity-50"
          >
            <Calendar className="w-4 h-4" />
            <span>{adDeployNow ? 'Create & Deploy Ad Now' : 'Schedule Ad (EAT)'}</span>
          </button>
        </form>

        <div className="space-y-2">
          {(data?.ads || []).map((ad) => (
            <div key={ad.id} className="apple-inset rounded-2xl p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                      {ad.title}
                    </span>
                    {ad.sponsorName && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#0071e3]/10 text-[#0071e3] font-semibold">
                        {ad.sponsorName}
                      </span>
                    )}
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        ad.status === 'Active'
                          ? 'bg-[#34c759]/15 text-[#34c759]'
                          : ad.status === 'Scheduled'
                            ? 'bg-amber-500/15 text-amber-500'
                            : 'bg-black/5 dark:bg-white/10 text-[#6e6e73]'
                      }`}
                    >
                      {ad.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] line-clamp-2 mt-0.5">
                    {ad.adText}
                  </p>
                </div>
                <div className="flex items-center space-x-1 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const r = await api.adminDeployAd(ad.id);
                        const errNote = r.lastError ? ` (Bot note: ${r.lastError})` : '';
                        setMsg({
                          type: r.lastError && r.sentCount === 0 ? 'err' : 'ok',
                          text: `Deployed "${ad.title}" (sent: ${r.sentCount}, skipped Premium: ${r.skippedPremiumCount})${errNote}`,
                        });
                        await load();
                      } catch (err: any) {
                        setMsg({ type: 'err', text: err.message });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    title="Deploy Now"
                    className="p-1.5 rounded-xl bg-[#0071e3]/10 text-[#0071e3]"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await api.adminUpdateAdStatus(
                          ad.id,
                          ad.status === 'Paused' ? 'Active' : 'Paused'
                        );
                        await load();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    title={ad.status === 'Paused' ? 'Resume' : 'Pause'}
                    className="p-1.5 rounded-xl bg-amber-500/10 text-amber-500"
                  >
                    {ad.status === 'Paused' ? (
                      <Play className="w-3.5 h-3.5" />
                    ) : (
                      <Pause className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await api.adminUpdateAdShowcase(ad.id, ad.showcase === false);
                        await load();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    title={ad.showcase !== false ? 'Visible in Client Showcase (click to hide)' : 'Hidden from Showcase (click to include)'}
                    className={`p-1.5 rounded-xl ${
                      ad.showcase !== false
                        ? 'bg-[#34c759]/15 text-[#34c759]'
                        : 'bg-black/5 dark:bg-white/10 text-[#86868b]'
                    }`}
                  >
                    {ad.showcase !== false ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await api.adminUpdateAdStatus(ad.id, 'Archived');
                        await load();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    title="Archive (keeps campaign in Notion & Portfolio)"
                    className="p-1.5 rounded-xl bg-black/5 dark:bg-white/10 text-[#6e6e73]"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await api.adminDeleteAd(ad.id);
                        await load();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    title="Delete Ad"
                    className="p-1.5 rounded-xl bg-rose-500/10 text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-[#86868b]">
                <span>
                  {ad.startDate} · {ad.durationDays}d · {ad.timesPerDay}x/day EAT [{ad.dailyTimes.join(', ')}] · {ad.sentSlots.length} sent · 👆 {ad.ctaClicks ?? 0} CTA taps
                </span>
                {ad.contractUrl && (
                  <a
                    href={ad.contractUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#0071e3] dark:text-[#2997ff] inline-flex items-center space-x-1 font-medium"
                  >
                    <span>Contract</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
              {ad.ctaClickedBySummary && (
                <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
                  CTA touched by: {ad.ctaClickedBySummary}
                </div>
              )}
            </div>
          ))}
          {data?.ads.length === 0 && (
            <p className="text-xs text-[#86868b] text-center py-2">No ad campaigns yet.</p>
          )}
        </div>
      </div>

      {/* Community Custom Foods Reference (Approve to Global Food Catalog) */}
      <div className="apple-glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <UtensilsCrossed className="w-4 h-4 text-[#34c759]" />
            <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Custom Foods Reference (Notion)
            </h3>
          </div>
          <span className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {data?.communityFoods?.filter((f) => f.status === 'Pending Review').length ?? 0} pending
          </span>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!cfName.trim()) return;
            setBusy(true);
            setMsg(null);
            try {
              const res = await api.adminCreatePublicFood({
                name: cfName.trim(),
                servingSize: parseFloat(cfSize) || 100,
                servingUnit: cfUnit.trim() || 'g',
                calories: parseFloat(cfCal) || 0,
                proteinG: parseFloat(cfPro) || 0,
                carbsG: parseFloat(cfCarb) || 0,
                fatG: parseFloat(cfFat) || 0,
              });
              triggerHaptic('success');
              setMsg({
                type: 'ok',
                text: `"${res.food.name}" added to Notion Custom Foods & published to all users!`,
              });
              setCfName('');
              setCfCal('');
              setCfPro('');
              setCfCarb('');
              setCfFat('');
              await load();
            } catch (err: any) {
              setMsg({ type: 'err', text: err.message });
            } finally {
              setBusy(false);
            }
          }}
          className="apple-inset rounded-2xl p-3 space-y-2"
        >
          <div className="text-[11px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
            Add Verified Food Directly to Public Catalog
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              required
              value={cfName}
              onChange={(e) => setCfName(e.target.value)}
              placeholder="Food name (e.g. Teff Injera)"
              className="col-span-2 bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 text-xs border border-black/10 dark:border-white/10"
            />
            <div className="flex space-x-1">
              <input
                type="number"
                value={cfSize}
                onChange={(e) => setCfSize(e.target.value)}
                placeholder="100"
                className="w-1/2 bg-white dark:bg-[#1c1c1e] rounded-xl px-2 py-1.5 text-xs border border-black/10 dark:border-white/10"
              />
              <input
                type="text"
                value={cfUnit}
                onChange={(e) => setCfUnit(e.target.value)}
                placeholder="g"
                className="w-1/2 bg-white dark:bg-[#1c1c1e] rounded-xl px-2 py-1.5 text-xs border border-black/10 dark:border-white/10"
              />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            <input
              type="number"
              required
              value={cfCal}
              onChange={(e) => setCfCal(e.target.value)}
              placeholder="kcal"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 text-xs border border-black/10 dark:border-white/10"
            />
            <input
              type="number"
              step="0.1"
              required
              value={cfPro}
              onChange={(e) => setCfPro(e.target.value)}
              placeholder="P (g)"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 text-xs border border-black/10 dark:border-white/10"
            />
            <input
              type="number"
              step="0.1"
              required
              value={cfCarb}
              onChange={(e) => setCfCarb(e.target.value)}
              placeholder="C (g)"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 text-xs border border-black/10 dark:border-white/10"
            />
            <input
              type="number"
              step="0.1"
              required
              value={cfFat}
              onChange={(e) => setCfFat(e.target.value)}
              placeholder="F (g)"
              className="bg-white dark:bg-[#1c1c1e] rounded-xl px-2.5 py-1.5 text-xs border border-black/10 dark:border-white/10"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !cfName.trim()}
            className="w-full py-2 rounded-xl apple-button-primary text-xs font-semibold flex items-center justify-center space-x-1 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save &amp; Publish Public Food</span>
          </button>
        </form>

        <div className="space-y-2">
          {(data?.communityFoods || []).map((cf) => (
            <div
              key={cf.id}
              className="apple-inset rounded-2xl p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                    {cf.name}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                      cf.status === 'Approved'
                        ? 'bg-[#34c759]/15 text-[#34c759]'
                        : cf.status === 'Rejected'
                          ? 'bg-rose-500/15 text-rose-500'
                          : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    {cf.status}
                  </span>
                </div>
                <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
                  {cf.servingSize} {cf.servingUnit} · {cf.calories} kcal · P {cf.proteinG}g · C{' '}
                  {cf.carbsG}g · F {cf.fatG}g · {cf.source || 'Custom Food'} · by{' '}
                  {cf.submittedByName}
                </div>
              </div>
              <div className="flex items-center space-x-1 shrink-0">
                {cf.status !== 'Approved' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await api.adminUpdateCommunityFood(cf.id, 'Approved');
                        triggerHaptic('success');
                        setMsg({
                          type: 'ok',
                          text: `Approved "${cf.name}" — now visible to all users in Fuel!`,
                        });
                        await load();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    title="Approve & Add to Public Food List"
                    className="p-1.5 rounded-xl bg-[#34c759]/15 text-[#34c759]"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                )}
                {cf.status !== 'Rejected' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await api.adminUpdateCommunityFood(cf.id, 'Rejected');
                        await load();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    title="Reject from public list"
                    className="p-1.5 rounded-xl bg-amber-500/15 text-amber-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await api.adminDeleteCommunityFood(cf.id);
                      await load();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  title="Delete"
                  className="p-1.5 rounded-xl bg-rose-500/10 text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
          {(!data?.communityFoods || data.communityFoods.length === 0) && (
            <p className="text-xs text-[#86868b] text-center py-2">
              User-created custom foods will appear here for review &amp; reference.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
