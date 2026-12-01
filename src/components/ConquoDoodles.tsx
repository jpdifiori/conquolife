/* ==========================================================================
   CONQUO MANUAL DE MARCA v1.0 — Recursos Gráficos Oficiales ("Doodles", Pág. 34)
   Módulo centralizado reutilizable con las 5 familias de trazos orgánicos:
   1. DoodleScribble  — Trazos libres y dinámicos detrás o junto a palabras clave
   2. DoodleUnderline — Subrayados orgánicos para enfatizar ideas importantes
   3. DoodleArrow     — Flechas expresivas que guían hacia el objetivo o acción
   4. DoodleBurst     — Destellos y acentos para logros, niveles o momentos clave
   5. DoodleFrame     — Formas abiertas que encuadran contenido sin rigidez
   ========================================================================== */

export interface DoodleProps {
  color?: string;
  width?: number | string;
  height?: number | string;
  className?: string;
}

/** 1. Trazos libres y dinámicos (resaltador expresivo orgánico) */
export function DoodleScribble({
  color = '#D1FF74',
  width = '100%',
  height = '100%',
  className,
}: DoodleProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 260 68"
      width={width}
      height={height}
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 22C64 11 198 8 248 18C256 20 255 42 246 52C194 61 68 60 14 52C5 49 4 25 12 22Z"
        fill={color}
      />
      <path
        d="M18 58C82 53 178 52 242 56"
        stroke={color}
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 2. Subrayados orgánicos dobles para enfatizar conceptos clave */
export function DoodleUnderline({
  color = '#D1FF74',
  width = '100%',
  height = 16,
  className,
}: DoodleProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 240 22"
      width={width}
      height={height}
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M4 12.5C58 4.5 168 3.8 236 10.5"
        stroke={color}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M28 18.5C88 14.5 162 14.2 214 17.5"
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 3. Flechas expresivas con bucle orgánico que guían la lectura */
export function DoodleArrow({
  color = '#D1FF74',
  width = 58,
  height = 42,
  className,
}: DoodleProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 76 54"
      width={width}
      height={height}
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M5 10C18 32 34 38 42 25C48 15 34 11 30 21C26 32 45 43 68 37"
        stroke={color}
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M57 27L70 36.5L59 47"
        stroke={color}
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 4. Destellos y acentos manuales para destacar momentos clave, logros o avances */
export function DoodleBurst({
  color = '#D1FF74',
  width = 34,
  height = 34,
  className,
}: DoodleProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      width={width}
      height={height}
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M10 22L22 8M20 30L38 16M25 40L42 33"
        stroke={color}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 5. Formas abiertas que encuadran contenido sin rigidez */
export function DoodleFrame({
  color = '#D2B3FF',
  width = 44,
  height = 44,
  className,
}: DoodleProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 56 56"
      width={width}
      height={height}
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M8 26C7 14 14 8 28 7M14 48C28 50 46 44 49 26"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}
