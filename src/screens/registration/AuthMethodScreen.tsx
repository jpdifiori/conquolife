import { useState, useCallback } from 'react';
import { BottomSheet, RegistrationBackground } from '../../components/BottomSheet';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { signInWithProvider } from '../../services/auth';
import './registration.css';

interface AuthMethodScreenProps {
  oauthError?: string;
  onSelectEmail: () => void;
  onLogin?: () => void;
  onBack: () => void;
}

export function AuthMethodScreen({
  oauthError,
  onSelectEmail,
  onLogin,
  onBack,
}: AuthMethodScreenProps) {
  const [loadingProvider, setLoadingProvider] = useState<'google' | 'apple' | null>(null);
  const [localError, setLocalError] = useState<string>('');

  const handleSocial = useCallback(async (provider: 'google' | 'apple') => {
    setLocalError('');
    setLoadingProvider(provider);
    const result = await signInWithProvider(provider, 'signup');
    if (!result.success) {
      setLoadingProvider(null);
      setLocalError(result.error || 'No se pudo conectar con el proveedor');
    }
  }, []);

  const displayError = localError || oauthError;

  return (
    <div className="reg-screen" id="auth-method-screen">
      <RegistrationBackground variant="hero" />

      <BottomSheet showHandle={true} size="short" onClose={onBack}>
        <div className="reg-icon-circle">
          <Icon name="user" size={26} color="#1A1A1A" />
        </div>

        <h1 className="reg-title">¿Cómo querés crear tu cuenta?</h1>

        {displayError && (
          <p className="oauth-error-msg" role="status">
            {displayError}
          </p>
        )}

        <div className="auth-methods">
          <Button
            onClick={() => handleSocial('google')}
            variant="social"
            icon="google"
            iconSize={18}
            disabled={loadingProvider !== null}
            id="btn-auth-google"
          >
            {loadingProvider === 'google' ? 'Conectando con Gmail...' : 'Continuar con Google'}
          </Button>

          <Button
            onClick={onSelectEmail}
            icon="email"
            iconSize={18}
            disabled={loadingProvider !== null}
            id="btn-auth-email"
          >
            Continuar con Email y código
          </Button>

          <Button
            onClick={() => handleSocial('apple')}
            variant="social"
            icon="apple"
            iconSize={18}
            disabled={loadingProvider !== null}
            id="btn-auth-apple"
          >
            {loadingProvider === 'apple' ? 'Conectando...' : 'Continuar con Apple'}
          </Button>
        </div>

        {onLogin && (
          <p className="terms-login-row">
            ¿Ya tenés cuenta?{' '}
            <button type="button" onClick={onLogin} className="terms-login-btn">
              Iniciar sesión
            </button>
          </p>
        )}
      </BottomSheet>
    </div>
  );
}
