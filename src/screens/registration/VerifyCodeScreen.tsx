import { useState, useCallback, useEffect, useRef } from 'react';
import { BottomSheet, RegistrationBackground } from '../../components/BottomSheet';
import { Button } from '../../components/Button';
import { TextInput } from '../../components/TextInput';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { sendVerificationCode, verifyCode } from '../../services/auth';
import './registration.css';

interface VerifyCodeScreenProps {
  email: string;
  onVerified: (signupToken: string) => void;
  onBack: () => void;
}

export function VerifyCodeScreen({ email, onVerified, onBack }: VerifyCodeScreenProps) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [verifiedSignupToken, setVerifiedSignupToken] = useState<string>('');
  const [showModal, setShowModal] = useState(false);
  const [resendCooldown, setResendCooldown] = useState<number>(60);
  const [resending, setResending] = useState<boolean>(false);
  const [resendNotice, setResendNotice] = useState<string>('');

  const formRef = useRef<HTMLFormElement>(null);
  const otpAbortRef = useRef<AbortController | null>(null);

  const stopOtpListener = useCallback(() => {
    if (otpAbortRef.current) {
      otpAbortRef.current.abort();
      otpAbortRef.current = null;
    }
  }, []);

  const startOtpListener = useCallback(() => {
    if (typeof window === 'undefined' || !('OTPCredential' in window)) return;
    stopOtpListener();
    const ac = new AbortController();
    otpAbortRef.current = ac;

    // Progressive enhancement WebOTP listener (mwg: sms-otp-form)
    (
      navigator.credentials as CredentialsContainer & {
        get: (opts: Record<string, unknown>) => Promise<{ code?: string } | null>;
      }
    )
      .get({
        otp: { transport: ['sms'] },
        signal: ac.signal,
      })
      .then(otp => {
        if (!otp?.code) return;
        setCode(otp.code.replace(/\D+/g, '').slice(0, 6));
        window.requestAnimationFrame(() => {
          formRef.current?.requestSubmit();
        });
      })
      .catch((err: { name?: string }) => {
        if (err?.name === 'AbortError') return;
      });
  }, [stopOtpListener]);

  useEffect(() => {
    startOtpListener();
    return () => stopOtpListener();
  }, [startOtpListener, stopOtpListener]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const canSubmit = code.length === 6 && !loading;

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      stopOtpListener();
      if (!canSubmit) return;

      setError('');
      setLoading(true);
      const result = await verifyCode(email, code);
      setLoading(false);

      if (result.success && result.signupToken) {
        setVerifiedSignupToken(result.signupToken);
        setShowModal(true);
      } else {
        setError(result.error || 'Código incorrecto');
      }
    },
    [code, email, canSubmit, stopOtpListener]
  );

  const handleResendCode = useCallback(async () => {
    if (resendCooldown > 0 || resending || !email) return;
    setResending(true);
    setError('');
    setResendNotice('');
    const res = await sendVerificationCode(email);
    setResending(false);
    if (res.success) {
      setCode('');
      setResendCooldown(60);
      setResendNotice('Enviamos un nuevo código de 6 dígitos a tu correo.');
      startOtpListener();
    } else {
      setError(res.error || 'No se pudo reenviar el código');
    }
  }, [resendCooldown, resending, email, startOtpListener]);

  const handleModalClose = useCallback(() => {
    setShowModal(false);
    onVerified(verifiedSignupToken);
  }, [onVerified, verifiedSignupToken]);

  return (
    <div className="reg-screen" id="verify-code-screen">
      <RegistrationBackground variant="lavender" />

      <BottomSheet showHandle={true} size="tall" onBack={onBack}>
        <form ref={formRef} className="reg-sheet-form" onSubmit={handleSubmit} method="POST" noValidate>
          <div className="reg-sheet-top">
            <div className="reg-icon-circle reg-icon-circle--lime reg-icon-circle--lg">
              <Icon name="email" size={28} color="#1A1A1A" />
            </div>

            <h1 className="reg-title">¡Revisá tu email!</h1>

            <p id="verify-code-hint" className="verify-help-text">
              Enviamos un código de seguridad de 6 dígitos a{' '}
              <strong>{email || 'tu correo'}</strong>. Revisá tu{' '}
              <strong>bandeja de entrada</strong> y la carpeta de{' '}
              <strong>correo no deseado</strong>.
            </p>

            <div className="reg-form">
              <TextInput
                label="Código de verificación (6 dígitos)"
                placeholder="000000"
                value={code}
                onChange={val => {
                  setCode(val.replace(/\D+/g, '').slice(0, 6));
                  if (error) setError('');
                }}
                icon="lock"
                type="text"
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                enterKeyHint="done"
                spellCheck={false}
                maxLength={6}
                ariaDescribedBy="verify-code-hint"
                inputClassName="text-input__input--otp"
                required
                autoFocus
                helper={resendNotice || undefined}
                error={error}
                id="input-verify-code"
              />

              <button
                type="button"
                id="btn-resend-otp"
                className="login-forgot-btn"
                disabled={resendCooldown > 0 || resending}
                onClick={handleResendCode}
              >
                {resending
                  ? 'Reenviando código...'
                  : resendCooldown > 0
                    ? `Reenviar código en ${resendCooldown}s`
                    : 'Reenviar código'}
              </button>
            </div>
          </div>

          <div className="reg-actions">
            <Button
              type="submit"
              disabled={!canSubmit}
              className={loading ? 'btn--loading' : ''}
              id="btn-verify-code"
            >
              Verificar código
            </Button>
          </div>
        </form>
      </BottomSheet>

      {showModal && (
        <Modal
          title="Email verificado"
          message={
            <>
              Tu <strong>email</strong> fue<br />verificado correctamente
            </>
          }
          onClose={handleModalClose}
          icon="email-verified"
          autoCloseMs={1800}
        />
      )}
    </div>
  );
}
