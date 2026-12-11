import { useEffect, useState } from 'react';
import {
  Check,
  Crown,
  Landmark,
  Loader2,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import {
  api,
  type PaidPlanTier,
  type ProStatusResponse,
  type VerifyEtProvider,
} from '../lib/api';
import { openTelegramInvoice, triggerHaptic } from '../lib/telegram';

interface ProUpgradeModalProps {
  open: boolean;
  onClose: () => void;
  onUnlocked: () => void;
  lockedMode?: boolean;
}

const VERIFY_ET_OPTIONS: Array<{ value: VerifyEtProvider; label: string }> = [
  { value: 'telebirr', label: 'Telebirr' },
  { value: 'cbe', label: 'Commercial Bank of Ethiopia (CBE)' },
  { value: 'cbe_birr', label: 'CBE Birr' },
  { value: 'dashen', label: 'Dashen Bank' },
  { value: 'boa', label: 'Bank of Abyssinia (BOA)' },
  { value: 'awash', label: 'Awash Bank' },
  { value: 'amole', label: 'Amole Wallet' },
  { value: 'other', label: 'Other Bank / Wallet' },
];

export const ProUpgradeModal: React.FC<ProUpgradeModalProps> = ({
  open,
  onClose,
  onUnlocked,
  lockedMode = false,
}) => {
  const [status, setStatus] = useState<ProStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<PaidPlanTier>('pro');
  const [provider, setProvider] = useState<VerifyEtProvider>('telebirr');
  const [verifyRef, setVerifyRef] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [proofRef, setProofRef] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = () => {
    setLoading(true);
    api
      .getProStatus()
      .then((res) => {
        setStatus(res);
        if (res.plan === 'pro' && res.isPro && !res.isPremium) {
          setSelectedPlan('premium');
        }
      })
      .catch((err) => setMessage({ type: 'err', text: err.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    loadStatus();
  }, [open]);

  // If a manual proof is pending, poll every 4s so admin Telegram approval immediately updates to PRO/PREMIUM
  useEffect(() => {
    if (!open || !status) return;
    const hasPending = status.payments.some((p) => p.status === 'pending');
    if (!hasPending || status.isPro) return;

    const timer = setInterval(async () => {
      try {
        const synced = await api.syncNotion();
        if (synced.isPro) {
          triggerHaptic('success');
          onUnlocked();
          loadStatus();
        }
      } catch {
        // ignore transient network check
      }
    }, 4000);

    return () => clearInterval(timer);
  }, [open, status]);

  if (!open) return null;

  const proEtb = status?.pricing?.proPriceEtb ?? 295;
  const premiumEtb = status?.pricing?.premiumPriceEtb ?? 350;
  const activePriceEtb = selectedPlan === 'premium' ? premiumEtb : proEtb;
  const activeStars =
    selectedPlan === 'premium'
      ? (status?.pricing?.premiumStarsPrice ?? 180)
      : (status?.pricing?.proStarsPrice ?? 150);
  const discountPct = status?.pricing?.activeDiscountPct;

  const alreadyAtSelectedTier =
    (selectedPlan === 'pro' && status?.isPro) ||
    (selectedPlan === 'premium' && status?.isPremium);

  const handleVerifyEt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyRef.trim()) return;
    setBusy(true);
    setMessage(null);
    triggerHaptic('medium');
    try {
      const res = await api.verifyWithVerifyEt({
        plan: selectedPlan,
        provider,
        referenceNumber: verifyRef.trim(),
      });
      triggerHaptic('success');
      setMessage({
        type: 'ok',
        text: `Verified! Your account is now ${selectedPlan.toUpperCase()} (${
          res.verification.sandboxMode ? 'Verify.et Sandbox' : 'Verify.et Live'
        }).`,
      });
      setVerifyRef('');
      onUnlocked();
      loadStatus();
      if (!lockedMode) setTimeout(onClose, 1100);
    } catch (err: any) {
      triggerHaptic('error');
      setMessage({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleTelegramStars = async () => {
    setBusy(true);
    setMessage(null);
    triggerHaptic('medium');
    try {
      const res = await api.createStarsInvoice(selectedPlan);
      openTelegramInvoice(res.invoiceUrl, (paymentStatus) => {
        if (paymentStatus === 'paid') {
          triggerHaptic('success');
          setMessage({
            type: 'ok',
            text: `NiboGym ${selectedPlan.toUpperCase()} activated immediately!`,
          });
          onUnlocked();
          if (!lockedMode) setTimeout(onClose, 900);
        }
      });
    } catch (err: any) {
      triggerHaptic('error');
      setMessage({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handlePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.redeemPromo(promoCode.trim(), selectedPlan);
      triggerHaptic('success');
      setMessage({
        type: 'ok',
        text: res.message || 'Promo code applied!',
      });
      setPromoCode('');
      onUnlocked();
      loadStatus();
      if (res.mode === 'activated' && !lockedMode) {
        setTimeout(onClose, 1000);
      }
    } catch (err: any) {
      triggerHaptic('error');
      setMessage({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleManualProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofRef.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.submitManualProof({
        plan: selectedPlan,
        reference: proofRef.trim(),
        proofUrl: proofUrl.trim() || undefined,
        amount: `${activePriceEtb} ETB`,
      });
      triggerHaptic('success');
      setMessage({
        type: 'ok',
        text: `Proof submitted for ${selectedPlan.toUpperCase()}${
          res.adminsNotified > 0 ? ' — admin notified. Status updates automatically once approved!' : '.'
        }`,
      });
      setProofRef('');
      setProofUrl('');
      loadStatus();
    } catch (err: any) {
      triggerHaptic('error');
      setMessage({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-3">
      <div className="w-full max-w-md apple-glass-card rounded-3xl p-5 max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-sm">
              {selectedPlan === 'premium' ? (
                <Sparkles className="w-5 h-5" />
              ) : (
                <Crown className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                NiboGym Membership
              </h2>
              <p className="text-xs text-[#6e6e73] dark:text-[#a1a1a6]">
                {status?.isPremium
                  ? `PREMIUM (Ad-Free) active until ${status.proExpiresAt?.slice(0, 10) || 'Lifetime'}`
                  : status?.isPro
                    ? `PRO active until ${status.proExpiresAt?.slice(0, 10) || 'Lifetime'}`
                    : status?.access?.trialActive
                      ? `Free Trial · ${status.access.trialDaysLeft} day(s) remaining`
                      : `3-day free trial ended · Choose a monthly plan`}
              </p>
            </div>
          </div>
          {!lockedMode && (
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full apple-inset flex items-center justify-center text-[#6e6e73]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {loading && (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="w-5 h-5 animate-spin text-[#0071e3]" />
          </div>
        )}

        {/* Two Plan Selector Cards */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setSelectedPlan('pro');
            }}
            className={`text-left rounded-2xl p-3 border transition-all apple-press ${
              selectedPlan === 'pro'
                ? 'border-[#0071e3] bg-[#0071e3]/10 ring-1 ring-[#0071e3]'
                : 'apple-inset border-black/10 dark:border-white/10'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center space-x-1">
                <Crown className="w-3.5 h-3.5 text-amber-500" />
                <span>PRO</span>
              </span>
              {selectedPlan === 'pro' && (
                <span className="w-4 h-4 rounded-full bg-[#0071e3] text-white flex items-center justify-center">
                  <Check className="w-2.5 h-2.5" />
                </span>
              )}
            </div>
            <div className="text-lg font-extrabold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {proEtb} <span className="text-[11px] font-semibold">ETB/mo</span>
            </div>
            <p className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5 leading-snug">
              All workouts, nutrition, PDF export & AI coach (with ads)
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setSelectedPlan('premium');
            }}
            className={`text-left rounded-2xl p-3 border transition-all apple-press ${
              selectedPlan === 'premium'
                ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500'
                : 'apple-inset border-black/10 dark:border-white/10'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center space-x-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>PREMIUM</span>
              </span>
              {selectedPlan === 'premium' && (
                <span className="w-4 h-4 rounded-full bg-amber-500 text-white flex items-center justify-center">
                  <Check className="w-2.5 h-2.5" />
                </span>
              )}
            </div>
            <div className="text-lg font-extrabold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {premiumEtb} <span className="text-[11px] font-semibold">ETB/mo</span>
            </div>
            <p className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5 leading-snug">
              Everything in Pro + 100% Ad-Free experience
            </p>
          </button>
        </div>

        {discountPct && (
          <div className="rounded-xl bg-[#34c759]/15 text-[#248a3d] dark:text-[#34c759] px-3 py-2 text-xs font-semibold flex items-center justify-between">
            <span>
              Promo {status?.pricing?.activePromoCode} active: {discountPct}% OFF applied!
            </span>
            <span>{activePriceEtb} ETB</span>
          </div>
        )}

        {message && (
          <div
            className={`text-xs rounded-xl px-3 py-2 font-medium ${
              message.type === 'ok'
                ? 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#34c759]'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
            }`}
          >
            {message.text}
          </div>
        )}

        {!alreadyAtSelectedTier && (
          <>
            {/* Verify.et Instant Bank / Telebirr Verification */}
            <form onSubmit={handleVerifyEt} className="apple-inset rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center space-x-1.5">
                  <Landmark className="w-3.5 h-3.5 text-[#0071e3]" />
                  <span>Pay & Verify Instantly (Verify.et)</span>
                </span>
                <span className="text-[11px] font-bold text-[#0071e3] dark:text-[#2997ff]">
                  {activePriceEtb} ETB
                </span>
              </div>
              {status?.manualInstructions && (
                <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] leading-snug">
                  {status.manualInstructions}
                </p>
              )}
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as VerifyEtProvider)}
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] border border-black/10 dark:border-white/10"
              >
                {VERIFY_ET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={verifyRef}
                onChange={(e) => setVerifyRef(e.target.value)}
                placeholder="Transaction Reference (e.g. FT2501... / Telebirr ID)"
                className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] border border-black/10 dark:border-white/10"
              />
              <button
                type="submit"
                disabled={busy || !verifyRef.trim()}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#0071e3] to-[#34c759] text-white font-semibold text-xs flex items-center justify-center space-x-1.5 apple-press shadow-sm disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  Verify {activePriceEtb} ETB & Activate {selectedPlan.toUpperCase()}
                </span>
              </button>
            </form>

            {/* Promo Code Input */}
            <form onSubmit={handlePromo} className="flex items-center space-x-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-[#86868b] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Promo code (e.g. NIBO50)"
                  className="w-full apple-inset rounded-xl pl-8 pr-3 py-2 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] focus:outline-none focus:ring-2 focus:ring-[#0071e3]"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !promoCode.trim()}
                className="px-3.5 py-2 rounded-xl apple-button-primary text-xs font-semibold disabled:opacity-50"
              >
                Apply
              </button>
            </form>

            {/* Telegram Stars Checkout */}
            <button
              type="button"
              disabled={busy}
              onClick={handleTelegramStars}
              className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-[#5856d6] to-[#0071e3] text-white font-semibold text-xs flex items-center justify-center space-x-2 apple-press shadow-sm disabled:opacity-60"
            >
              <Star className="w-4 h-4 fill-current" />
              <span>
                Pay with {activeStars} Telegram Stars ({selectedPlan.toUpperCase()})
              </span>
            </button>

            {/* Manual Receipt Fallback */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowManual((v) => !v)}
                className="text-[11px] font-medium text-[#0071e3] dark:text-[#2997ff] flex items-center space-x-1"
              >
                <Upload className="w-3 h-3" />
                <span>
                  {showManual
                    ? 'Hide manual receipt upload'
                    : 'Or submit receipt proof for admin review'}
                </span>
              </button>

              {showManual && (
                <form onSubmit={handleManualProof} className="mt-2.5 apple-inset rounded-2xl p-3 space-y-2">
                  <input
                    type="text"
                    required
                    value={proofRef}
                    onChange={(e) => setProofRef(e.target.value)}
                    placeholder="Transfer reference / notes"
                    className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
                  />
                  <input
                    type="url"
                    value={proofUrl}
                    onChange={(e) => setProofUrl(e.target.value)}
                    placeholder="Receipt link (optional)"
                    className="w-full bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-2 text-xs border border-black/10 dark:border-white/10"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 rounded-xl apple-button-primary text-xs font-semibold"
                  >
                    Submit Proof for {selectedPlan.toUpperCase()}
                  </button>
                </form>
              )}
            </div>
          </>
        )}

        {alreadyAtSelectedTier && (
          <div className="flex items-center justify-center space-x-1.5 text-xs text-[#34c759] font-semibold py-2">
            <Sparkles className="w-4 h-4" />
            <span>
              Your {selectedPlan.toUpperCase()} membership is active now!
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
