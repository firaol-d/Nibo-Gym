import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  Send,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  dataUrlToPngFile,
  renderShareSnapshotDataUrl,
  type ShareCardData,
  type ShareCardTheme,
} from '../lib/shareCard';
import { triggerHaptic } from '../lib/telegram';

interface ShareSnapshotModalProps {
  open: boolean;
  onClose: () => void;
  data: ShareCardData;
}

export const ShareSnapshotModal: React.FC<ShareSnapshotModalProps> = ({
  open,
  onClose,
  data,
}) => {
  const [cardTheme, setCardTheme] = useState<ShareCardTheme>('midnight');
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [sendingTelegram, setSendingTelegram] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setRendering(true);
    setNotice(null);
    renderShareSnapshotDataUrl(data, cardTheme)
      .then((url) => setImageDataUrl(url))
      .catch((err) => setNotice({ type: 'err', text: err.message }))
      .finally(() => setRendering(false));
  }, [open, cardTheme, data]);

  if (!open) return null;

  const calPct = Math.min(
    100,
    Math.round((data.caloriesConsumed / Math.max(1, data.caloriesTarget)) * 100)
  );
  const shareText =
    `🔥 ${data.streakDays > 0 ? `${data.streakDays}-Day Streak` : 'Showing up today'} on NiboGym!\n` +
    `⚡ Calories: ${data.caloriesConsumed}/${data.caloriesTarget} kcal (${calPct}%)\n` +
    `💪 Protein: ${Math.round(data.proteinG)}/${data.proteinTargetG}g · 💧 Water: ${data.waterMl}ml\n` +
    `🏋️ ${data.weeklyWorkouts} workouts this week · Tracked via @nibogymbot`;

  const handleNativeShare = async () => {
    if (!imageDataUrl) return;
    triggerHaptic('medium');
    try {
      const file = await dataUrlToPngFile(
        imageDataUrl,
        `nibogym-progress-${new Date().toISOString().slice(0, 10)}.png`
      );
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'My NiboGym Daily Snapshot',
          text: shareText,
        });
        setNotice({ type: 'ok', text: 'Shared!' });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: 'My NiboGym Daily Snapshot', text: shareText });
        return;
      }
      handleDownload();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        handleDownload();
      }
    }
  };

  const handleDownload = () => {
    if (!imageDataUrl) return;
    triggerHaptic('light');
    const a = document.createElement('a');
    a.href = imageDataUrl;
    a.download = `nibogym-snapshot-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setNotice({
      type: 'ok',
      text: 'Snapshot saved! Ready to post on Instagram, TikTok, WhatsApp, or Stories.',
    });
  };

  const handleSendToTelegram = async () => {
    if (!imageDataUrl) return;
    setSendingTelegram(true);
    setNotice(null);
    triggerHaptic('medium');
    try {
      await api.shareSnapshotToTelegram({ imageDataUrl, caption: shareText });
      triggerHaptic('success');
      setNotice({
        type: 'ok',
        text: 'Sent to your Telegram chat! Forward or post to Stories right from Telegram.',
      });
    } catch (err: any) {
      triggerHaptic('error');
      setNotice({ type: 'err', text: err.message });
    } finally {
      setSendingTelegram(false);
    }
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      triggerHaptic('light');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const encodedText = encodeURIComponent(shareText);
  const telegramShareUrl = `https://t.me/share/url?url=${encodeURIComponent('https://t.me/nibogymbot')}&text=${encodedText}`;
  const whatsappUrl = `https://wa.me/?text=${encodedText}`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md apple-glass-card rounded-3xl p-4 max-h-[92vh] overflow-y-auto space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-4 h-4 text-[#0071e3]" />
            <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Share Daily Snapshot
            </h3>
          </div>
          <div className="flex items-center space-x-2">
            <div className="apple-segmented flex items-center text-[10px]">
              <button
                type="button"
                onClick={() => setCardTheme('midnight')}
                className={`px-2.5 py-1 rounded-full font-semibold ${
                  cardTheme === 'midnight'
                    ? 'bg-white dark:bg-[#323236] text-[#1d1d1f] dark:text-white shadow-xs'
                    : 'text-[#6e6e73]'
                }`}
              >
                Onyx
              </button>
              <button
                type="button"
                onClick={() => setCardTheme('frost')}
                className={`px-2.5 py-1 rounded-full font-semibold ${
                  cardTheme === 'frost'
                    ? 'bg-white dark:bg-[#323236] text-[#1d1d1f] dark:text-white shadow-xs'
                    : 'text-[#6e6e73]'
                }`}
              >
                Frost
              </button>
            </div>
            <button
              type="button"
              aria-label="Close Share Snapshot"
              onClick={onClose}
              className="w-8 h-8 rounded-full apple-inset flex items-center justify-center text-[#6e6e73]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* High-res PNG Preview */}
        <div className="rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-black/5 aspect-[4/5] flex items-center justify-center">
          {rendering ? (
            <Loader2 className="w-6 h-6 animate-spin text-[#0071e3]" />
          ) : (
            imageDataUrl && (
              <img
                src={imageDataUrl}
                alt="NiboGym Daily Progress Snapshot"
                className="w-full h-full object-contain"
              />
            )
          )}
        </div>

        {notice && (
          <div
            className={`text-xs rounded-xl px-3 py-2 font-medium ${
              notice.type === 'ok'
                ? 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#34c759]'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Primary Share Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!imageDataUrl}
            onClick={handleNativeShare}
            className="py-2.5 px-3 rounded-xl apple-button-primary text-xs font-bold flex items-center justify-center space-x-1.5 apple-press"
          >
            <Share2 className="w-4 h-4" />
            <span>Share Image</span>
          </button>
          <button
            type="button"
            disabled={!imageDataUrl || sendingTelegram}
            onClick={handleSendToTelegram}
            className="py-2.5 px-3 rounded-xl bg-sky-500 text-white text-xs font-bold flex items-center justify-center space-x-1.5 apple-press disabled:opacity-60"
          >
            {sendingTelegram ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>Send to Telegram</span>
          </button>
        </div>

        {/* Secondary Social Links + Download + Copy */}
        <div className="grid grid-cols-5 gap-1.5 text-[10px] font-semibold">
          <button
            type="button"
            onClick={handleDownload}
            className="apple-inset rounded-xl py-2 flex flex-col items-center justify-center space-y-1 text-[#1d1d1f] dark:text-[#f5f5f7] apple-press"
          >
            <Download className="w-3.5 h-3.5 text-[#0071e3]" />
            <span>Save</span>
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="apple-inset rounded-xl py-2 flex flex-col items-center justify-center space-y-1 text-[#1d1d1f] dark:text-[#f5f5f7] apple-press"
          >
            <span className="text-sm leading-none">💬</span>
            <span>WhatsApp</span>
          </a>
          <a
            href={twitterUrl}
            target="_blank"
            rel="noreferrer"
            className="apple-inset rounded-xl py-2 flex flex-col items-center justify-center space-y-1 text-[#1d1d1f] dark:text-[#f5f5f7] apple-press"
          >
            <span className="text-sm leading-none">𝕏</span>
            <span>X</span>
          </a>
          <a
            href={telegramShareUrl}
            target="_blank"
            rel="noreferrer"
            className="apple-inset rounded-xl py-2 flex flex-col items-center justify-center space-y-1 text-[#1d1d1f] dark:text-[#f5f5f7] apple-press"
          >
            <span className="text-sm leading-none">✈️</span>
            <span>Telegram</span>
          </a>
          <button
            type="button"
            onClick={handleCopyCaption}
            className="apple-inset rounded-xl py-2 flex flex-col items-center justify-center space-y-1 text-[#1d1d1f] dark:text-[#f5f5f7] apple-press"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[#34c759]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#6e6e73]" />
            )}
            <span>{copied ? 'Copied' : 'Caption'}</span>
          </button>
        </div>

        <p className="text-[10px] text-center text-[#86868b]">
          For Instagram Stories, TikTok, or Facebook: tap <b>Share Image</b> or <b>Save</b>, then select from gallery.
        </p>
      </div>
    </div>
  );
};
