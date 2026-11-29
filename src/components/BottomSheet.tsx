import { Icon } from './Icon';
import './BottomSheet.css';

interface BottomSheetProps {
  children: React.ReactNode;
  onClose?: () => void;
  onBack?: () => void;
  showHandle?: boolean;
  size?: 'short' | 'tall';
}

export function BottomSheet({
  children,
  onClose,
  onBack,
  showHandle = true,
  size = 'short',
}: BottomSheetProps) {
  return (
    <div className={`bottom-sheet bottom-sheet--${size}`}>
      {showHandle && (
        <div className="bottom-sheet__handle">
          <div className="bottom-sheet__handle-pill" />
        </div>
      )}

      {onBack && (
        <button type="button" className="bottom-sheet__back" onClick={onBack} aria-label="Volver">
          <Icon name="arrow-left" size={22} />
        </button>
      )}

      {onClose && (
        <button type="button" className="bottom-sheet__close" onClick={onClose} aria-label="Cerrar">
          <Icon name="close" size={16} />
        </button>
      )}

      {children}
    </div>
  );
}

interface RegistrationBackgroundProps {
  variant?: 'hero' | 'lavender';
}

/**
 * Shared registration backdrop:
 * - 'hero' (Screens 7 & 8): Vivid Conquo hero artwork above short bottom sheet
 * - 'lavender' (Screens 9-22): Solid #D2B3FF top strip above tall bottom sheet
 */
export function RegistrationBackground({ variant = 'lavender' }: RegistrationBackgroundProps) {
  if (variant === 'lavender') {
    return <div className="reg-bg reg-bg--lavender" aria-hidden="true" />;
  }

  return (
    <div className="reg-bg reg-bg--hero" aria-hidden="true">
      <img
        src="/images/reg-hero-bg.jpg"
        alt=""
        className="screen-bg-img"
        draggable={false}
      />
    </div>
  );
}
