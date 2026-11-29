import { useEffect, useRef } from 'react';
import { Icon } from './Icon';
import './ToastRegion.css';

export interface ConquoToastItem {
  id: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastRegionProps {
  toasts: ConquoToastItem[];
  onDismiss: (id: string) => void;
}

function ToastCard({
  item,
  onDismiss,
  onManualCloseFocusNext,
}: {
  item: ConquoToastItem;
  onDismiss: (id: string) => void;
  onManualCloseFocusNext: (id: string) => void;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const focusInsideRef = useRef(false);

  useEffect(() => {
    const el = popoverRef.current as (HTMLDivElement & { showPopover?: () => void }) | null;
    if (el?.showPopover) {
      try {
        el.showPopover();
      } catch {
        // Already open or unsupported
      }
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (focusInsideRef.current) return;
      if (typeof document !== 'undefined' && document.querySelector('dialog[open]')) return;
      onDismiss(item.id);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [item.id, onDismiss]);

  return (
    <div
      ref={popoverRef}
      id={`toast-${item.id}`}
      className="conquo-toast"
      {...({ popover: 'manual' } as Record<string, string>)}
      onFocus={() => {
        focusInsideRef.current = true;
      }}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          focusInsideRef.current = false;
        }
      }}
    >
      <span className="conquo-toast__text">{item.message}</span>

      {item.actionLabel && item.onAction && (
        <button
          type="button"
          className="conquo-toast__action"
          onClick={() => {
            item.onAction?.();
            onManualCloseFocusNext(item.id);
          }}
        >
          {item.actionLabel}
        </button>
      )}

      <button
        type="button"
        className="conquo-toast__close"
        {...({
          popovertarget: `toast-${item.id}`,
          popovertargetaction: 'hide',
        } as Record<string, string>)}
        onClick={() => onManualCloseFocusNext(item.id)}
        aria-label="Cerrar notificación"
      >
        <Icon name="close" size={13} />
      </button>
    </div>
  );
}

/**
 * Accessible Top-Layer Toast Region (`popover="manual"` + pre-populated ARIA live fallback).
 * Suppresses rendering while a `<dialog>` modal is open so announcements aren't swallowed.
 */
export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const priorFocusRef = useRef<HTMLElement | null>(null);
  const latestToast = toasts[toasts.length - 1];

  useEffect(() => {
    if (toasts.length === 1 && typeof document !== 'undefined') {
      priorFocusRef.current = document.activeElement as HTMLElement | null;
    }
  }, [toasts.length]);

  useEffect(() => {
    if (!latestToast || typeof document === 'undefined') return;
    if (document.querySelector('dialog[open]')) return;

    const announceText = latestToast.actionLabel
      ? `${latestToast.message}. Acciones disponibles.`
      : latestToast.message;

    const docWithAriaNotify = document as Document & {
      ariaNotify?: (msg: string) => void;
    };
    if (typeof docWithAriaNotify.ariaNotify === 'function') {
      docWithAriaNotify.ariaNotify(announceText);
    }
  }, [latestToast]);

  const handleManualDismiss = (id: string) => {
    const idx = toasts.findIndex(t => t.id === id);
    const remaining = toasts.filter(t => t.id !== id);
    onDismiss(id);

    window.requestAnimationFrame(() => {
      if (remaining.length > 0) {
        const nextTarget = remaining[Math.min(idx, remaining.length - 1)];
        const nextBtn = regionRef.current?.querySelector<HTMLElement>(
          `#toast-${nextTarget.id} .conquo-toast__close`
        );
        nextBtn?.focus();
      } else if (priorFocusRef.current && document.contains(priorFocusRef.current)) {
        priorFocusRef.current.focus();
      }
    });
  };

  const modalOpen =
    typeof document !== 'undefined' && Boolean(document.querySelector('dialog[open]'));

  const liveAnnouncement =
    !modalOpen && latestToast
      ? latestToast.actionLabel
        ? `${latestToast.message}. Acciones disponibles.`
        : latestToast.message
      : '';

  return (
    <>
      {liveAnnouncement && <p className="sr-only">Avisos recientes de Conquo</p>}
      <div id="conquo-live-announcer" aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      <div
        ref={regionRef}
        role="region"
        aria-label="Notificaciones"
        className="conquo-toast-region"
      >
        {!modalOpen &&
          toasts.map(item => (
            <ToastCard
              key={item.id}
              item={item}
              onDismiss={onDismiss}
              onManualCloseFocusNext={handleManualDismiss}
            />
          ))}
      </div>
    </>
  );
}
