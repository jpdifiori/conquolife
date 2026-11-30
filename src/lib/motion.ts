import { useCallback, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

export type NavDirection =
  | 'forward'
  | 'backward'
  | 'dissolve'
  | 'sheet-forward'
  | 'sheet-backward';

type ViewTransitionLike = {
  finished: Promise<void>;
  ready: Promise<void>;
  updateCallbackDone: Promise<void>;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (
    callbackOrOptions:
      | (() => void)
      | {
          update: () => void;
          types?: string[];
        }
  ) => ViewTransitionLike;
};

let cachedSupportsDisplayTransition: boolean | undefined;

/**
 * Reliably probes whether the current browser actually transitions discrete `display`
 * (guards against Firefox 129+ bug 1882408 where CSS.supports returns true without transitioning).
 */
export function canTransitionDisplay(): boolean {
  if (cachedSupportsDisplayTransition !== undefined) return cachedSupportsDisplayTransition;
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !window.CSS?.supports?.('transition-behavior', 'allow-discrete') ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  void getComputedStyle(probe).display;
  probe.style.display = 'none';
  cachedSupportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return cachedSupportsDisplayTransition;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/**
 * Runs a directional View Transition (`forward`, `backward`, `dissolve`, `sheet-forward`, `sheet-backward`)
 * with progressive-enhancement fallbacks for browsers without Active View Transition types or View Transitions.
 */
export function runDirectionalViewTransition(
  updateDOM: () => void,
  direction: NavDirection
): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    updateDOM();
    return;
  }

  const doc = document as DocumentWithViewTransition;
  if (!doc.startViewTransition) {
    document.documentElement.dataset.navFallback = direction;
    updateDOM();
    window.setTimeout(() => {
      if (document.documentElement.dataset.navFallback === direction) {
        delete document.documentElement.dataset.navFallback;
      }
    }, 360);
    return;
  }

  const syncUpdate = () => {
    flushSync(() => {
      updateDOM();
    });
  };

  try {
    const vt = doc.startViewTransition({
      update: syncUpdate,
      types: [direction],
    });
    vt.finished.catch(() => {});
  } catch {
    // Fallback for browsers supporting startViewTransition(fn) but not the options bag
    document.documentElement.dataset.vtType = direction;
    try {
      const vt = doc.startViewTransition(syncUpdate);
      vt.finished
        .catch(() => {})
        .finally(() => {
          delete document.documentElement.dataset.vtType;
        });
    } catch {
      delete document.documentElement.dataset.vtType;
      updateDOM();
    }
  }
}

/**
 * Triggers `[data-closing]` exit transitions on an element (and its subtree), waits for active
 * animations/transitions to settle (continuing immediately if `getAnimations()` is empty, e.g. under
 * `prefers-reduced-motion`), and then invokes `onDone`.
 */
export async function animateElementClose(
  el: HTMLElement | null,
  onDone: () => void,
  maxWaitMs = 340
): Promise<void> {
  if (!el || prefersReducedMotion()) {
    onDone();
    return;
  }

  el.setAttribute('data-closing', '');
  // Force style recalculation so CSS transitions/animations triggered by [data-closing] start now
  void el.offsetHeight;

  const animations = el.getAnimations({ subtree: true });
  if (animations.length > 0) {
    await Promise.race([
      Promise.allSettled(animations.map(anim => anim.finished)),
      new Promise(resolve => window.setTimeout(resolve, maxWaitMs)),
    ]);
  }

  if (el.hasAttribute('data-closing')) {
    el.removeAttribute('data-closing');
  }
  onDone();
}

/**
 * Reusable React hook for smooth sheet/modal exit animations before unmounting.
 */
export function useSheetExit(onClose: () => void) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    void animateElementClose(backdropRef.current, () => {
      closingRef.current = false;
      onClose();
    });
  }, [onClose]);

  return { backdropRef, requestClose };
}

/**
 * Safely scrolls a dedicated chat scrollport (`overflow-y: auto`) without ever calling
 * `Element.scrollIntoView()`, which can programmatically shift `overflow: hidden` ancestor
 * containers while sheet entrance animations (`@starting-style` `translate: 0 100%`) are running.
 */
export function scrollChatContainer(
  container: HTMLElement | null,
  position: 'top' | 'bottom',
  smooth = true
): void {
  if (!container) return;
  const behavior: ScrollBehavior = smooth && !prefersReducedMotion() ? 'smooth' : 'instant';
  const top = position === 'bottom' ? container.scrollHeight : 0;
  container.scrollTo({ top, behavior });
}

