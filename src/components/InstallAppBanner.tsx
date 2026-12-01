import { useEffect, useRef, useState, useSyncExternalStore, useCallback } from 'react';
import {
  getPwaInstallSnapshot,
  subscribePwaInstallState,
  triggerPwaInstall,
  type PwaInstallSnapshot,
} from '../lib/pwa-install';
import './InstallAppBanner.css';

const SERVER_SNAPSHOT: PwaInstallSnapshot = {
  device: {
    kind: 'desktop',
    os: 'other',
    platform: 'desktop',
    isPC: true,
    isMobileOrTablet: false,
    isStandalone: false,
    label: 'PC · Escritorio',
  },
  isStandalone: false,
  platform: 'desktop',
  canNativePrompt: false,
  shouldShowInstallCta: false,
};

function getServerSnapshot(): PwaInstallSnapshot {
  return SERVER_SNAPSHOT;
}

// Cache snapshot reference for useSyncExternalStore stability
let cachedSnapshot: PwaInstallSnapshot = SERVER_SNAPSHOT;
function getStableClientSnapshot(): PwaInstallSnapshot {
  const next = getPwaInstallSnapshot();
  if (
    cachedSnapshot.device.kind === next.device.kind &&
    cachedSnapshot.device.os === next.device.os &&
    cachedSnapshot.isStandalone === next.isStandalone &&
    cachedSnapshot.platform === next.platform &&
    cachedSnapshot.canNativePrompt === next.canNativePrompt &&
    cachedSnapshot.shouldShowInstallCta === next.shouldShowInstallCta
  ) {
    return cachedSnapshot;
  }
  cachedSnapshot = next;
  return cachedSnapshot;
}

export interface InstallAppCtaProps {
  variant?: 'splash' | 'sheet' | 'profile';
  id?: string;
}

