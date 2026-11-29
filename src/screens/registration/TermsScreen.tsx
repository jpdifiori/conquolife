import { BottomSheet, RegistrationBackground } from '../../components/BottomSheet';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import './registration.css';

interface TermsScreenProps {
  onAccept: () => void;
  onLogin: () => void;
  onBack?: () => void;
}

export function TermsScreen({ onAccept, onLogin, onBack }: TermsScreenProps) {
  return (
    <div className="reg-screen" id="terms-screen">
      <RegistrationBackground variant="hero" />

      <BottomSheet showHandle={true} size="short" onClose={onBack}>
        <div className="reg-icon-circle">
          <Icon name="user" size={26} color="#1A1A1A" />
        </div>

        <h1 className="reg-title">Continua con una cuenta</h1>

        <p className="terms-text">
          Al pulsar &ldquo;Aceptar&rdquo;, confirmás tu acuerdo con nuestros{' '}
          <a href="#terms" onClick={e => e.preventDefault()}>Términos y Condiciones</a>. Podés
          consultar nuestra{' '}
          <a href="#privacy" onClick={e => e.preventDefault()}>Política de Privacidad</a>{' '}
          para conocer cómo tratamos tus datos personales.
        </p>

        <div className="reg-actions">
          <Button onClick={onAccept} id="btn-accept-terms">
            Aceptar y Continuar
          </Button>
          <p className="terms-login-row">
            ¿Ya tenés cuenta?{' '}
            <button type="button" onClick={onLogin} className="terms-login-btn" id="btn-go-login">
              Iniciá sesión
            </button>
          </p>
        </div>
      </BottomSheet>
    </div>
  );
}
