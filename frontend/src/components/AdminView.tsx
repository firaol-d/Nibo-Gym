import { useEffect, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  Loader2,
  Megaphone,
  Pause,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Tag,
  Trash2,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../lib/api';
import { triggerHaptic } from '../lib/telegram';

export const AdminView: React.FC = () => {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Promo form state
  const [promoCode, setPromoCode] = useState('');
  const [promoEffect, setPromoEffect] = useState<'discount_pct' | 'free_days'>('discount_pct');
  const [promoValue, setPromoValue] = useState('50');
  const [promoTarget, setPromoTarget] = useState<'pro' | 'premium' | 'both'>('both');
  const [promoMaxUses, setPromoMaxUses] = useState('5');
  const [promoDays, setPromoDays] = useState('7');
  const [promoNotes, setPromoNotes] = useState('');
  const [promoBroadcastNow, setPromoBroadcastNow] = useState(true);

  // Ad form state
  const [adTitle, setAdTitle] = useState('');
  const [adText, setAdText] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adCtaUrl, setAdCtaUrl] = useState('');
  const [adContractUrl, setAdContractUrl] = useState('');
  const [adPlacement, setAdPlacement] = useState<'both' | 'webapp_banner' | 'telegram_broadcast'>('both');
  const [adScheduledAt, setAdScheduledAt] = useState('');
  const [adExpiresAt, setAdExpiresAt] = useState('');
  const [adDeployNow, setAdDeployNow] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.adminGetOverview();
      setData(res);
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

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
    if (!adTitle.trim() || !adText.trim()) return;
    setBusy(true);
    setMsg(null);
    triggerHaptic('medium');
    try {
      const res = await api.adminCreateAd({
        title: adTitle.trim(),
        adText: adText.trim(),
        imageUrl: adImageUrl.trim() || undefined,
        ctaUrl: adCtaUrl.trim() || undefined,
        contractUrl: adContractUrl.trim() || undefined,
        placement: adPlacement,
        scheduledAt: adScheduledAt ? new Date(adScheduledAt).toISOString() : undefined,
        expiresAt: adExpiresAt ? new Date(adExpiresAt).toISOString() : undefined,
        deployNow: adDeployNow,
      });
      triggerHaptic('success');
      setMsg({
        type: 'ok',
        text: adDeployNow
          ? `Ad "${res.ad.title}" deployed! (Telegram sent: ${res.sentCount ?? 0})`
          : `Ad "${res.ad.title}" scheduled in Notion!`,
      });
      setAdTitle('');
      setAdText('');
      setAdImageUrl('');
      setAdCtaUrl('');
      setAdContractUrl('');
      setAdScheduledAt('');
      setAdExpiresAt('');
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
          {(data?.promos || []).map((promo) => (
            <div
              key={promo.id}
              className="apple-inset rounded-2xl p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-extrabold tracking-wide text-[#0071e3] dark:text-[#2997ff]">
                    {promo.code}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 font-semibold">
                    {promo.effect === 'discount_pct'
                      ? `${promo.value}% OFF`
                      : `${promo.value}d FREE`}
                  </span>
                  <span className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {promo.currentUses}/{promo.maxUses} used
                  </span>
                </div>
                <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
                  Plan: {promo.targetPlan.toUpperCase()} · Exp {promo.expiresAt.slice(0, 10)}
                </div>
              </div>
              <div className="flex items-center space-x-1.5 shrink-0">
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
          ))}
          {data?.promos.length === 0 && (
            <p className="text-xs text-[#86868b] text-center py-2">No promo codes yet.</p>
          )}
        </div>
      </div>

      {/* Notion Ads & Sponsors Manager */}
      <div className="apple-glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Megaphone className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Ads & Sponsors (Notion Synced)
            </h3>
          </div>
          <span className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">
            Skipped for Premium
          </span>
        </div>

        <form onSubmit={handleCreateAd} className="apple-inset rounded-2xl p-3 space-y-2.5">
          <input
            type="text"
            required
            value={adTitle}
            onChange={(e) => setAdTitle(e.target.value)}
            placeholder="Campaign Title (e.g. Whey Protein Sponsor)"
            className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
          />
          <textarea
            rows={2}
            required
            value={adText}
            onChange={(e) => setAdText(e.target.value)}
            placeholder="Ad copy / offer text..."
            className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
          />
          <input
            type="url"
            value={adImageUrl}
            onChange={(e) => setAdImageUrl(e.target.value)}
            placeholder="Image URL or Google Drive share link"
            className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="url"
              value={adCtaUrl}
              onChange={(e) => setAdCtaUrl(e.target.value)}
              placeholder="CTA Link (optional)"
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
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Placement</label>
              <select
                value={adPlacement}
                onChange={(e) =>
                  setAdPlacement(e.target.value as 'both' | 'webapp_banner' | 'telegram_broadcast')
                }
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2 py-1.5 text-[11px] border border-black/10 dark:border-white/10"
              >
                <option value="both">Web + Bot</option>
                <option value="webapp_banner">Web Banner</option>
                <option value="telegram_broadcast">Bot Broadcast</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Schedule At</label>
              <input
                type="datetime-local"
                value={adScheduledAt}
                onChange={(e) => setAdScheduledAt(e.target.value)}
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2 py-1.5 text-[11px] border border-black/10 dark:border-white/10"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#6e6e73] mb-0.5">Expires At</label>
              <input
                type="datetime-local"
                value={adExpiresAt}
                onChange={(e) => setAdExpiresAt(e.target.value)}
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-2 py-1.5 text-[11px] border border-black/10 dark:border-white/10"
              />
            </div>
          </div>

          <label className="flex items-center space-x-2 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] cursor-pointer">
            <input
              type="checkbox"
              checked={adDeployNow}
              onChange={(e) => setAdDeployNow(e.target.checked)}
              className="rounded accent-[#0071e3]"
            />
            <span>Deploy immediately (otherwise auto-deploys at scheduled time)</span>
          </label>

          <button
            type="submit"
            disabled={busy || !adTitle.trim() || !adText.trim()}
            className="w-full py-2.5 rounded-xl apple-button-primary text-xs font-semibold flex items-center justify-center space-x-1.5 disabled:opacity-50"
          >
            <Calendar className="w-4 h-4" />
            <span>{adDeployNow ? 'Create & Deploy Ad Now' : 'Schedule Ad in Notion'}</span>
          </button>
        </form>

        <div className="space-y-2">
          {(data?.ads || []).map((ad) => (
            <div key={ad.id} className="apple-inset rounded-2xl p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                      {ad.title}
                    </span>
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
                        setMsg({
                          type: 'ok',
                          text: `Deployed "${ad.title}" (sent: ${r.sentCount}, skipped Premium: ${r.skippedPremiumCount}).`,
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

              <div className="flex items-center justify-between text-[10px] text-[#86868b]">
                <span>
                  {ad.placement} · {ad.scheduledAt.slice(0, 16).replace('T', ' ')}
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
            </div>
          ))}
          {data?.ads.length === 0 && (
            <p className="text-xs text-[#86868b] text-center py-2">No ad campaigns yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};
