import { Icon } from './Icon';
import './Button.css';

interface ButtonProps {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'social' | 'disabled';
  icon?: string;
  iconPosition?: 'left' | 'right';
  iconSize?: number;
  disabled?: boolean;
  type?: 'button' | 'submit';
  id?: string;
  className?: string;
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  icon,
  iconPosition = 'left',
  iconSize = 20,
  disabled,
  type = 'button',
  id,
  className = '',
}: ButtonProps) {
  const isDisabled = disabled || variant === 'disabled';
  const btnClass = [
    'btn',
    `btn--${isDisabled ? 'disabled' : variant}`,
    icon && iconPosition === 'right' ? 'btn--icon-right' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <button
      id={id}
      className={btnClass}
      onClick={onClick}
      disabled={isDisabled}
      type={type}
    >
      {icon && (
        <span className="btn__icon">
          <Icon name={icon} size={iconSize} />
        </span>
      )}
      <span className="btn__text">{children}</span>
    </button>
  );
}
