import { useCallback, useEffect, useState } from 'react';

export const DESKTOP_MIN_WIDTH = 960;
export const WIDE_COPILOT_MIN_WIDTH = 1260;

const MOBILE_PREVIEW_STORAGE_KEY = 'conquo_desktop_mobile_preview';

function readInitialMobilePreview(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('mobile') === '1') return true;
  if (params.get('desktop') === '1') return false;
  try {
    return window.sessionStorage.getItem(MOBILE_PREVIEW_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Centralized responsive viewport & layout controller.
 * - On real mobile/tablet viewports (`< 960px`), `isDesktop` is strictly `false` (100% original mobile UI).
 * - On desktop viewports (`>= 960px`), `isDesktop` is `true` unless the user toggles the optional
 *   `Vista Mobile` preview frame (`393×852`) to compare both layouts side-by-side.
 */
export function useDesktopLayout() {
  const [canUseDesktop, setCanUseDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia(`(min-width: ${DESKTOP_MIN_WIDTH}px)`).matches
      : false
  );
  const [isWideDesktop, setIsWideDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia(`(min-width: ${WIDE_COPILOT_MIN_WIDTH}px)`).matches
      : false
  );
  const [previewMobileFrame, setPreviewMobileFrame] = useState<boolean>(readInitialMobilePreview);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const desktopMedia = window.matchMedia(`(min-width: ${DESKTOP_MIN_WIDTH}px)`);
    const wideMedia = window.matchMedia(`(min-width: ${WIDE_COPILOT_MIN_WIDTH}px)`);

    const sync = () => {
      setCanUseDesktop(desktopMedia.matches);
      setIsWideDesktop(wideMedia.matches);
    };
    sync();

    desktopMedia.addEventListener('change', sync);
    wideMedia.addEventListener('change', sync);
    return () => {
      desktopMedia.removeEventListener('change', sync);
      wideMedia.removeEventListener('change', sync);
    };
  }, []);

  const toggleMobilePreview = useCallback(() => {
    setPreviewMobileFrame(prev => {
      const next = !prev;
      try {
        if (next) {
          window.sessionStorage.setItem(MOBILE_PREVIEW_STORAGE_KEY, '1');
        } else {
          window.sessionStorage.removeItem(MOBILE_PREVIEW_STORAGE_KEY);
        }
      } catch {
        // Ignore storage quota/privacy restrictions
      }
      return next;
    });
  }, []);

  return {
    canUseDesktop,
    isWideDesktop,
    previewMobileFrame,
    isDesktop: canUseDesktop && !previewMobileFrame,
    toggleMobilePreview,
  };
}
