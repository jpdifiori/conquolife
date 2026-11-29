import { useState, useCallback } from 'react';
import { BottomSheet, RegistrationBackground } from '../../components/BottomSheet';
import { Button } from '../../components/Button';
import { TextInput } from '../../components/TextInput';
import { sendVerificationCode, signInWithProvider, isValidEmail } from '../../services/auth';
import './registration.css';

interface EmailScreenProps {
  initialEmail?: string;
  onCodeSent: (email: string) => void;
  onGoToLogin: (prefillEmail?: string) => void;
  onBack: () => void;
}

export function EmailScreen({
  initialEmail = '',
  onCodeSent,
  onGoToLogin,
  onBack,
}: EmailScreenProps) {
  const [email, setEmail] = useState(initialEmail);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [accountExists, setAccountExists] = useState(false);

  const canSubmit = isValidEmail(email) && !loading && !googleLoading;

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!canSubmit) return;

      const normalized = email.trim().toLowerCase();
      setError('');
      setAccountExists(false);
      setLoading(true);
      const result = await sendVerificationCode(normalized);
      setLoading(false);

      if (result.success) {
        onCodeSent(normalized);
      } else {
        setAccountExists(Boolean(result.accountExists));
        setError(result.error || 'Error al enviar el código');
      }
    },
    [email, canSubmit, onCodeSent]
  );

  const handleGoogleSignup = useCallback(async () => {
    setError('');
    setGoogleLoading(true);
    const res = await signInWithProvider('google', 'signup');
    if (!res.success) {
      setGoogleLoading(false);
      setError(res.error || 'No se pudo conectar con tu cuenta de Gmail');
    }
  }, []);

  return (
    <div className="reg-screen" id="email-screen">
      <RegistrationBackground variant="lavender" />

      <BottomSheet showHandle={true} size="tall" onClose={onBack}>
        <form className="reg-sheet-form" onSubmit={handleSubmit} method="POST" noValidate>
          <div className="reg-sheet-top">
            <h1 className="reg-title reg-title--spaced">Creá tu cuenta segura</h1>

            <p className="reg-subtitle">
              Te enviaremos un <strong>código de seguridad de 6 dígitos</strong><br />
              a tu correo electrónico para verificar tu identidad,<br />
              o usá directamente tu cuenta de Gmail.
            </p>

            <div className="reg-form">
              <TextInput
                label="Tu email"
                placeholder="nombre@correo.com"
                value={email}
                onChange={val => {
                  setEmail(val);
                  if (error) setError('');
                  if (accountExists) setAccountExists(false);
                }}
                icon="email"
                type="email"
                name="email"
                inputMode="email"
                autoComplete="username"
                enterKeyHint="send"
                spellCheck={false}
                required
                autoFocus
                error={error}
                id="input-email"
              />

              {accountExists && (
                <button
                  type="button"
                  id="btn-existing-account-login"
                  className="reg-existing-account-btn"
                  onClick={() => onGoToLogin(email.trim().toLowerCase())}
                >
                  Ir a Iniciar sesión con este email →
                </button>
              )}

              <div className="oauth-or-divider" aria-hidden="true">
                <span />
                <small>o registrate rápido con</small>
                <span />
              </div>

              <Button
                type="button"
                variant="social"
                icon="google"
                iconSize={18}
                disabled={loading || googleLoading}
                onClick={handleGoogleSignup}
                id="btn-email-google-signup"
              >
                {googleLoading ? 'Conectando con Gmail...' : 'Usar mi cuenta de Gmail'}
              </Button>
            </div>
          </div>

          <div className="reg-actions">
            <Button
              type="submit"
              disabled={!canSubmit}
              className={loading ? 'btn--loading' : ''}
              id="btn-send-code"
            >
              Enviar código de verificación
            </Button>

            <p className="terms-login-row">
              ¿Ya tenés cuenta?{' '}
              <button
                type="button"
                className="terms-login-btn"
                onClick={() =>
                  onGoToLogin(isValidEmail(email) ? email.trim().toLowerCase() : undefined)
                }
              >
                Iniciar sesión
              </button>
            </p>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
