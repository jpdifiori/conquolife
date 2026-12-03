import { ConquoLogo } from '../components/ConquoLogo';
import { InstallAppCta } from '../components/InstallAppBanner';
import './SplashScreen.css';

interface SplashScreenProps {
  onNext: () => void;
  onLogin?: () => void;
}

const SPLASH_LOGO_PLACEMENT = {
  x: 200.5,
  y: 665.6,
  width: 776.7,
  height: 198.7,
} as const;

export function SplashScreen({ onNext, onLogin }: SplashScreenProps) {
  return (
    <div
      className="splash-screen"
      onClick={onNext}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onNext();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label="Conquo — Tu sistema de acción consciente"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1179 2556"
        preserveAspectRatio="xMidYMin slice"
        className="screen-bg-img splash-scene-svg"
        aria-hidden="true"
      >
        <image
          href="/images/screen1-splash.png"
          x="0"
          y="0"
          width="1179"
          height="2556"
          preserveAspectRatio="none"
        />
        {/* Cleanly mask the baked static wordmark inside the pure #FFFFFF diagonal brush stroke */}
        <rect x="190" y="656" width="798" height="216" rx="18" fill="#FFFFFF" />
        {/* Centralized animated Conquo wordmark locked to the exact 1179x2556 scene coordinates */}
        <ConquoLogo
          variant="primary"
          eyeAnimation="vivid"
          svgPlacement={SPLASH_LOGO_PLACEMENT}
        />
      </svg>

      {onLogin && (
        <button
          type="button"
          className="splash-login-pill"
          onClick={e => {
            e.stopPropagation();
            onLogin();
          }}
          id="btn-splash-login"
        >
          Iniciar sesión
        </button>
      )}
      <InstallAppCta variant="splash" id="btn-install-app-splash" />
    </div>
  );
}
