import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Link2,
  Loader2,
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
import {
  downloadTelegramFile,
  isTelegramMiniApp,
  openExternalLink,
  triggerHaptic,
} from '../lib/telegram';

interface ShareSnapshotModalProps {
  open: boolean;
  onClose: () => void;
  data: ShareCardData;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const ShareSnapshotModal: React.FC<ShareSnapshotModalProps> = ({
  open,
  onClose,
  data,
}) => {
  const [cardTheme, setCardTheme] = useState<ShareCardTheme>('midnight');
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [hostedUrls, setHostedUrls] = useState<{
    downloadUrl: string;
    sharePageUrl: string;
  } | null>(null);
  const [rendering, setRendering] = useState(false);
  const [busyAction, setBusyAction] = useState<'share' | 'save' | 'copy' | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setRendering(true);
    setHostedUrls(null);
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

  const fileName = `nibogym-snapshot-${new Date().toISOString().slice(0, 10)}.png`;

  const ensureHostedUrls = async () => {
    if (hostedUrls) return hostedUrls;
    const res = await api.hostSnapshot(imageDataUrl);
    const urls = { downloadUrl: res.downloadUrl, sharePageUrl: res.sharePageUrl };
    setHostedUrls(urls);
    return urls;
  };

  const triggerBrowserBlobDownload = async () => {
    const res = await fetch(imageDataUrl);
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
  };

  const tryNativeFileShare = async (): Promise<boolean> => {
    try {
      const file = await dataUrlToPngFile(imageDataUrl, fileName);
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'My NiboGym Daily Snapshot',
          text: shareText,
        });
        return true;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return true;
    }
    return false;
  };

  const handleShareToSocials = async () => {
    if (!imageDataUrl) return;
    setBusyAction('share');
    setNotice(null);
    triggerHaptic('medium');
    try {
      // 1. Trigger OS native share sheet directly if supported in current context
      const usedNative = await tryNativeFileShare();
      if (usedNative) return;

      // 2. Inside Telegram WebViews where file-share is blocked, open the hosted snapshot
      //    page in Chrome/Safari where "Share to My Socials" pops up the phone's full app sheet
      const urls = await ensureHostedUrls();
      openExternalLink(urls.sharePageUrl);
      setNotice({
        type: 'ok',
        text: 'Opened in your phone browser — tap "Share to My Socials" to pick any app!',
      });
    } catch (err: any) {
      triggerHaptic('error');
      setNotice({ type: 'err', text: err.message || 'Could not open share menu.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSave = async () => {
    if (!imageDataUrl) return;
    setBusyAction('save');
    setNotice(null);
    triggerHaptic('medium');
    try {
      if (isTelegramMiniApp()) {
        const urls = await ensureHostedUrls();
        const tgSaved = await downloadTelegramFile(urls.downloadUrl, fileName);
        if (tgSaved === true) {
          triggerHaptic('success');
          setNotice({ type: 'ok', text: 'Saved to your device Downloads!' });
          return;
        }
        if (tgSaved === false) {
          setNotice({ type: 'err', text: 'Download was cancelled.' });
          return;
        }

        openExternalLink(urls.downloadUrl);
        await api.shareSnapshotToTelegram({ imageDataUrl, caption: shareText }).catch(() => {});
        triggerHaptic('success');
        setNotice({
          type: 'ok',
          text: 'Opened download in browser & sent a copy to your Telegram chat!',
        });
        return;
      }

      await triggerBrowserBlobDownload();
      triggerHaptic('success');
      setNotice({ type: 'ok', text: `Downloaded ${fileName} to your Downloads folder.` });
    } catch (err: any) {
      triggerHaptic('error');
      setNotice({ type: 'err', text: err.message || 'Could not save snapshot.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyLink = async () => {
    if (!imageDataUrl) return;
    setBusyAction('copy');
    setNotice(null);
    try {
      const urls = await ensureHostedUrls().catch(() => null);
      const link = urls?.sharePageUrl || 'https://t.me/nibogymbot';
      const ok = await copyTextSafe(link);
      if (ok) {
        setCopied(true);
        triggerHaptic('success');
        setNotice({ type: 'ok', text: 'Snapshot link copied!' });
        setTimeout(() => setCopied(false), 2000);
      } else {
        setNotice({ type: 'err', text: 'Clipboard blocked. Use Save instead.' });
      }
    } finally {
      setBusyAction(null);
    }
  };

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

        {/* Primary Button: Share to my socials */}
        <button
          type="button"
          disabled={!imageDataUrl || Boolean(busyAction)}
          onClick={handleShareToSocials}
          className="w-full py-3 px-4 rounded-2xl apple-button-primary text-xs font-bold flex items-center justify-center space-x-2 apple-press shadow-md disabled:opacity-60"
        >
          {busyAction === 'share' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Share2 className="w-4 h-4" />
          )}
          <span>Share to my socials</span>
        </button>

        {/* Secondary Buttons: Save & Copy Link */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!imageDataUrl || Boolean(busyAction)}
            onClick={handleSave}
            className="py-2.5 px-3 rounded-xl apple-inset text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center space-x-1.5 apple-press disabled:opacity-60"
          >
            {busyAction === 'save' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4 text-[#0071e3]" />
            )}
            <span>Save</span>
          </button>

          <button
            type="button"
            disabled={!imageDataUrl || Boolean(busyAction)}
            onClick={handleCopyLink}
            className="py-2.5 px-3 rounded-xl apple-inset text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center space-x-1.5 apple-press disabled:opacity-60"
          >
            {copied ? (
              <Check className="w-4 h-4 text-[#34c759]" />
            ) : (
              <Link2 className="w-4 h-4 text-[#0071e3]" />
            )}
            <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
