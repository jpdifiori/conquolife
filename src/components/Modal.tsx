import { useEffect, useId, useRef } from 'react';
import { Icon } from './Icon';
import './Modal.css';

interface ModalProps {
  title: string;
  message: React.ReactNode;
  onClose: () => void;
  icon?: string;
  /** Custom icon & title accent color (default #08B84F green; #F59342 warning; #FF5A52 danger) */
  accentColor?: string;
  /** Optional interactive action buttons row (e.g., Si / No confirmation in Flow 9) */
  actions?: React.ReactNode;
  /** Auto-close after this many ms. 0 = manual close only */
  autoCloseMs?: number;
  showCloseButton?: boolean;
}

export function Modal({
  title,
  message,
  onClose,
  icon = 'email-verified',
  accentColor = '#08B84F',
  actions,
  autoCloseMs = 2500,
  showCloseButton = false,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    const handleClose = () => onClose();
    dialog?.addEventListener('close', handleClose);
    return () => {
      dialog?.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  useEffect(() => {
    if (autoCloseMs > 0 && !actions) {
      const timer = setTimeout(() => {
        dialogRef.current?.close();
      }, autoCloseMs);
      return () => clearTimeout(timer);
    }
  }, [autoCloseMs, actions]);

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog"
      aria-labelledby={titleId}
      {...({ closedby: actions ? 'closerequest' : 'any' } as Record<string, string>)}
      onClick={e => {
        if (!actions && e.target === dialogRef.current) {
          dialogRef.current.close();
        }
      }}
    >
      <div className="modal-card">
        {showCloseButton && (
          <button
            type="button"
            className="modal-card__close"
            onClick={() => dialogRef.current?.close()}
            aria-label="Cerrar"
          >
            <Icon name="close" size={14} />
          </button>
        )}

        <div className="modal-card__icon">
          <Icon name={icon} size={76} color={accentColor} />
        </div>

        <h1 id={titleId} className="modal-card__title" style={{ color: accentColor }}>
          {title}
        </h1>

        <p className="modal-card__message">{message}</p>

        {actions && <div className="modal-card__actions">{actions}</div>}
      </div>
    </dialog>
  );
}
