import { InstallAppCta } from '../components/InstallAppBanner';
import './WelcomeScreen.css';

interface WelcomeScreenProps {
  onNext: () => void;
}

export function WelcomeScreen({ onNext }: WelcomeScreenProps) {
  return (
    <div className="welcome-screen" onClick={onNext} role="button" tabIndex={0}>
      <img
        src="/images/screen2-welcome.png"
        alt="Te damos la bienvenida a Conquo"
        className="screen-bg-img"
        draggable={false}
      />
      <InstallAppCta variant="splash" id="btn-install-app-welcome" />
    </div>
  );
}
