/* ==========================================================================
   Centralized PWA Mobile Installation State & Web Install / Prompt Handler
   Follows modern Web Install API + beforeinstallprompt + iOS standalone detection.
   ========================================================================== */

export type MobilePlatform = 'ios' | 'android' | 'desktop';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface NavigatorWithInstall extends Navigator {
  install?: () => Promise<void>;
  standalone?: boolean;
  userAgentData?: {
    mobile?: boolean;
  };
}

export interface PwaInstallSnapshot {
  isStandalone: boolean;
  platform: MobilePlatform;
  canNativePrompt: boolean;
  shouldShowInstallCta: boolean;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | undefined;
let listenersInitialized = false;
const subscribers = new Set<() => void>();

function notifySubscribers(): void {
  subscribers.forEach(cb => cb());
}

export function detectMobilePlatform(): MobilePlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const nav = navigator as NavigatorWithInstall;
  const ua = nav.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (nav.userAgentData?.mobile || /webOS|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as NavigatorWithInstall;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    nav.standalone === true
  );
}

export function supportsNavigatorInstall(): boolean {
  if (typeof Navigator === 'undefined') return false;
  return typeof (Navigator.prototype as NavigatorWithInstall).install === 'function';
}

export function initPwaInstallListeners(): void {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = undefined;
    notifySubscribers();
  });

  const media = window.matchMedia('(display-mode: standalone)');
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', notifySubscribers);
  }
}

export function getPwaInstallSnapshot(): PwaInstallSnapshot {
  const isStandalone = isRunningStandalone();
  const platform = detectMobilePlatform();
  const canNativePrompt = supportsNavigatorInstall() || Boolean(deferredInstallPrompt);
  const shouldShowInstallCta =
    !isStandalone && (canNativePrompt || platform === 'ios' || platform === 'android');

  return {
    isStandalone,
    platform,
    canNativePrompt,
    shouldShowInstallCta,
  };
}

export function subscribePwaInstallState(callback: () => void): () => void {
  initPwaInstallListeners();
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

export type TriggerInstallOutcome =
  | 'installed'
  | 'dismissed'
  | 'show-guide'
  | 'error';

/**
 * Must be called directly inside a user click handler to preserve transient activation.
 */
export async function triggerPwaInstall(): Promise<TriggerInstallOutcome> {
  const nav = navigator as NavigatorWithInstall;

  try {
    if (supportsNavigatorInstall() && typeof nav.install === 'function') {
      await nav.install();
      notifySubscribers();
      return 'installed';
    }

    if (deferredInstallPrompt) {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = undefined;
      notifySubscribers();

      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      notifySubscribers();
      return outcome === 'accepted' ? 'installed' : 'dismissed';
    }

    return 'show-guide';
  } catch (err) {
    const error = err as { name?: string };
    if (error?.name === 'AbortError') {
      return 'dismissed';
    }
    return 'error';
  }
}
