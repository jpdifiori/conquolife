import { useState, useCallback, useRef, useEffect } from 'react';
import { Icon } from './Icon';
import './TextInput.css';

interface TextInputProps {
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  icon?: string;
  type?: 'text' | 'email' | 'password';
  helper?: string;
  error?: string;
  autoFocus?: boolean;
  inputMode?: 'text' | 'email' | 'numeric' | 'tel' | 'search';
  autoComplete?: string;
  enterKeyHint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
  spellCheck?: boolean;
  required?: boolean;
  maxLength?: number;
  name?: string;
  ariaDescribedBy?: string;
  inputClassName?: string;
  id?: string;
}

export function TextInput({
  label,
  placeholder,
  value,
  onChange,
  icon,
  type = 'text',
  helper,
  error,
  autoFocus,
  inputMode,
  autoComplete,
  enterKeyHint,
  spellCheck,
  required,
  maxLength,
  name,
  ariaDescribedBy,
  inputClassName,
  id,
}: TextInputProps) {
  const [showPassword, setShowPassword] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isPassword = type === 'password';
  const effectiveType = isPassword ? (showPassword ? 'text' : 'password') : type;

  const fieldClass = [
    'text-input__field',
    value ? 'text-input__field--filled' : '',
    error ? 'text-input__field--error' : '',
  ].filter(Boolean).join(' ');

  const togglePassword = useCallback(() => {
    setShowPassword(prev => !prev);
  }, []);

  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus();
    }
  }, [autoFocus]);

  return (
    <div className="text-input">
      {label && <label className="text-input__label" htmlFor={id}>{label}</label>}

      <div className={fieldClass}>
        {icon && (
          <span className="text-input__icon">
            <Icon name={icon} size={18} />
          </span>
        )}

        <input
          ref={inputRef}
          id={id}
          name={name || id}
          className={['text-input__input', inputClassName || ''].filter(Boolean).join(' ')}
          type={effectiveType}
          placeholder={placeholder}
          value={value}
          onChange={e => onChange(e.target.value)}
          inputMode={inputMode}
          autoComplete={autoComplete}
          enterKeyHint={enterKeyHint}
          spellCheck={spellCheck}
          required={required}
          maxLength={maxLength}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={ariaDescribedBy}
        />

        {isPassword && (
          <button
            type="button"
            className="text-input__action"
            onClick={togglePassword}
            aria-pressed={showPassword}
            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          >
            <Icon name={showPassword ? 'eye-off' : 'eye'} size={18} />
          </button>
        )}
      </div>

      {(helper || error) && (
        <span className={`text-input__helper ${error ? 'text-input__helper--error' : ''}`}>
          {error || helper}
        </span>
      )}
    </div>
  );
}