export function InstallAppCta({ variant = 'splash', id }: InstallAppCtaProps) {
  const snapshot = useSyncExternalStore(
    subscribePwaInstallState,
    getStableClientSnapshot,
    getServerSnapshot
  );

  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);

  // Light-dismiss pointer fallback for browsers without native <dialog closedby="any"> (e.g. iOS Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutsideRef.current = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutsideRef.current && isOutside(e)) {
        dialog.close();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [snapshot.shouldShowInstallCta]);

  const handleInstallClick = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (busy) return;

      // Use aria-disabled instead of disabled so activating the button never drops focus
      setBusy(true);
      const outcome = await triggerPwaInstall();
      setBusy(false);

      if (outcome === 'installed') {
        setStatusMessage('Conquo se instaló en tu celular.');
      } else if (outcome === 'dismissed') {
        setStatusMessage('Instalación cancelada.');
      } else if (outcome === 'show-guide') {
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) {
          dialog.returnValue = '';
          dialog.showModal();
        }
      } else {
        setStatusMessage('No se pudo iniciar la instalación automática.');
      }
    },
    [busy]
  );

  if (!snapshot.shouldShowInstallCta || snapshot.device.isPC || !snapshot.device.isMobileOrTablet) {
    return null;
  }

  const isIos = snapshot.platform === 'ios';

  return (
    <>
      {variant === 'profile' ? (
        <button
          type="button"
          id={id || 'btn-install-app-profile'}
          className="pwa-install-profile-row"
          aria-disabled={busy ? 'true' : undefined}
          onClick={handleInstallClick}
        >
          <span className="pwa-install-profile-row__left">
            <span className="pwa-install-profile-row__badge" aria-hidden="true">
              📲
            </span>
            <span className="pwa-install-profile-row__texts">
              <strong>Instalar en tu celular</strong>
              <span>Acceso rápido a pantalla completa</span>
            </span>
          </span>
          <span className="pwa-install-profile-row__cta">Instalar</span>
        </button>
      ) : (
        <button
          type="button"
          id={id || `btn-install-app-${variant}`}
          className={`pwa-install-pill pwa-install-pill--${variant}`}
          aria-disabled={busy ? 'true' : undefined}
          onClick={handleInstallClick}
        >
          <span className="pwa-install-pill__emoji" aria-hidden="true">
            📲
          </span>
          <span>Instalar en tu celular</span>
        </button>
      )}

      <p className="sr-only" role="status">
        {statusMessage}
      </p>

      {/* Native Modal Dialog (<dialog> + showModal(), no redundant role/aria-modal) */}
      <dialog
        ref={dialogRef}
        id={`pwa-install-guide-${variant}`}
        closedby="any"
        aria-labelledby={`pwa-guide-title-${variant}`}
        className="pwa-guide-dialog"
        onClick={e => e.stopPropagation()}
        onClose={() => {
          if (dialogRef.current) {
            dialogRef.current.returnValue = '';
          }
        }}
      >
        <div className="pwa-guide-card">
          <div className="pwa-guide-card__header">
            <img
              src="/images/icon-192.png?v=4"
              alt="Ícono de Conquo"
              width={52}
              height={52}
              className="pwa-guide-card__app-icon"
            />
            <div>
              <h1 id={`pwa-guide-title-${variant}`} className="pwa-guide-card__title">
                {isIos ? 'Instalá Conquo en tu iPhone' : 'Instalá Conquo en tu celular'}
              </h1>
              <p className="pwa-guide-card__subtitle">
                Sumala a tu inicio para abrirla en 1 toque y a pantalla completa.
              </p>
            </div>
          </div>

          {isIos ? (
            <ol className="pwa-guide-steps">
              <li className="pwa-guide-step">
                <span className="pwa-guide-step__num">1</span>
                <div className="pwa-guide-step__body">
                  <strong>
                    Tocá el botón Compartir{' '}
                    <span className="pwa-guide-inline-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                        <path
                          d="M12 3v12m0-12 4 4m-4-4-4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </strong>
                  <span>Está en la barra inferior o superior de Safari.</span>
                </div>
              </li>

              <li className="pwa-guide-step">
                <span className="pwa-guide-step__num">2</span>
                <div className="pwa-guide-step__body">
                  <strong>
                    Elegí «Agregar a inicio»{' '}
                    <span className="pwa-guide-inline-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                        <rect
                          x="3.5"
                          y="3.5"
                          width="17"
                          height="17"
                          rx="4"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                        <path
                          d="M12 8v8m-4-4h8"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                  </strong>
                  <span>Deslizá la lista de opciones hacia abajo hasta encontrarlo.</span>
                </div>
              </li>

              <li className="pwa-guide-step">
                <span className="pwa-guide-step__num">3</span>
                <div className="pwa-guide-step__body">
                  <strong>Tocá «Agregar» arriba a la derecha</strong>
                  <span>¡Listo! Ya tenés el ícono de Conquo junto a tus apps.</span>
                </div>
              </li>
            </ol>
          ) : (
            <ol className="pwa-guide-steps">
              <li className="pwa-guide-step">
                <span className="pwa-guide-step__num">1</span>
                <div className="pwa-guide-step__body">
                  <strong>Tocá el menú ⋮ del navegador</strong>
                  <span>Arriba a la derecha en Chrome (o abrí conquo.app en Chrome).</span>
                </div>
              </li>

              <li className="pwa-guide-step">
                <span className="pwa-guide-step__num">2</span>
                <div className="pwa-guide-step__body">
                  <strong>Elegí «Instalar aplicación»</strong>
                  <span>También puede figurar como «Agregar a la pantalla principal».</span>
                </div>
              </li>
            </ol>
          )}

          <form method="dialog" className="pwa-guide-card__footer">
            <button
              value="close"
              autoFocus
              className="pwa-guide-card__close-btn"
              id={`btn-close-pwa-guide-${variant}`}
            >
              Entendido
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
