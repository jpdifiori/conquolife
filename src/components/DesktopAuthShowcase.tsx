import { Icon } from './Icon';

interface DesktopAuthShowcaseProps {
  children: React.ReactNode;
  onGoLanding: () => void;
  onToggleMobilePreview: () => void;
}

export function DesktopAuthShowcase({
  children,
  onGoLanding,
  onToggleMobilePreview,
}: DesktopAuthShowcaseProps) {
  return (
    <div className="desktop-auth-layout">
      <aside className="desktop-auth-brand" aria-label="Presentación de Conquo">
        <div className="desktop-auth-brand__top">
          <button
            type="button"
            className="desktop-auth-brand__logo-btn"
            onClick={onGoLanding}
            title="Volver a la portada de Conquo"
          >
            <img src="/favicon.svg" alt="" className="desktop-auth-brand__logo" draggable={false} />
            <span className="desktop-auth-brand__wordmark">CONQUO</span>
          </button>

          <button
            type="button"
            className="desktop-viewport-switch desktop-viewport-switch--dark"
            onClick={onToggleMobilePreview}
            id="btn-switch-to-mobile-auth"
          >
            <span>📱 Vista Mobile</span>
          </button>
        </div>

        <div className="desktop-auth-brand__hero">
          <div className="desktop-auth-brand__conqui">
            <span className="desktop-auth-brand__symbols" aria-hidden="true">
              <span>!</span>
              <span>#</span>
              <span>?</span>
              <span>@</span>
              <span>*</span>
            </span>
            <div className="desktop-auth-brand__orb">
              <div className="desktop-auth-brand__orb-eye" />
            </div>
          </div>

          <span className="desktop-auth-brand__eyebrow">CONQUO WEB · HÁBITOS CONSCIENTES</span>

          <h2 className="desktop-auth-brand__headline">
            Transformá tus metas en <em>desafíos accionables</em> junto a Conqui IA.
          </h2>

          <p className="desktop-auth-brand__lead">
            Diseñá objetivos claros, seguí tu progreso semanal y conversá con Conqui en pantalla
            completa desde tu computadora o celular.
          </p>

          <div className="desktop-auth-brand__pillars">
            <div className="desktop-auth-pillar">
              <span className="desktop-auth-pillar__icon desktop-auth-pillar__icon--lime">
                <Icon name="heart" size={16} />
              </span>
              <div>
                <strong>Bienestar, Relaciones y Finanzas</strong>
                <span>Más todas las categorías personalizadas que quieras crear.</span>
              </div>
            </div>

            <div className="desktop-auth-pillar">
              <span className="desktop-auth-pillar__icon desktop-auth-pillar__icon--lilac">
                <Icon name="sparkle-star" size={16} />
              </span>
              <div>
                <strong>Conqui IA en panel lateral</strong>
                <span>Ordená ideas y ajustá tus desafíos mientras navegás tu tablero.</span>
              </div>
            </div>

            <div className="desktop-auth-pillar">
              <span className="desktop-auth-pillar__icon desktop-auth-pillar__icon--lime">
                <Icon name="pen-diary" size={16} />
              </span>
              <div>
                <strong>Mi Diario + Progreso gamificado</strong>
                <span>Notas guiadas, notas flash instantáneas, niveles y rachas sincronizadas.</span>
              </div>
            </div>
          </div>
        </div>

        <div className="desktop-auth-brand__footer">
          <span>Sincronización en tiempo real entre Desktop y Mobile</span>
        </div>
      </aside>

      <main className="desktop-auth-stage">{children}</main>
    </div>
  );
}
