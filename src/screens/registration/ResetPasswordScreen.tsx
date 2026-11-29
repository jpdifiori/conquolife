import { useState, useCallback } from 'react';
import { BottomSheet, RegistrationBackground } from '../../components/BottomSheet';
import { Button } from '../../components/Button';
import { TextInput } from '../../components/TextInput';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { updateUserPassword, validatePassword } from '../../services/auth';
import './registration.css';

interface ResetPasswordScreenProps {
  onComplete: () => void;
  onBack: () => void;
}

export function ResetPasswordScreen({ onComplete, onBack }: ResetPasswordScreenProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  const pwdValidation = validatePassword(password);
  const passwordsMatch = password.length >= 8 && password === confirmPassword;
  const canSubmit = pwdValidation.isValid && passwordsMatch && !loading;

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!pwdValidation.isValid) {
        setError('La contraseña debe tener al menos 8 caracteres');
        return;
      }
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden');
        return;
      }
      if (loading) return;

      setError('');
      setLoading(true);
      const res = await updateUserPassword(password);
      setLoading(false);

      if (res.success) {
        setShowSuccessModal(true);
      } else {
        setError(res.error || 'No se pudo actualizar tu contraseña');
      }
    },
    [password, confirmPassword, pwdValidation.isValid, loading]
  );

  const handleModalClose = useCallback(() => {
    setShowSuccessModal(false);
    if (typeof window !== 'undefined' && window.location.search.includes('screen=reset-password')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    onComplete();
  }, [onComplete]);

  return (
    <div className="reg-screen" id="reset-password-screen">
      <RegistrationBackground variant="lavender" />

      <BottomSheet showHandle={true} size="tall" onBack={onBack}>
        <form className="reg-sheet-form" onSubmit={handleSubmit} noValidate>
          <div className="reg-sheet-top">
            <div className="reg-icon-circle reg-icon-circle--lime reg-icon-circle--lg">
              <Icon name="lock" size={28} color="#1A1A1A" />
            </div>

            <h1 className="reg-title">Nueva contraseña</h1>

            <p className="reg-subtitle">
              Elegí una nueva contraseña segura<br />
              para proteger tu cuenta Conquo.
            </p>

            <div className="reg-form">
              <TextInput
                id="input-reset-password"
                name="new-password"
                label="Nueva contraseña"
                type="password"
                placeholder="Mínimo 8 caracteres"
                value={password}
                onChange={val => {
                  setPassword(val);
                  if (error) setError('');
                }}
                icon="lock"
                autoComplete="new-password"
                helper="Debe tener al menos 8 caracteres"
                required
                autoFocus
              />

              <TextInput
                id="input-reset-password-confirm"
                name="confirm-password"
                label="Confirmar nueva contraseña"
                type="password"
                placeholder="Repetí tu nueva contraseña"
                value={confirmPassword}
                onChange={val => {
                  setConfirmPassword(val);
                  if (error) setError('');
                }}
                icon="lock"
                autoComplete="new-password"
                error={error}
                required
              />
            </div>
          </div>

          <div className="reg-actions">
            <Button
              type="submit"
              disabled={!canSubmit}
              className={loading ? 'btn--loading' : ''}
              id="btn-reset-password-submit"
            >
              Guardar contraseña
            </Button>
          </div>
        </form>
      </BottomSheet>

      {showSuccessModal && (
        <Modal
          title="Contraseña actualizada"
          message={
            <>
              Tu <strong>nueva contraseña</strong> fue<br />guardada correctamente
            </>
          }
          onClose={handleModalClose}
          icon="lock"
          autoCloseMs={2200}
        />
      )}
    </div>
  );
}
