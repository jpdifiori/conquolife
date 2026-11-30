/* ==========================================================================
   Centralized Device Identification, Validation & PWA Mobile Install Handler
   Single source of truth for device kind (PC/Desktop vs Mobile/Tablet), OS,
   standalone state, and mobile-only Web Install / beforeinstallprompt logic.
   ========================================================================== */

export type MobilePlatform = 'ios' | 'android' | 'desktop';
export type DeviceKind = 'desktop' | 'tablet' | 'mobile';
export type DeviceOS = 'windows' | 'macos' | 'linux' | 'chromeos' | 'ios' | 'android' | 'other';

export interface ClientDeviceInfo {
  kind: DeviceKind;
  os: DeviceOS;
  platform: MobilePlatform;
  isPC: boolean;
  isMobileOrTablet: boolean;
  isStandalone: boolean;
  label: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface NavigatorWithInstall extends Navigator {
  install?: () => Promise<void>;
  standalone?: boolean;
  userAgentData?: {
    mobile?: boolean;
    platform?: string;
  };
}

export interface PwaInstallSnapshot {
  device: ClientDeviceInfo;
  isStandalone: boolean;
  platform: MobilePlatform;
  canNativePrompt: boolean;
  shouldShowInstallCta: boolean;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | undefined;
let listenersInitialized = false;
const subscribers = new Set<() => void>();

function notifySubscribers(): void {
  syncDocumentDeviceAttributes();
  subscribers.forEach(cb => cb());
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

/**
 * Identifies and validates the exact client device & OS opening Conquo.
 * Guarantees PCs / Macs / Laptops (`kind: 'desktop'`, `isPC: true`) are never
 * misclassified as mobile devices even on touchscreen monitors or narrow windows.
 */
export function identifyClientDevice(): ClientDeviceInfo {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return {
      kind: 'desktop',
      os: 'other',
      platform: 'desktop',
      isPC: true,
      isMobileOrTablet: false,
      isStandalone: false,
      label: 'PC · Escritorio',
    };
  }

  const nav = navigator as NavigatorWithInstall;
  const ua = nav.userAgent || '';
  const uaPlatform = (nav.userAgentData?.platform || nav.platform || '').toLowerCase();
  const isStandalone = isRunningStandalone();

  // 1. iOS / iPadOS (including iPadOS 13+ reporting MacIntel with multi-touch)
  const isIPad =
    /iPad/i.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const isIPhoneOrIPod = /iPhone|iPod/i.test(ua);

  if (isIPad) {
    return {
      kind: 'tablet',
      os: 'ios',
      platform: 'ios',
      isPC: false,
      isMobileOrTablet: true,
      isStandalone,
      label: 'Tablet · iPad',
    };
  }

  if (isIPhoneOrIPod) {
    return {
      kind: 'mobile',
      os: 'ios',
      platform: 'ios',
      isPC: false,
      isMobileOrTablet: true,
      isStandalone,
      label: 'Celular · iPhone',
    };
  }

  // 2. Android Phones & Tablets
  if (/Android/i.test(ua) || uaPlatform.includes('android')) {
    const isPhone = /Mobile/i.test(ua) || nav.userAgentData?.mobile === true;
    return {
      kind: isPhone ? 'mobile' : 'tablet',
      os: 'android',
      platform: 'android',
      isPC: false,
      isMobileOrTablet: true,
      isStandalone,
      label: isPhone ? 'Celular · Android' : 'Tablet · Android',
    };
  }

  // 3. Explicit Desktop / PC Operating Systems (Windows, macOS, ChromeOS, Linux)
  if (/Windows NT|Win64|Win32/i.test(ua) || uaPlatform.includes('win')) {
    return {
      kind: 'desktop',
      os: 'windows',
      platform: 'desktop',
      isPC: true,
      isMobileOrTablet: false,
      isStandalone,
      label: 'PC · Windows',
    };
  }

  if (/Macintosh|Mac OS X/i.test(ua) || uaPlatform.includes('mac')) {
    return {
      kind: 'desktop',
      os: 'macos',
      platform: 'desktop',
      isPC: true,
      isMobileOrTablet: false,
      isStandalone,
      label: 'Mac · macOS',
    };
  }

  if (/CrOS/i.test(ua) || uaPlatform.includes('chrome os') || uaPlatform.includes('cros')) {
    return {
      kind: 'desktop',
      os: 'chromeos',
      platform: 'desktop',
      isPC: true,
      isMobileOrTablet: false,
      isStandalone,
      label: 'PC · ChromeOS',
    };
  }

  if (/Linux|X11/i.test(ua) || uaPlatform.includes('linux')) {
    return {
      kind: 'desktop',
      os: 'linux',
      platform: 'desktop',
      isPC: true,
      isMobileOrTablet: false,
      isStandalone,
      label: 'PC · Linux',
    };
  }

  // 4. Fallback for other mobile UAs or coarse-pointer touch-only devices
  const coarseTouchOnly = window.matchMedia('(pointer: coarse) and (hover: none)').matches;
  if (
    nav.userAgentData?.mobile === true ||
    /webOS|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua) ||
    coarseTouchOnly
  ) {
    return {
      kind: 'mobile',
      os: 'other',
      platform: 'android',
      isPC: false,
      isMobileOrTablet: true,
      isStandalone,
      label: 'Celular · Móvil',
    };
  }

  return {
    kind: 'desktop',
    os: 'other',
    platform: 'desktop',
    isPC: true,
    isMobileOrTablet: false,
    isStandalone,
    label: 'PC · Escritorio',
  };
}

export function detectMobilePlatform(): MobilePlatform {
  return identifyClientDevice().platform;
}

export function syncDocumentDeviceAttributes(): ClientDeviceInfo {
  const info = identifyClientDevice();
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.device = info.kind;
    document.documentElement.dataset.os = info.os;
    document.documentElement.dataset.standalone = String(info.isStandalone);
  }
  return info;
}

export function supportsNavigatorInstall(): boolean {
  if (typeof Navigator === 'undefined') return false;
  return typeof (Navigator.prototype as NavigatorWithInstall).install === 'function';
}

export function initPwaInstallListeners(): void {
  if (typeof window === 'undefined') return;
  syncDocumentDeviceAttributes();
  if (listenersInitialized) return;
  listenersInitialized = true;

  window.addEventListener('beforeinstallprompt', event => {
    const device = identifyClientDevice();
    // Never hijack or store mobile install prompt on PC / Desktop browsers
    if (device.isPC || !device.isMobileOrTablet) {
      return;
    }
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
  const device = identifyClientDevice();
  const canNativePrompt =
    device.isMobileOrTablet && (supportsNavigatorInstall() || Boolean(deferredInstallPrompt));
  const shouldShowInstallCta =
    !device.isStandalone && device.isMobileOrTablet && !device.isPC;

  return {
    device,
    isStandalone: device.isStandalone,
    platform: device.platform,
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
  const device = identifyClientDevice();
  if (device.isPC || !device.isMobileOrTablet) {
    return 'dismissed';
  }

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
