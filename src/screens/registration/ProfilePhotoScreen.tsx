import { useState, useCallback, useRef } from 'react';
import { BottomSheet, RegistrationBackground } from '../../components/BottomSheet';
import { Button } from '../../components/Button';
import { ProgressBar } from '../../components/ProgressBar';
import { Modal } from '../../components/Modal';
import { Icon } from '../../components/Icon';
import { compressImageToWebP, uploadCompressedAvatar } from '../../lib/media';
import { supabase } from '../../lib/supabase';
import { completeGoogleAccountCreation, createAccount } from '../../services/auth';
import type { ConquoUser } from '../../types/conquo';
import './registration.css';

interface ProfilePhotoScreenProps {
  isGoogleSignup?: boolean;
  initialPhotoUrl?: string | null;
  email: string;
  signupToken: string;
  firstName: string;
  lastName: string;
  password: string;
  onAccountCreated: (verifiedEmail: string, googleUser?: ConquoUser) => void;
  onBack: () => void;
}

export function ProfilePhotoScreen({
  isGoogleSignup = false,
  initialPhotoUrl = null,
  email,
  signupToken,
  firstName,
  lastName,
  password,
  onAccountCreated,
  onBack,
}: ProfilePhotoScreenProps) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(initialPhotoUrl);
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [createdGoogleUser, setCreatedGoogleUser] = useState<ConquoUser | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPickedFile(file);
    try {
      const { dataUrl } = await compressImageToWebP(file, {
        maxDimension: 256,
        squareCrop: true,
        quality: 0.84,
      });
      setPhotoUrl(dataUrl);
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') setPhotoUrl(reader.result);
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const handleOpenPicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleToggleSamplePhoto = useCallback(() => {
    setPickedFile(null);
    setPhotoUrl(prev => (prev ? null : initialPhotoUrl || '/images/avatar-nuria.jpg'));
  }, [initialPhotoUrl]);

  const submitAccount = useCallback(
    async (finalAvatar?: string | null) => {
      setLoading(true);
      setErrorMsg('');

      if (isGoogleSignup) {
        let resolvedAvatar = finalAvatar || null;
        if (pickedFile && resolvedAvatar) {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.user?.id) {
            resolvedAvatar = await uploadCompressedAvatar(session.user.id, pickedFile);
          }
        }

        const googleRes = await completeGoogleAccountCreation({
          firstName,
          lastName,
          password: password || undefined,
          avatarUrl: resolvedAvatar,
        });

        setLoading(false);

        if (googleRes.success && googleRes.user) {
          if (finalAvatar === undefined) setPhotoUrl(null);
          setCreatedGoogleUser(googleRes.user);
          setShowModal(true);
        } else {
          setErrorMsg(googleRes.error || 'No se pudo completar la creación con Gmail');
        }
        return;
      }

      const result = await createAccount({
        email,
        signupToken,
        firstName,
        lastName,
        password,
        avatarUrl: finalAvatar || undefined,
      });

      setLoading(false);

      if (result.success) {
        if (finalAvatar === undefined) {
          setPhotoUrl(null);
        }
        setShowModal(true);
      } else {
        setErrorMsg(result.error || 'No se pudo completar el registro');
      }
    },
    [isGoogleSignup, pickedFile, email, signupToken, firstName, lastName, password]
  );

  const handleModalClose = useCallback(() => {
    setShowModal(false);
    onAccountCreated(email.trim().toLowerCase(), createdGoogleUser);
  }, [onAccountCreated, email, createdGoogleUser]);

  return (
    <div className="reg-screen" id="profile-photo-screen">
      <RegistrationBackground variant="lavender" />

      <BottomSheet showHandle={true} size="tall" onBack={onBack}>
        <div className="reg-sheet-form">
          <div className="reg-sheet-top">
            <ProgressBar value={100} />

            <h1 className="reg-title reg-title--spaced">Foto de perfil</h1>

            <p className="reg-subtitle">
              {isGoogleSignup && initialPhotoUrl ? (
                <>
                  Importamos tu foto desde <strong>Gmail</strong>.<br />
                  Podés conservarla, subir otra u omitirla.
                </>
              ) : (
                <>
                  Siempre puedes añadir o actualizar<br />
                  tu foto más tarde.
                </>
              )}
            </p>
          </div>

          <div className="photo-picker-stage">
            <div
              className="photo-picker-blob"
              onClick={handleToggleSamplePhoto}
              role="button"
              tabIndex={0}
              aria-label="Seleccionar foto de perfil"
            >
              <svg className="photo-picker-blob__svg" viewBox="0 0 260 260" fill="none" aria-hidden="true">
                <path
                  d="M95 24C135 12 188 26 218 62C247 97 250 153 224 194C198 235 144 250 96 239C48 228 14 191 16 141C18 91 52 49 95 34C91 29 92 25 95 24Z"
                  fill="#F5EEFF"
                />
              </svg>

              {photoUrl ? (
                <div className="photo-picker-circle photo-picker-circle--filled">
                  <img
                    src={photoUrl}
                    alt="Foto de perfil seleccionada"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <div className="photo-picker-placeholder">
                  <Icon name="user-outline-lg" size={108} color="#1A1A1A" />
                </div>
              )}

              <button
                type="button"
                className="photo-picker-camera-btn"
                onClick={e => {
                  e.stopPropagation();
                  handleOpenPicker();
                }}
                aria-label="Subir foto de perfil"
                id="btn-pick-photo"
              >
                <Icon name="camera-plus" size={24} color="#1A1A1A" />
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              hidden
            />
          </div>

          {errorMsg && (
            <p className="fig-support-error" role="status">
              {errorMsg}
            </p>
          )}

          <div className="btn-row">
            <Button
              onClick={() => submitAccount(undefined)}
              variant="ghost"
              disabled={loading}
              id="btn-skip-avatar"
            >
              Omitir
            </Button>
            <Button
              onClick={() => submitAccount(photoUrl || '/images/avatar-nuria.jpg')}
              disabled={loading}
              className={loading ? 'btn--loading' : ''}
              id="btn-create-account"
            >
              Crear Cuenta
            </Button>
          </div>
        </div>
      </BottomSheet>

      {showModal && (
        <Modal
          title="Cuenta creada"
          message={
            isGoogleSignup ? (
              <>
                Tu <strong>cuenta</strong> con Gmail fue creada.<br />
                ¡Te damos la bienvenida a Conquo!
              </>
            ) : (
              <>
                Tu <strong>cuenta</strong> fue verificada y creada.<br />
                Ahora ingresá con tu <strong>email y clave</strong>
              </>
            )
          }
          onClose={handleModalClose}
          icon="user-outline-lg"
          autoCloseMs={2000}
        />
      )}
    </div>
  );
}
