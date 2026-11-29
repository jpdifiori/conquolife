import { useState, useCallback, useEffect } from 'react';
import { BottomSheet, RegistrationBackground } from '../../components/BottomSheet';
import { Button } from '../../components/Button';
import { TextInput } from '../../components/TextInput';
import { Icon } from '../../components/Icon';
import { ProgressBar } from '../../components/ProgressBar';
import { validatePassword } from '../../services/auth';
import './registration.css';

interface AccountDetailsScreenProps {
  isGoogleSignup?: boolean;
  googleEmail?: string;
  googleAvatarUrl?: string | null;
  initialFirstName?: string;
  initialLastName?: string;
  onNext: (data: { firstName: string; lastName: string; password: string }) => void;
  onBack: () => void;
}

export function AccountDetailsScreen({
  isGoogleSignup = false,
  googleEmail,
  googleAvatarUrl,
  initialFirstName = '',
  initialLastName = '',
  onNext,
  onBack,
}: AccountDetailsScreenProps) {
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (initialFirstName && !firstName) setFirstName(initialFirstName);
    if (initialLastName && !lastName) setLastName(initialLastName);
  }, [initialFirstName, initialLastName, firstName, lastName]);

  const pwValidation = validatePassword(password);
  const hasUpperAndLower = pwValidation.hasUppercase && pwValidation.hasLowercase;
  const passwordSatisfied = isGoogleSignup
    ? password.length === 0 || pwValidation.isValid
    : pwValidation.isValid;

  const canSubmit =
    firstName.trim().length > 0 &&
    lastName.trim().length > 0 &&
    passwordSatisfied;

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!canSubmit) return;
      onNext({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        password,
      });
    },
    [firstName, lastName, password, canSubmit, onNext]
  );

  return (
    <div className="reg-screen" id="account-details-screen">
      <RegistrationBackground variant="lavender" />

      <BottomSheet showHandle={true} size="tall" onBack={onBack}>
        <form className="reg-sheet-form" onSubmit={handleSubmit} method="POST" noValidate>
          <div className="reg-sheet-top">
            <ProgressBar value={50} />

            <h1 className="reg-title reg-title--spaced">
              {isGoogleSignup ? 'Confirmá tus datos de Gmail' : 'Tus datos y contraseña'}
            </h1>

            {isGoogleSignup && googleEmail ? (
              <div className="google-verified-banner" id="google-verified-banner">
                {googleAvatarUrl ? (
                  <img
                    src={googleAvatarUrl}
                    alt=""
                    className="google-verified-banner__avatar"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Icon name="google" size={18} />
                )}
                <div className="google-verified-banner__info">
                  <strong>Cuenta de Gmail verificada</strong>
                  <span>{googleEmail}</span>
                </div>
              </div>
            ) : (
              <p className="reg-subtitle">
                Completá tu nombre y creá la contraseña con la que<br />
                vas a iniciar sesión en Conquo.
              </p>
            )}

            <div className="reg-form">
              <TextInput
                label="Tu Nombre"
                placeholder="Nombre"
                value={firstName}
                onChange={setFirstName}
                icon="user"
                name="given-name"
                autoComplete="given-name"
                enterKeyHint="next"
                required
                autoFocus={!firstName}
                id="input-first-name"
              />

              <TextInput
                label="Tu Apellido"
                placeholder="Apellido"
                value={lastName}
                onChange={setLastName}
                icon="user"
                name="family-name"
                autoComplete="family-name"
                enterKeyHint="next"
                required
                id="input-last-name"
              />

              <TextInput
                label={isGoogleSignup ? 'Contraseña (opcional con Gmail)' : 'Contraseña'}
                placeholder={
                  isGoogleSignup
                    ? 'Opcional: creá una clave para entrar también con email'
                    : '••••••••'
                }
                value={password}
                onChange={setPassword}
                icon="lock"
                type="password"
                name="new-password"
                autoComplete="new-password"
                enterKeyHint="done"
                ariaDescribedBy="password-security-checklist"
                required={!isGoogleSignup}
                id="input-password"
              />

              {(!isGoogleSignup || password.length > 0) ? (
                <ul
                  id="password-security-checklist"
                  className="password-security-list"
                  aria-label="Requisitos de seguridad de la contraseña"
                >
                  <li
                    className={
                      pwValidation.hasMinLength
                        ? 'password-security-item password-security-item--ok'
                        : 'password-security-item'
                    }
                  >
                    <span aria-hidden="true">{pwValidation.hasMinLength ? '✓' : '○'}</span>
                    <span>8 caracteres como mínimo</span>
                  </li>
                  <li
                    className={
                      hasUpperAndLower
                        ? 'password-security-item password-security-item--ok'
                        : 'password-security-item'
                    }
                  >
                    <span aria-hidden="true">{hasUpperAndLower ? '✓' : '○'}</span>
                    <span>Al menos 1 mayúscula y 1 minúscula</span>
                  </li>
                  <li
                    className={
                      pwValidation.hasNumber
                        ? 'password-security-item password-security-item--ok'
                        : 'password-security-item'
                    }
                  >
                    <span aria-hidden="true">{pwValidation.hasNumber ? '✓' : '○'}</span>
                    <span>Al menos 1 número</span>
                  </li>
                </ul>
              ) : (
                <p id="password-security-checklist" className="password-helper-text">
                  Podés dejarlo vacío para ingresar con Google, o configurar una contraseña si también querés iniciar sesión con email y clave.
                </p>
              )}
            </div>
          </div>

          <div className="reg-actions">
            <Button
              type="submit"
              disabled={!canSubmit}
              icon="arrow-right"
              iconPosition="right"
              iconSize={18}
              id="btn-account-next"
            >
              Siguiente
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
