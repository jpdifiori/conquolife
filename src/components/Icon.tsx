/* ==========================================================================
   Icon Component — Renders SVG symbol from sprite
   ========================================================================== */

interface IconProps {
  name: string;
  size?: number;
  className?: string;
  color?: string;
}

export function Icon({ name, size = 20, className = '', color }: IconProps) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      style={color ? { color } : undefined}
      aria-hidden="true"
    >
      <use href={`/icons.svg#icon-${name}`} />
    </svg>
  );
}
