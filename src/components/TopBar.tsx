import { Icon } from './Icon';
import './TopBar.css';

interface TopBarProps {
  title: string;
  isGreeting?: boolean;
  avatarUrl?: string | null;
  onAvatarClick?: () => void;
  onBackClick?: () => void;
  rightActionLabel?: string;
  onRightAction?: () => void;
}

export function TopBar({
  title,
  isGreeting = false,
  avatarUrl,
  onAvatarClick,
  onBackClick,
  rightActionLabel,
  onRightAction,
}: TopBarProps) {
  return (
    <header className={`top-bar ${rightActionLabel ? 'top-bar--has-action' : ''}`}>
      {onBackClick ? (
        <button
          type="button"
          className="top-bar__back"
          onClick={onBackClick}
          id="btn-topbar-back"
          aria-label="Volver"
        >
          <Icon name="arrow-left" size={20} color="#1A1A1A" />
        </button>
      ) : (
        <button
          type="button"
          className="top-bar__avatar"
          onClick={onAvatarClick}
          aria-label="Abrir Mi Perfil"
        >
          {avatarUrl ? (
            <img src={avatarUrl} alt={title} draggable={false} />
          ) : (
            <Icon name="user" size={18} color="#1A1A1A" />
          )}
        </button>
      )}

      <h1 className="top-bar__title">
        {isGreeting ? (
          <>
            <span>¡Hola, </span><strong>{title}</strong><span>!</span>
          </>
        ) : (
          title
        )}
      </h1>

      {rightActionLabel && onRightAction && !onBackClick && (
        <button
          type="button"
          className="top-bar__action-pill"
          onClick={onRightAction}
          id="btn-topbar-new-objective"
        >
          <Icon name="plus-circle" size={19} />
          <span>{rightActionLabel}</span>
        </button>
      )}
    </header>
  );
}