/**
 * Centralized hook for Conqui chat scrollports:
 * - Starts cleanly at `scrollTop = 0` when showing only the initial welcome prompt (`keepAtTop`),
 *   so the mascot hero + greeting + topic options are never cut off.
 * - Scrolls directly inside `streamRef` (never shifting ancestor sheets) on new turns.
 * - Keeps the latest turn visible when the mobile virtual keyboard shrinks `100dvh` (`ResizeObserver`).
 */
export function useChatStreamScroll(options: {
  hasContent: boolean;
  keepAtTop: boolean;
  depKey: string | number;
}) {
  const { hasContent, keepAtTop, depKey } = options;
  const chatStreamRef = useRef<HTMLDivElement>(null);
  const hydratedRef = useRef<boolean>(false);
  const keepAtTopRef = useRef<boolean>(keepAtTop);
  keepAtTopRef.current = keepAtTop;

  useEffect(() => {
    if (!hasContent) return;
    const el = chatStreamRef.current;
    if (!el) return;

    if (!hydratedRef.current) {
      hydratedRef.current = true;
      requestAnimationFrame(() => {
        scrollChatContainer(el, keepAtTop ? 'top' : 'bottom', false);
      });
      return;
    }

    if (!keepAtTop) {
      requestAnimationFrame(() => {
        scrollChatContainer(el, 'bottom', true);
      });
    }
  }, [hasContent, keepAtTop, depKey]);

  useEffect(() => {
    const el = chatStreamRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let prevHeight = el.clientHeight;
    const ro = new ResizeObserver(() => {
      const nextHeight = el.clientHeight;
      if (nextHeight === prevHeight) return;
      const heightShrank = nextHeight < prevHeight;
      prevHeight = nextHeight;
      const inputFocused = Boolean(
        document.activeElement &&
          (document.activeElement.tagName === 'INPUT' ||
            document.activeElement.tagName === 'TEXTAREA')
      );
      if (!keepAtTopRef.current || (heightShrank && inputFocused)) {
        scrollChatContainer(el, 'bottom', false);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return chatStreamRef;
}


export interface HorizontalCarouselOptions {
  itemCount: number;
  snapAlign?: 'center' | 'start';
  loop?: boolean;
}

/**
 * Centralized horizontal carousel controller supporting:
 * - Native touch momentum & CSS scroll-snap ("con el dedo")
 * - 1:1 desktop mouse grab-and-drag + flick velocity + snap-on-release ("con el mouse")
 * - Click-vs-drag suppression so dragging never triggers child card clicks
 * - rAF-throttled active marker tracking & `scrollend` (with debounced fallback) settled announcements
 */
export function useHorizontalCarousel({
  itemCount,
  snapAlign = 'center',
  loop = true,
}: HorizontalCarouselOptions) {
  const trackRef = useRef<HTMLDivElement>(null);
  const didDragRef = useRef(false);
  const pendingTargetRef = useRef<number | null>(null);
  const settledIndexRef = useRef<number>(0);
  const dragStateRef = useRef({
    pointerId: -1,
    isDown: false,
    isDragging: false,
    startIndex: 0,
    startX: 0,
    startScrollLeft: 0,
    lastX: 0,
    lastT: 0,
    velocityX: 0,
  });

  const getSlides = useCallback((): HTMLElement[] => {
    const track = trackRef.current;
    if (!track) return [];
    return Array.from(track.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement
    );
  }, []);

  const getSlideSnapLeft = useCallback(
    (slide: HTMLElement, track: HTMLElement): number => {
      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      if (snapAlign === 'start') {
        const padStart = parseFloat(getComputedStyle(track).paddingLeft || '0') || 0;
        return Math.min(maxScroll, Math.max(0, slide.offsetLeft - padStart));
      }
      const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
      const target = slideCenter - track.clientWidth / 2;
      return Math.min(maxScroll, Math.max(0, target));
    },
    [snapAlign]
  );

  const computeNearestIndex = useCallback((): number => {
    const track = trackRef.current;
    const slides = getSlides();
    if (!track || slides.length === 0) return 0;

    let bestIdx = 0;
    let bestDist = Infinity;
    const currentLeft = track.scrollLeft;

    slides.forEach((slide, idx) => {
      const snapLeft = getSlideSnapLeft(slide, track);
      const dist = Math.abs(snapLeft - currentLeft);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }, [getSlides, getSlideSnapLeft]);

  const scrollToSlide = useCallback(
    (targetIndex: number, onImmediateIndex?: (idx: number) => void) => {
      const track = trackRef.current;
      const slides = getSlides();
      if (!track || slides.length === 0) return;

      const count = slides.length;
      const normalized = loop
        ? ((targetIndex % count) + count) % count
        : Math.min(count - 1, Math.max(0, targetIndex));

      const targetSlide = slides[normalized];
      if (!targetSlide) return;

      const targetLeft = getSlideSnapLeft(targetSlide, track);
      pendingTargetRef.current = normalized;
      onImmediateIndex?.(normalized);

      track.scrollTo({
        left: targetLeft,
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
    },
    [getSlides, getSlideSnapLeft, loop]
  );

  const stepSlide = useCallback(
    (delta: -1 | 1, onImmediateIndex?: (idx: number) => void) => {
      const baseIndex =
        pendingTargetRef.current !== null ? pendingTargetRef.current : computeNearestIndex();
      scrollToSlide(baseIndex + delta, onImmediateIndex);
    },
    [computeNearestIndex, scrollToSlide]
  );

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    // Let touch & pen use 100% native browser swipe momentum & scroll-snap
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;

    pendingTargetRef.current = null;
    didDragRef.current = false;
    dragStateRef.current = {
      pointerId: e.pointerId,
      isDown: true,
      isDragging: false,
      startIndex: computeNearestIndex(),
      startX: e.clientX,
      startScrollLeft: track.scrollLeft,
      lastX: e.clientX,
      lastT: performance.now(),
      velocityX: 0,
    };
  }, [computeNearestIndex]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.isDown || e.pointerType !== 'mouse' || e.pointerId !== st.pointerId) return;
    const track = trackRef.current;
    if (!track) return;

    const dx = e.clientX - st.startX;
    if (!st.isDragging && Math.abs(dx) > 5) {
      st.isDragging = true;
      didDragRef.current = true;
      track.dataset.dragging = 'true';
      try {
        track.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unavailable
      }
    }

    if (!st.isDragging) return;

    e.preventDefault();
    const now = performance.now();
    const dt = Math.max(1, now - st.lastT);
    const instantVx = (e.clientX - st.lastX) / dt;
    st.velocityX = st.velocityX * 0.6 + instantVx * 0.4;
    st.lastX = e.clientX;
    st.lastT = now;

    track.scrollLeft = st.startScrollLeft - dx;
  }, []);

  const finishMouseDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, onImmediateIndex?: (idx: number) => void) => {
      const st = dragStateRef.current;
      if (!st.isDown || e.pointerType !== 'mouse') return;
      const track = trackRef.current;
      st.isDown = false;

      if (!st.isDragging || !track) return;
      st.isDragging = false;

      try {
        if (track.hasPointerCapture(e.pointerId)) {
          track.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }

      const nearest = computeNearestIndex();
      const totalDx = e.clientX - st.startX;
      let targetIdx = nearest;

      // Only apply flick advance when drag hasn't already crossed the midpoint to the next slide
      if (nearest === st.startIndex) {
        if ((st.velocityX < -0.22 || totalDx < -56) && st.startIndex < itemCount - 1) {
          targetIdx = st.startIndex + 1;
        } else if ((st.velocityX > 0.22 || totalDx > 56) && st.startIndex > 0) {
          targetIdx = st.startIndex - 1;
        }
      } else if (snapAlign === 'center') {
        // Match CSS scroll-snap-stop: always so one drag steps cleanly one category at a time
        targetIdx = Math.max(
          0,
          Math.min(itemCount - 1, st.startIndex + Math.sign(nearest - st.startIndex))
        );
      }

      delete track.dataset.dragging;
      scrollToSlide(targetIdx, onImmediateIndex);

      // Clear drag click-guard shortly after synthetic click window
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 120);
    },
    [computeNearestIndex, itemCount, scrollToSlide, snapAlign]
  );

  const onClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (didDragRef.current) {
      e.preventDefault();
      e.stopPropagation();
      didDragRef.current = false;
    }
  }, []);

  return {
    trackRef,
    pendingTargetRef,
    settledIndexRef,
    computeNearestIndex,
    scrollToSlide,
    stepSlide,
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onClickCapture,
    },
    finishMouseDrag,
  };
}
