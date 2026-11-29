import { InstallAppCta } from '../components/InstallAppBanner';
import './SplashScreen.css';

interface SplashScreenProps {
  onNext: () => void;
  onLogin?: () => void;
}

export function SplashScreen({ onNext, onLogin }: SplashScreenProps) {
  return (
    <div className="splash-screen" onClick={onNext} role="button" tabIndex={0}>
      <img
        src="/images/screen1-splash.png"
        alt="Conquo — Tu sistema de acción consciente"
        className="screen-bg-img"
        draggable={false}
      />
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
