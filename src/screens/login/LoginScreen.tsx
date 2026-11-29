import { useState, useCallback, useEffect } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Button } from '../../components/Button';
import { TextInput } from '../../components/TextInput';
import { Icon } from '../../components/Icon';
import { InstallAppCta } from '../../components/InstallAppBanner';
import { runDirectionalViewTransition } from '../../lib/motion';
import {
  clearRememberedEmail,
  getRememberedEmail,
  isRememberEmailEnabled,
  isValidEmail,
  saveRememberedEmail,
  sendPasswordReset,
  signInWithEmailPassword,
  signInWithProvider,
} from '../../services/auth';
import type { ConquoUser } from '../../types/conquo';
import '../registration/registration.css';
import './LoginScreen.css';

interface LoginScreenProps {
  initialStep?: 'methods' | 'email-form';
  initialEmail?: string;
  justRegisteredMessage?: string;
  onClearJustRegistered?: () => void;
  onLoginSuccess: (user?: ConquoUser) => void;
  onRegister: () => void;
  onBack: () => void;
}

export function LoginScreen({
  initialStep = 'email-form',
  initialEmail,
  justRegisteredMessage,
  onClearJustRegistered,
  onLoginSuccess,
  onRegister,
  onBack,
}: LoginScreenProps) {
  const [step, setStep] = useState<'methods' | 'email-form'>(initialStep);
  const [email, setEmail] = useState<string>(() => initialEmail || getRememberedEmail());
  const [password, setPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState<boolean>(() =>
    initialEmail ? true : isRememberEmailEnabled()
  );
  const [hasSavedRemembered, setHasSavedRemembered] = useState<boolean>(
    () => Boolean(initialEmail || getRememberedEmail())
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  useEffect(() => {
    if (initialEmail) {
      setEmail(initialEmail);
      setRememberEmail(true);
      setHasSavedRemembered(true);
      setStep('email-form');
    }
  }, [initialEmail]);

  const canSubmit = isValidEmail(email) && password.length >= 6 && !loading;

  const handleToggleRemember = useCallback(
    (checked: boolean) => {
      setRememberEmail(checked);
      if (checked) {
        if (isValidEmail(email)) {
          saveRememberedEmail(email, true);
          setHasSavedRemembered(true);
        }
      } else {
        clearRememberedEmail();
        setHasSavedRemembered(false);
      }
    },
    [email]
  );

  const handleClearSavedEmail = useCallback(() => {
    clearRememberedEmail();
    setEmail('');
    setPassword('');
    setRememberEmail(false);
    setHasSavedRemembered(false);
    onClearJustRegistered?.();
    const emailEl = document.getElementById('input-login-email') as HTMLInputElement | null;
    emailEl?.focus();
  }, [onClearJustRegistered]);

  const handleLoginSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!canSubmit) return;

      setError('');
      setInfoMessage('');
      setLoading(true);

      const result = await signInWithEmailPassword(email, password);
      setLoading(false);

      if (!result.success) {
        setError(result.error || 'Email o contraseña incorrectos');
        return;
      }

      saveRememberedEmail(email, rememberEmail);
      onClearJustRegistered?.();
      onLoginSuccess(result.user);
    },
    [email, password, rememberEmail, canSubmit, onClearJustRegistered, onLoginSuccess]
  );

  const handleSocialLogin = useCallback(async (provider: 'google' | 'apple') => {
    setError('');
    setLoading(true);
    const res = await signInWithProvider(provider, 'login');
    if (!res.success) {
      setLoading(false);
      setError(res.error || 'No se pudo conectar');
    }
  }, []);

  const handleForgotPassword = useCallback(async () => {
    setError('');
    setInfoMessage('');
    const res = await sendPasswordReset(email);
    if (res.success) {
      setInfoMessage('Te enviamos un correo para restablecer tu contraseña.');
    } else {
      setError(res.error || 'Ingresá tu email arriba primero');
    }
  }, [email]);

  // Step 1 (Figma Flow 19): "¿Cómo te gustaría ingresar?" over Splash artwork
  if (step === 'methods') {
    return (
      <div className="reg-screen login-methods-screen" id="login-methods-screen">
        <div className="login-splash-bg" aria-hidden="true">
          <img src="/images/screen1-splash.png" alt="" className="screen-bg-img" draggable={false} />
        </div>

        <BottomSheet showHandle={true} size="short" onClose={onBack}>
          <div className="reg-icon-circle">
            <Icon name="user" size={26} color="#1A1A1A" />
          </div>

          <h1 className="reg-title">¿Cómo te gustaría ingresar?</h1>

          <div className="auth-methods">
            <Button
              onClick={() =>
                runDirectionalViewTransition(() => setStep('email-form'), 'sheet-forward')
              }
              icon="email"
              iconSize={18}
              id="btn-login-method-email"
            >
              Continuar con Email
            </Button>

            <Button
              onClick={() => handleSocialLogin('google')}
              variant="social"
              icon="google"
              iconSize={18}
              disabled={loading}
              id="btn-login-method-google"
            >
              Continuar con Google
            </Button>

            <Button
              onClick={() => handleSocialLogin('apple')}
              variant="social"
              icon="apple"
              iconSize={18}
              disabled={loading}
              id="btn-login-method-apple"
            >
              Continuar con Apple
            </Button>
          </div>

          <p className="login-switch-text">
            ¿No tenés cuenta?{' '}
            <button
              type="button"
              id="btn-go-register-methods"
              onClick={onRegister}
              className="login-inline-link"
            >
              Crear cuenta
            </button>
          </p>

          <InstallAppCta variant="sheet" id="btn-install-app-login" />
        </BottomSheet>
      </div>
    );
  }

  // Step 2 (Figma f19_login_04): Tall white sheet "Inicio de sesión" (Email + Password)
  return (
    <div className="reg-screen login-screen" id="login-screen">
      <div className="reg-bg reg-bg--lavender" aria-hidden="true" />

      <BottomSheet
        showHandle={true}
        size="tall"
        onBack={
          initialStep === 'methods'
            ? () => runDirectionalViewTransition(() => setStep('methods'), 'sheet-backward')
            : onBack
        }
      >
        <form className="reg-sheet-form" onSubmit={handleLoginSubmit} method="POST" noValidate>
          <div className="reg-sheet-top">
            <h1 className="reg-title reg-title--spaced">Inicio de sesión</h1>

            <p className="reg-subtitle">
              Ingresá tu email y tu contraseña<br />
              para entrar a tu espacio Conquo
            </p>

            {justRegisteredMessage && (
              <div className="login-created-banner" id="login-created-banner" role="status">
                <span>✓</span>
                <p>{justRegisteredMessage}</p>
              </div>
            )}

            <div className="reg-form">
              <TextInput
                label="Tu email"
                placeholder="nombre@correo.com"
                value={email}
                onChange={val => {
                  setEmail(val);
                  if (error) setError('');
                }}
                icon="email"
                type="email"
                name="email"
                inputMode="email"
                autoComplete="username"
                enterKeyHint="next"
                spellCheck={false}
                required
                autoFocus={!email}
                id="input-login-email"
              />

              <TextInput
                label="Contraseña"
                placeholder="••••••••"
                value={password}
                onChange={val => {
                  setPassword(val);
                  if (error) setError('');
                }}
                icon="lock"
                type="password"
                name="password"
                autoComplete="current-password"
                enterKeyHint="done"
                required
                autoFocus={Boolean(email)}
                error={error}
                id="input-login-password"
              />

              <div className="login-options-row">
                <div className="login-remember-group">
                  <label className="login-remember" htmlFor="checkbox-remember-email">
                    <input
                      id="checkbox-remember-email"
                      name="remember_email"
                      type="checkbox"
                      checked={rememberEmail}
                      onChange={e => handleToggleRemember(e.target.checked)}
                    />
                    <span>Recordar email</span>
                  </label>

                  {hasSavedRemembered && email && (
                    <button
                      type="button"
                      id="btn-clear-remembered-email"
                      className="login-clear-remember-btn"
                      onClick={handleClearSavedEmail}
                    >
                      Cambiar
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  className="login-forgot-btn"
                  onClick={handleForgotPassword}
                >
                  ¿Olvidó su contraseña?
                </button>
              </div>

              {infoMessage && (
                <p className="login-info-msg" role="status">
                  {infoMessage}
                </p>
              )}
            </div>
          </div>

          <div className="reg-actions">
            <Button
              type="submit"
              disabled={!canSubmit}
              className={loading ? 'btn--loading' : ''}
              id="btn-login-submit"
            >
              Iniciar sesión
            </Button>

            <Button
              type="button"
              variant="social"
              icon="google"
              iconSize={18}
              disabled={loading}
              onClick={() => handleSocialLogin('google')}
              id="btn-login-google"
            >
              Continuar con Google
            </Button>

            <p className="login-switch-text">
              ¿No tenés cuenta?{' '}
              <button
                type="button"
                id="btn-go-register"
                onClick={onRegister}
                className="login-inline-link"
              >
                Crear cuenta
              </button>
            </p>
          </div>
        </form>

        <InstallAppCta variant="sheet" id="btn-install-app-login" />
      </BottomSheet>
    </div>
  );
}
