import { useEffect, useState } from 'react';
import { Check, Crown, Loader2, Sparkles, Star, Tag, Upload, X } from 'lucide-react';
import { api, type ProStatusResponse } from '../lib/api';
import { openTelegramInvoice, triggerHaptic } from '../lib/telegram';

interface ProUpgradeModalProps {
  open: boolean;
  onClose: () => void;
  onUnlocked: () => void;
}

const PRO_PERKS = [
  'Adaptive TDEE Calorie Coach calibrated to your weight trend',
  'Unlimited custom workout splits & multi-ingredient saved meals',
  '90-day analytics, 1RM strength curves & full muscle volume history',
  'In-workout Barbell Plate Calculator & Telegram /export reports',
];

export const ProUpgradeModal: React.FC<ProUpgradeModalProps> = ({ open, onClose, onUnlocked }) => {
  const [status, setStatus] = useState<ProStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [proofRef, setProofRef] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setMessage(null);
    api
      .getProStatus()
      .then((res) => setStatus(res))
      .catch((err) => setMessage({ type: 'err', text: err.message }))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const handleTelegramStars = async () => {
    setBusy(true);
    setMessage(null);
    triggerHaptic('medium');
    try {
      const res = await api.createStarsInvoice();
      openTelegramInvoice(res.invoiceUrl, (paymentStatus) => {
        if (paymentStatus === 'paid') {
          triggerHaptic('success');
          setMessage({ type: 'ok', text: 'NiboGym Pro activated! Refreshing...' });
          onUnlocked();
          setTimeout(onClose, 900);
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
      await api.redeemPromo(promoCode.trim());
      triggerHaptic('success');
      setMessage({ type: 'ok', text: 'Promo code accepted! NiboGym Pro unlocked.' });
      onUnlocked();
      setTimeout(onClose, 900);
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
        reference: proofRef.trim(),
        proofUrl: proofUrl.trim() || undefined,
      });
      triggerHaptic('success');
      setMessage({
        type: 'ok',
        text: `Proof submitted for review${res.adminsNotified > 0 ? ' (admin notified on Telegram)' : ''}.`,
      });
      setProofRef('');
      setProofUrl('');
    } catch (err: any) {
      triggerHaptic('error');
      setMessage({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3">
      <div className="w-full max-w-md apple-glass-card rounded-3xl p-5 max-h-[90vh] overflow-y-auto space-y-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-sm">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                NiboGym Pro
              </h2>
              <p className="text-xs text-[#6e6e73] dark:text-[#a1a1a6]">
                {status?.isPro
                  ? `Active until ${status.proExpiresAt?.slice(0, 10) || 'Lifetime'}`
                  : `${status?.starsPrice ?? 150} Telegram Stars / ${status?.durationDays ?? 30} days`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full apple-inset flex items-center justify-center text-[#6e6e73]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="w-5 h-5 animate-spin text-[#0071e3]" />
          </div>
        )}

        <div className="apple-inset rounded-2xl p-3.5 space-y-2.5">
          {PRO_PERKS.map((perk) => (
            <div key={perk} className="flex items-start space-x-2.5 text-xs">
              <span className="w-4 h-4 rounded-full bg-[#34c759]/15 text-[#34c759] flex items-center justify-center shrink-0 mt-0.5">
                <Check className="w-3 h-3" />
              </span>
              <span className="text-[#1d1d1f] dark:text-[#f5f5f7] leading-snug">{perk}</span>
            </div>
          ))}
        </div>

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

        {!status?.isPro && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleTelegramStars}
              className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#0071e3] to-[#5856d6] text-white font-semibold text-sm flex items-center justify-center space-x-2 apple-press shadow-md disabled:opacity-60"
            >
              <Star className="w-4 h-4 fill-current" />
              <span>Unlock with {status?.starsPrice ?? 150} Telegram Stars</span>
            </button>

            <form onSubmit={handlePromo} className="flex items-center space-x-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-[#86868b] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Promo code (e.g. NIBOPRO)"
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

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowManual((v) => !v)}
                className="text-[11px] font-medium text-[#0071e3] dark:text-[#2997ff] flex items-center space-x-1"
              >
                <Upload className="w-3 h-3" />
                <span>{showManual ? 'Hide manual transfer option' : 'Pay via Bank Transfer / Receipt Proof'}</span>
              </button>

              {showManual && (
                <form onSubmit={handleManualProof} className="mt-2.5 apple-inset rounded-2xl p-3 space-y-2">
                  {status?.manualInstructions && (
                    <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                      {status.manualInstructions}
                    </p>
                  )}
                  <input
                    type="text"
                    required
                    value={proofRef}
                    onChange={(e) => setProofRef(e.target.value)}
                    placeholder="Transfer reference / transaction ID"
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
                    Submit Proof for Approval
                  </button>
                </form>
              )}
            </div>
          </>
        )}

        {status?.isPro && (
          <div className="flex items-center justify-center space-x-1.5 text-xs text-[#34c759] font-semibold py-2">
            <Sparkles className="w-4 h-4" />
            <span>All NiboGym Pro features are unlocked</span>
          </div>
        )}
      </div>
    </div>
  );
};
