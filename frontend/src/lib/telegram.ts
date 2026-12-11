export interface TelegramUser {
  id: number;
  firstName: string;
  lastName?: string;
  username?: string;
}

function isLocalDev(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.');
}

function extractUrlTelegramData(): { initData: string; user: TelegramUser | null } {
  if (typeof window === 'undefined') return { initData: '', user: null };
  let raw = '';

  if (window.location.hash) {
    const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
    raw = new URLSearchParams(hash).get('tgWebAppData') || '';
  }

  if (!raw && window.location.search) {
    raw = new URLSearchParams(window.location.search).get('tgWebAppData') || '';
  }

  if (!raw) return { initData: '', user: null };

  try {
    const userJson = new URLSearchParams(raw).get('user');
    if (userJson) {
      const u = JSON.parse(decodeURIComponent(userJson));
      return {
        initData: raw,
        user: {
          id: u.id,
          firstName: u.first_name || 'Athlete',
          lastName: u.last_name || undefined,
          username: u.username || undefined,
        },
      };
    }
  } catch {
    // Ignore parse error
  }

  return { initData: raw, user: null };
}

export function getTelegramInitData(): string {
  if (typeof window !== 'undefined') {
    const sdkRaw = (window as any).Telegram?.WebApp?.initData;
    if (sdkRaw && sdkRaw.length > 10) {
      try {
        sessionStorage.setItem('nibo_tg_init_data', sdkRaw);
      } catch {}
      return sdkRaw;
    }

    const { initData } = extractUrlTelegramData();
    if (initData && initData.length > 10) {
      try {
        sessionStorage.setItem('nibo_tg_init_data', initData);
      } catch {}
      return initData;
    }

    try {
      const cached = sessionStorage.getItem('nibo_tg_init_data');
      if (cached && cached.length > 10) return cached;
    } catch {}
  }

  if (isLocalDev()) {
    return 'local-dev-bypass';
  }

  return '';
}

export function getTelegramUser(): TelegramUser {
  if (typeof window !== 'undefined') {
    const u = (window as any).Telegram?.WebApp?.initDataUnsafe?.user;
    if (u && u.id) {
      return {
        id: u.id,
        firstName: u.first_name || 'Athlete',
        lastName: u.last_name || undefined,
        username: u.username || undefined,
      };
    }

    const { user } = extractUrlTelegramData();
    if (user && user.id) return user;
  }

  return {
    id: 1000001,
    firstName: 'Nibo',
    lastName: 'Athlete',
  };
}

export function triggerHaptic(type: 'light' | 'medium' | 'heavy' | 'success' | 'error' | 'warning') {
  if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.HapticFeedback) {
    const haptic = (window as any).Telegram.WebApp.HapticFeedback;
    try {
      if (type === 'success' || type === 'error' || type === 'warning') {
        haptic.notificationOccurred(type);
      } else {
        haptic.impactOccurred(type);
      }
    } catch {
      // ignore
    }
  }
}

export function expandTelegramViewport() {
  if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp) {
    try {
      (window as any).Telegram.WebApp.ready();
      (window as any).Telegram.WebApp.expand();
    } catch {
      // ignore
    }
  }
}

export function setTelegramClosingConfirmation(enabled: boolean) {
  if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp) {
    try {
      const webApp = (window as any).Telegram.WebApp;
      if (enabled) {
        webApp.enableClosingConfirmation?.();
      } else {
        webApp.disableClosingConfirmation?.();
      }
    } catch {
      // ignore
    }
  }
}

export function openTelegramInvoice(invoiceUrl: string, onPaid?: (status: string) => void) {
  const webApp = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : undefined;
  if (webApp?.openInvoice) {
    webApp.openInvoice(invoiceUrl, (status: string) => {
      onPaid?.(status);
    });
  } else {
    window.open(invoiceUrl, '_blank');
  }
}

export function isTelegramMiniApp(): boolean {
  if (typeof window === 'undefined') return false;
  const raw = (window as any).Telegram?.WebApp?.initData;
  return Boolean(typeof raw === 'string' && raw.length > 10);
}

export function openExternalLink(url: string) {
  const webApp = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : undefined;
  if (webApp?.openLink) {
    webApp.openLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function openTelegramDeepLink(url: string) {
  const webApp = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : undefined;
  if (webApp?.openTelegramLink && url.startsWith('https://t.me/')) {
    webApp.openTelegramLink(url);
  } else if (webApp?.openLink) {
    webApp.openLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function downloadTelegramFile(
  url: string,
  fileName: string
): Promise<boolean | null> {
  const webApp = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : undefined;
  if (typeof webApp?.downloadFile !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      webApp.downloadFile({ url, file_name: fileName }, (accepted: boolean) => {
        resolve(Boolean(accepted));
      });
    } catch {
      resolve(null);
    }
  });
}
