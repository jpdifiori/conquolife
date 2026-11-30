import { useEffect, useState } from 'react';
import { detectMobilePlatform } from './pwa-install';

export const DESKTOP_MIN_WIDTH = 900;
export const WIDE_COPILOT_MIN_WIDTH = 1240;

/**
 * Detects whether the user is accessing Conquo from a mobile/tablet touch device
 * (iOS, Android, Client Hints mobile, or coarse-pointer touch-only screen).
 * Reuses centralized `detectMobilePlatform()` from `pwa-install.ts`.
 */
export function isMobileOrTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  if (detectMobilePlatform() !== 'desktop') return true;
  return window.matchMedia('(pointer: coarse) and (hover: none)').matches;
}

/**
 * Automatic device & viewport layout detector:
 * - Mobile / Tablet devices ALWAYS receive the Mobile experience (even in landscape).
 * - Desktop / Laptop computers (`>= 900px`) automatically receive the full Desktop experience.
 */
export function useDesktopLayout() {
  const [state, setState] = useState(() => {
    if (typeof window === 'undefined') {
      return { isMobileDevice: false, isDesktop: false, isWideDesktop: false };
    }
    const mobileDevice = isMobileOrTouchDevice();
    const wideEnough = window.matchMedia(`(min-width: ${DESKTOP_MIN_WIDTH}px)`).matches;
    const wideCopilot = window.matchMedia(`(min-width: ${WIDE_COPILOT_MIN_WIDTH}px)`).matches;
    return {
      isMobileDevice: mobileDevice,
      isDesktop: !mobileDevice && wideEnough,
      isWideDesktop: !mobileDevice && wideCopilot,
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const desktopMedia = window.matchMedia(`(min-width: ${DESKTOP_MIN_WIDTH}px)`);
    const wideMedia = window.matchMedia(`(min-width: ${WIDE_COPILOT_MIN_WIDTH}px)`);
    const pointerMedia = window.matchMedia('(pointer: coarse) and (hover: none)');

    const sync = () => {
      const mobileDevice = isMobileOrTouchDevice();
      setState({
        isMobileDevice: mobileDevice,
        isDesktop: !mobileDevice && desktopMedia.matches,
        isWideDesktop: !mobileDevice && wideMedia.matches,
      });
    };
    sync();

    desktopMedia.addEventListener('change', sync);
    wideMedia.addEventListener('change', sync);
    pointerMedia.addEventListener('change', sync);
    return () => {
      desktopMedia.removeEventListener('change', sync);
      wideMedia.removeEventListener('change', sync);
      pointerMedia.removeEventListener('change', sync);
    };
  }, []);

  return state;
}
