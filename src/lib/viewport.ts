import { useEffect, useState } from 'react';
import {
  identifyClientDevice,
  syncDocumentDeviceAttributes,
  type ClientDeviceInfo,
} from './pwa-install';

export const DESKTOP_MIN_WIDTH = 900;
export const WIDE_COPILOT_MIN_WIDTH = 1240;

/**
 * Detects whether the user is accessing Conquo from a mobile/tablet touch device.
 * Reuses centralized `identifyClientDevice()` from `pwa-install.ts`.
 */
export function isMobileOrTouchDevice(): boolean {
  return identifyClientDevice().isMobileOrTablet;
}

/**
 * Automatic device & viewport layout detector:
 * - Mobile / Tablet devices ALWAYS receive the Mobile experience (even in landscape).
 * - PC / Mac / Desktop computers (`>= 900px`) automatically receive the full Desktop experience,
 *   while preserving `device.isPC === true` even if the PC window is resized narrower.
 */
export function useDesktopLayout(): {
  device: ClientDeviceInfo;
  isMobileDevice: boolean;
  isDesktop: boolean;
  isWideDesktop: boolean;
} {
  const [state, setState] = useState(() => {
    const device = syncDocumentDeviceAttributes();
    if (typeof window === 'undefined') {
      return { device, isMobileDevice: false, isDesktop: false, isWideDesktop: false };
    }
    const mobileDevice = device.isMobileOrTablet;
    const wideEnough = window.matchMedia(`(min-width: ${DESKTOP_MIN_WIDTH}px)`).matches;
    const wideCopilot = window.matchMedia(`(min-width: ${WIDE_COPILOT_MIN_WIDTH}px)`).matches;
    return {
      device,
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
    const standaloneMedia = window.matchMedia('(display-mode: standalone)');

    const sync = () => {
      const device = syncDocumentDeviceAttributes();
      const mobileDevice = device.isMobileOrTablet;
      setState({
        device,
        isMobileDevice: mobileDevice,
        isDesktop: !mobileDevice && desktopMedia.matches,
        isWideDesktop: !mobileDevice && wideMedia.matches,
      });
    };
    sync();

    desktopMedia.addEventListener('change', sync);
    wideMedia.addEventListener('change', sync);
    pointerMedia.addEventListener('change', sync);
    standaloneMedia.addEventListener('change', sync);
    return () => {
      desktopMedia.removeEventListener('change', sync);
      wideMedia.removeEventListener('change', sync);
      pointerMedia.removeEventListener('change', sync);
      standaloneMedia.removeEventListener('change', sync);
    };
  }, []);

  return state;
}
