/* ==========================================================================
   CONQUO MANUAL DE MARCA v1.0 — Imagotipo Principal y Símbolo Oficial
   Cumple estrictamente Págs. 10–17:
   - "primary": Core Black (#1A1A1A) + Lavender Flow (#D2B3FF) + Lime Lift (#D1FF74)
   - "negative": Blanco monocromático oficial (#FFFFFF) para fondos Core Black (Págs. 15 y 37)
   - "positive": Core Black monocromático oficial (#1A1A1A) (Pág. 15)
   - Tamaños mínimos digitales garantizados: Logotipo >= 28px, Símbolo >= 16px (Pág. 14)
   ========================================================================== */

import { useId } from 'react';
import './ConquoLogo.css';

export type ConquoLogoVariant = 'primary' | 'negative' | 'positive';
export type ConquoEyeAnimation = 'none' | 'vivid';

export interface ConquoLogoSvgPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ConquoLogoProps {
  variant?: ConquoLogoVariant;
  /** Altura en px (mínimo normativo digital: 28px según Pág. 14) */
  height?: number;
  className?: string;
  /** Activa la coreografía expresiva de mirada, foco y doble parpadeo en los 3 ojos */
  eyeAnimation?: ConquoEyeAnimation;
  /** Posicionamiento opcional cuando el logotipo vive dentro de una escena SVG padre */
  svgPlacement?: ConquoLogoSvgPlacement;
}

const CRESCENTS_D = "M236.55 49.22A37.50 37.50 0 1 0 236.55 108.38A30.50 30.50 0 0 1 236.55 49.22ZM551.55 49.22A37.50 37.50 0 1 0 551.55 108.38A30.50 30.50 0 0 1 551.55 49.22Z";
const LIME_RING_D = "M825.60 78.80a37.60 37.60 0 1 0 75.20 0a37.60 37.60 0 1 0 -75.20 0ZM837.80 78.80a25.40 25.40 0 1 1 50.80 0a25.40 25.40 0 1 1 -50.80 0Z";
const LETTERS_D = "M64.00 4.86C59.17 5.60 52.83 7.42 49.00 8.73C45.17 10.04 43.83 11.06 41.00 12.72C38.17 14.38 35.26 15.98 32.00 18.69C28.74 21.41 24.68 25.12 21.47 29.00C18.26 32.88 14.67 38.83 12.75 42.00C10.82 45.17 10.94 45.33 9.92 48.00C8.90 50.67 7.47 54.83 6.62 58.00C5.76 61.17 5.18 64.33 4.79 67.00C4.40 69.67 4.25 70.33 4.26 74.00C4.28 77.67 4.48 85.00 4.86 89.00C5.24 93.00 5.72 94.83 6.54 98.00C7.36 101.17 8.59 105.00 9.79 108.00C10.98 111.00 12.15 113.34 13.68 116.00C15.22 118.66 16.45 120.87 19.00 123.94C21.55 127.00 25.17 131.17 29.00 134.39C32.83 137.60 37.67 140.86 42.00 143.21C46.33 145.56 50.00 146.99 55.00 148.49C60.00 149.99 66.50 151.52 72.00 152.22C77.50 152.91 82.33 152.96 88.00 152.65C93.67 152.34 100.33 151.55 106.00 150.34C111.67 149.13 119.05 146.45 122.00 145.39C124.95 144.34 123.73 144.00 123.73 144.00C123.73 144.00 123.81 149.67 123.83 143.00C123.85 136.33 123.96 110.77 123.83 104.00C123.69 97.23 123.00 102.41 123.00 102.41C123.00 102.41 116.33 106.77 113.00 108.29C109.67 109.82 106.83 110.67 103.00 111.55C99.17 112.44 94.33 113.27 90.00 113.58C85.67 113.89 80.17 113.63 77.00 113.43C73.83 113.23 73.00 112.90 71.00 112.40C69.00 111.90 67.33 111.49 65.00 110.44C62.67 109.39 59.40 107.84 57.00 106.10C54.60 104.36 52.49 102.35 50.60 100.00C48.70 97.65 46.75 94.17 45.65 92.00C44.54 89.83 44.44 89.17 43.98 87.00C43.53 84.83 42.94 82.17 42.89 79.00C42.84 75.83 43.34 70.67 43.68 68.00C44.02 65.33 44.20 64.98 44.92 63.00C45.64 61.02 46.82 58.13 48.00 56.13C49.18 54.13 50.65 52.41 51.98 51.00C53.32 49.59 54.66 48.61 56.00 47.70C57.34 46.78 58.50 46.16 60.00 45.51C61.50 44.85 62.97 44.20 65.00 43.78C67.03 43.37 72.18 43.00 72.18 43.00C72.18 43.00 73.04 51.33 73.62 54.00C74.20 56.67 74.74 57.33 75.63 59.00C76.53 60.67 77.92 62.66 78.98 64.00C80.05 65.34 80.66 65.95 82.00 67.04C83.34 68.13 85.50 69.65 87.00 70.53C88.50 71.41 89.33 71.81 91.00 72.33C92.67 72.84 95.17 73.38 97.00 73.60C98.83 73.82 100.17 73.84 102.00 73.66C103.83 73.48 105.67 73.40 108.00 72.53C110.33 71.65 113.62 70.14 116.00 68.39C118.38 66.63 120.91 63.56 122.27 62.00C123.62 60.44 123.45 60.50 124.12 59.00C124.79 57.50 125.81 55.67 126.31 53.00C126.81 50.33 127.28 46.50 127.11 43.00C126.95 39.50 125.95 34.67 125.31 32.00C124.68 29.33 124.15 28.67 123.31 27.00C122.47 25.33 121.98 24.02 120.26 22.00C118.54 19.98 115.71 16.95 113.00 14.88C110.29 12.81 107.67 11.12 104.00 9.60C100.33 8.07 95.33 6.62 91.00 5.73C86.67 4.84 82.50 4.40 78.00 4.25C73.50 4.11 68.83 4.11 64.00 4.86ZM374.00 4.92C371.33 5.30 367.67 5.99 365.00 6.76C362.33 7.53 360.50 8.20 358.00 9.55C355.50 10.90 352.17 13.15 350.00 14.87C347.83 16.60 345.00 19.89 345.00 19.89L343.98 19.00C343.98 19.00 344.14 10.91 343.98 9.00C343.82 7.09 343.00 7.53 343.00 7.53C343.00 7.53 309.90 7.39 303.00 7.47C296.10 7.55 301.58 8.00 301.58 8.00L301.59 149.00L343.70 149.00C343.70 149.00 343.83 81.33 343.98 67.00C344.12 52.67 343.91 65.17 344.55 63.00C345.18 60.83 346.73 56.33 347.80 54.00C348.86 51.67 349.75 50.55 350.95 49.00C352.15 47.45 353.27 46.02 355.00 44.69C356.73 43.36 359.49 41.81 361.33 41.00C363.16 40.19 364.39 40.08 366.00 39.85C367.61 39.63 369.50 39.57 371.00 39.67C372.50 39.76 373.67 40.00 375.00 40.43C376.33 40.86 377.79 41.48 379.00 42.24C380.21 43.00 381.19 43.71 382.26 45.00C383.34 46.29 384.62 48.17 385.45 50.00C386.29 51.83 386.93 46.17 387.29 56.00C387.64 65.83 387.16 98.00 387.58 109.00C387.99 120.00 388.89 118.50 389.78 122.00C390.67 125.50 391.79 127.67 392.93 130.00C394.06 132.33 395.25 134.14 396.60 136.00C397.94 137.86 399.43 139.60 401.00 141.18C402.57 142.76 404.33 144.28 406.00 145.50C407.67 146.72 409.00 147.53 411.00 148.51C413.00 149.50 416.17 150.77 418.00 151.41C419.83 152.05 420.17 152.12 422.00 152.34C423.83 152.56 425.50 152.91 429.00 152.73C432.50 152.54 439.17 151.98 443.00 151.25C446.83 150.52 449.50 149.33 452.00 148.33C454.50 147.33 456.67 145.98 458.00 145.24C459.33 144.50 459.55 144.41 460.00 143.87C460.45 143.33 460.51 147.47 460.68 142.00C460.84 136.53 461.00 111.06 461.00 111.06C461.00 111.06 468.56 122.45 471.23 126.00C473.90 129.55 474.87 130.33 477.00 132.38C479.13 134.43 481.67 136.51 484.00 138.29C486.33 140.07 488.83 141.77 491.00 143.08C493.17 144.39 493.50 144.76 497.00 146.15C500.50 147.54 508.67 150.37 512.00 151.40C515.33 152.43 514.27 152.08 517.00 152.34C519.73 152.61 525.07 153.02 528.40 153.00C531.73 152.98 534.23 152.68 537.00 152.24C539.77 151.79 542.17 151.29 545.00 150.34C547.83 149.38 551.54 147.73 554.00 146.51C556.46 145.29 557.27 145.05 559.77 143.00C562.27 140.95 569.00 134.22 569.00 134.22C569.00 134.22 569.76 126.54 569.91 136.00C570.07 145.46 569.79 180.33 569.92 191.00C570.05 201.67 570.07 196.83 570.69 200.00C571.30 203.17 572.10 206.50 573.60 210.00C575.10 213.50 577.64 218.07 579.71 221.00C581.78 223.93 583.78 225.69 586.00 227.60C588.22 229.50 590.67 231.15 593.00 232.44C595.33 233.74 597.50 234.65 600.00 235.36C602.50 236.07 604.67 236.55 608.00 236.69C611.33 236.82 616.50 236.58 620.00 236.18C623.50 235.79 626.00 235.27 629.00 234.32C632.00 233.36 635.68 231.67 638.00 230.45C640.32 229.23 642.90 227.00 642.90 227.00L643.00 193.48C643.00 193.48 635.33 197.45 632.00 198.25C628.67 199.05 625.00 198.45 623.00 198.26C621.00 198.08 621.22 197.86 620.00 197.15C618.78 196.44 616.73 195.03 615.69 194.00C614.64 192.97 614.26 192.17 613.75 191.00C613.24 189.83 612.84 217.33 612.64 187.00C612.44 156.67 612.65 38.88 612.54 9.00C612.48 7.80 612.00 7.69 612.00 7.69L571.00 7.50C571.00 7.50 570.10 6.58 569.91 9.00C569.73 11.42 569.87 22.00 569.87 22.00L569.00 22.68C569.00 22.68 565.83 18.85 563.00 16.67C560.17 14.49 555.00 11.23 552.00 9.60C549.00 7.96 548.33 7.70 545.00 6.85C541.67 6.01 536.33 4.87 532.00 4.53C527.67 4.18 523.00 4.38 519.00 4.77C515.00 5.16 511.50 5.90 508.00 6.87C504.50 7.83 501.50 8.90 498.00 10.56C494.50 12.22 490.33 14.59 487.00 16.81C483.67 19.04 480.73 21.37 478.00 23.91C475.27 26.44 473.16 28.65 470.63 32.00C468.09 35.35 464.93 40.00 462.77 44.00C460.61 48.00 459.03 51.67 457.67 56.00C456.32 60.33 455.20 65.50 454.64 70.00C454.07 74.50 454.11 79.00 454.29 83.00C454.46 87.00 454.66 89.67 455.69 94.00C456.73 98.33 460.50 109.00 460.50 109.00C460.50 109.00 460.95 109.26 459.70 110.00C458.45 110.74 455.45 112.63 453.00 113.46C450.55 114.29 447.17 114.83 445.00 114.97C442.83 115.12 441.50 114.74 440.00 114.33C438.50 113.92 437.17 113.24 436.00 112.49C434.83 111.74 433.89 110.92 433.00 109.84C432.11 108.76 431.17 107.47 430.68 106.00C430.18 104.53 430.14 109.33 430.04 101.00C429.93 92.67 430.12 64.83 430.03 56.00C429.94 47.17 430.17 51.49 429.50 48.00C428.83 44.51 427.38 38.71 426.00 35.04C424.62 31.37 422.64 28.34 421.19 26.00C419.75 23.66 418.86 22.70 417.32 21.00C415.79 19.30 414.72 17.84 412.00 15.80C409.28 13.76 403.67 10.25 401.00 8.76C398.33 7.27 398.17 7.47 396.00 6.86C393.83 6.24 390.50 5.46 388.00 5.07C385.50 4.68 383.33 4.54 381.00 4.51C378.67 4.48 376.67 4.55 374.00 4.92ZM637.00 7.47C636.40 7.47 635.95 7.80 635.83 9.00C635.71 25.75 635.96 90.17 636.30 108.00C636.63 125.83 637.09 113.33 637.83 116.00C638.57 118.67 639.59 121.50 640.73 124.00C641.87 126.50 642.95 128.50 644.69 131.00C646.43 133.50 648.77 136.60 651.16 139.00C653.54 141.40 656.86 143.86 659.00 145.40C661.14 146.93 661.83 147.21 664.00 148.21C666.17 149.21 668.83 150.56 672.00 151.39C675.17 152.22 679.17 153.04 683.00 153.20C686.83 153.37 691.33 153.04 695.00 152.37C698.67 151.70 702.06 150.40 705.00 149.18C707.94 147.95 710.50 146.44 712.67 145.00C714.83 143.56 716.44 142.09 718.00 140.56C719.56 139.03 720.67 137.68 722.00 135.82C723.33 133.96 726.00 129.41 726.00 129.41L727.00 129.08C727.00 129.08 729.50 133.75 731.00 135.82C732.50 137.89 733.83 139.55 736.00 141.50C738.17 143.45 741.67 146.03 744.00 147.51C746.33 149.00 747.83 149.59 750.00 150.39C752.17 151.19 754.33 151.92 757.00 152.31C759.67 152.69 762.67 152.83 766.00 152.67C769.33 152.51 774.17 151.88 777.00 151.36C779.83 150.84 783.00 149.55 783.00 149.55C783.00 149.55 783.43 153.76 783.50 148.00C783.57 142.24 783.41 115.00 783.41 115.00C783.41 115.00 777.23 114.92 775.00 114.45C772.77 113.99 771.38 113.14 770.00 112.23C768.62 111.32 767.62 110.54 766.72 109.00C765.81 107.46 764.98 119.83 764.58 103.00C764.18 86.17 764.31 8.00 764.31 8.00C764.31 8.00 765.05 7.56 763.00 7.47C760.95 7.38 758.67 7.47 752.00 7.47C745.33 7.47 727.98 7.40 723.00 7.49C718.02 7.58 722.14 8.00 722.14 8.00C722.14 8.00 722.03 75.67 721.91 90.00C721.79 104.33 722.13 91.67 721.41 94.00C720.70 96.33 719.18 101.11 717.61 104.00C716.04 106.89 713.60 109.64 712.00 111.35C710.40 113.07 709.33 113.50 708.00 114.31C706.67 115.11 706.00 115.67 704.00 116.18C702.00 116.69 698.33 117.35 696.00 117.36C693.67 117.37 692.00 117.09 690.00 116.24C688.00 115.39 685.58 113.82 684.00 112.28C682.42 110.74 681.40 108.88 680.52 107.00C679.65 105.12 679.11 117.50 678.74 101.00C678.37 84.50 678.31 8.00 678.31 8.00C678.31 8.00 683.89 7.56 677.00 7.47C670.11 7.38 637.00 7.47 637.00 7.47ZM491.20 78.80a37.30 37.30 0 1 1 74.60 0a37.30 37.30 0 1 1 -74.60 0ZM138.70 78.80a74.80 74.80 0 1 0 149.60 0a74.80 74.80 0 1 0 -149.60 0ZM176.20 78.80a37.30 37.30 0 1 1 74.60 0a37.30 37.30 0 1 1 -74.60 0ZM788.40 78.80a74.80 74.80 0 1 0 149.60 0a74.80 74.80 0 1 0 -149.60 0ZM825.90 78.80a37.30 37.30 0 1 1 74.60 0a37.30 37.30 0 1 1 -74.60 0Z";

export function ConquoLogo({
  variant = 'primary',
  height = 38,
  className,
  eyeAnimation = 'none',
  svgPlacement,
}: ConquoLogoProps) {
  const rawUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const safeHeight = Math.max(28, height);
  const width = Math.round((safeHeight * 942) / 241);

  if (eyeAnimation === 'vivid') {
    const clipLetters = `cq-letters-${rawUid}`;
    const clipO1 = `cq-eye-o1-${rawUid}`;
    const clipQ = `cq-eye-q-${rawUid}`;
    const clipO2 = `cq-eye-o2-${rawUid}`;
    const isNegative = variant === 'negative';
    const letterFill = isNegative ? '#FFFFFF' : '#1A1A1A';
    const pupilFill = '#1A1A1A';
    const lidFill = '#1A1A1A';
    const irisTwin = variant === 'positive' ? '#FFFFFF' : '#D2B3FF';
    const irisTarget = variant === 'positive' ? '#FFFFFF' : '#D1FF74';

    const placementAttrs = svgPlacement
      ? {
          x: svgPlacement.x,
          y: svgPlacement.y,
          width: svgPlacement.width,
          height: svgPlacement.height,
        }
      : {
          width,
          height: safeHeight,
          style: {
            display: 'block',
            height: `${safeHeight}px`,
            width: 'auto',
            flexShrink: 0,
            overflow: 'visible',
          } as const,
        };

    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 942 241"
        fill="none"
        overflow="visible"
        role="img"
        aria-label="Conquo"
        className={`conquo-logo--vivid ${className || ''}`.trim()}
        {...placementAttrs}
      >
        <defs>
          <clipPath id={clipLetters}>
            <rect x="0" y="0" width="942" height="241" />
          </clipPath>
          <clipPath id={clipO1}>
            <circle cx="0" cy="0" r="39" />
          </clipPath>
          <clipPath id={clipQ}>
            <circle cx="0" cy="0" r="39" />
          </clipPath>
          <clipPath id={clipO2}>
            <circle cx="0" cy="0" r="39" />
          </clipPath>
        </defs>

        <g className="conquo-logo__vivid-stage">
          {/* Eye 1 (first "o" — Lavender Flow iris + expressive pupil + catchlight + eyelids + blink smile arc) */}
          <g transform="translate(213.5 78.8)" clipPath={`url(#${clipO1})`}>
            <circle cx="0" cy="0" r="40" fill={irisTwin} />
            <g className="conquo-logo__pupil-twin">
              <circle cx="0" cy="0" r="28.5" fill={pupilFill} />
              <circle
                className="conquo-logo__glint"
                cx="-9.5"
                cy="-9.5"
                r="6.2"
                fill="#FFFFFF"
              />
            </g>
            <rect className="conquo-logo__lid-top" x="-44" y="-44" width="88" height="45" fill={lidFill} />
            <rect className="conquo-logo__lid-bot" x="-44" y="-1" width="88" height="45" fill={lidFill} />
            <path
              className="conquo-logo__blink-arc-twin"
              d="M-23 3Q0 -17 23 3"
              stroke={irisTwin}
              strokeWidth="8"
              strokeLinecap="round"
            />
          </g>

          {/* Eye 2 ("q" — synchronized Lavender Flow iris + expressive pupil + catchlight + eyelids + blink smile arc) */}
          <g transform="translate(528.5 78.8)" clipPath={`url(#${clipQ})`}>
            <circle cx="0" cy="0" r="40" fill={irisTwin} />
            <g className="conquo-logo__pupil-twin">
              <circle cx="0" cy="0" r="28.5" fill={pupilFill} />
              <circle
                className="conquo-logo__glint"
                cx="-9.5"
                cy="-9.5"
                r="6.2"
                fill="#FFFFFF"
              />
            </g>
            <rect className="conquo-logo__lid-top" x="-44" y="-44" width="88" height="45" fill={lidFill} />
            <rect className="conquo-logo__lid-bot" x="-44" y="-1" width="88" height="45" fill={lidFill} />
            <path
              className="conquo-logo__blink-arc-twin"
              d="M-23 3Q0 -17 23 3"
              stroke={irisTwin}
              strokeWidth="8"
              strokeLinecap="round"
            />
          </g>

          {/* Eye 3 (final "o" — Lime Lift target iris + focusing pupil + cheeky wink + blink smile arc) */}
          <g transform="translate(863.2 78.8)" clipPath={`url(#${clipO2})`}>
            <circle cx="0" cy="0" r="40" fill={irisTarget} />
            <g className="conquo-logo__pupil-target">
              <circle cx="0" cy="0" r="25.2" fill={pupilFill} />
              <circle
                className="conquo-logo__glint"
                cx="-8.5"
                cy="-8.5"
                r="5.6"
                fill="#FFFFFF"
              />
            </g>
            <rect className="conquo-logo__lid-target-top" x="-44" y="-44" width="88" height="45" fill={lidFill} />
            <rect className="conquo-logo__lid-target-bot" x="-44" y="-1" width="88" height="45" fill={lidFill} />
            <path
              className="conquo-logo__blink-arc-target"
              d="M-23 3Q0 -17 23 3"
              stroke={irisTarget}
              strokeWidth="8"
              strokeLinecap="round"
            />
          </g>

          {/* Official Conquo outer letterforms clipped cleanly to 942x241 */}
          <path
            clipPath={`url(#${clipLetters})`}
            fillRule="evenodd"
            clipRule="evenodd"
            d={LETTERS_D}
            fill={letterFill}
          />

          {/* Brand-Manual Doodle Burst Sparks when eyes lock onto & wink at "El Objetivo" */}
          <g transform="translate(954 46)">
            <g className="conquo-logo__burst">
              <path
                d="M-4 0L24 -22M6 22L40 14M2 44L32 54"
                stroke="#1A1A1A"
                strokeWidth="10"
                strokeLinecap="round"
              />
              <path
                d="M-4 0L24 -22M6 22L40 14M2 44L32 54"
                stroke="#D1FF74"
                strokeWidth="4.8"
                strokeLinecap="round"
              />
            </g>
          </g>
        </g>
      </svg>
    );
  }

  if (variant === 'negative') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 942 241"
        width={width}
        height={safeHeight}
        fill="none"
        role="img"
        aria-label="Conquo"
        className={className}
        style={{ display: 'block', height: `${safeHeight}px`, width: 'auto', flexShrink: 0 }}
      >
        <path d={CRESCENTS_D} fill="#FFFFFF" />
        <path fillRule="evenodd" clipRule="evenodd" d={LIME_RING_D} fill="#FFFFFF" />
        <path fillRule="evenodd" clipRule="evenodd" d={LETTERS_D} fill="#FFFFFF" />
      </svg>
    );
  }

  if (variant === 'positive') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 942 241"
        width={width}
        height={safeHeight}
        fill="none"
        role="img"
        aria-label="Conquo"
        className={className}
        style={{ display: 'block', height: `${safeHeight}px`, width: 'auto', flexShrink: 0 }}
      >
        <circle cx="213.5" cy="78.8" r="38" fill="#1A1A1A" />
        <circle cx="528.5" cy="78.8" r="38" fill="#1A1A1A" />
        <circle cx="863.2" cy="78.8" r="38" fill="#1A1A1A" />
        <path d={CRESCENTS_D} fill="#FFFFFF" />
        <path fillRule="evenodd" clipRule="evenodd" d={LIME_RING_D} fill="#FFFFFF" />
        <path fillRule="evenodd" clipRule="evenodd" d={LETTERS_D} fill="#1A1A1A" />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 942 241"
      width={width}
      height={safeHeight}
      fill="none"
      role="img"
      aria-label="Conquo"
      className={className}
      style={{ display: 'block', height: `${safeHeight}px`, width: 'auto', flexShrink: 0 }}
    >
      <circle cx="213.5" cy="78.8" r="38" fill="#1A1A1A" />
      <circle cx="528.5" cy="78.8" r="38" fill="#1A1A1A" />
      <circle cx="863.2" cy="78.8" r="38" fill="#1A1A1A" />
      <path d={CRESCENTS_D} fill="#D2B3FF" />
      <path fillRule="evenodd" clipRule="evenodd" d={LIME_RING_D} fill="#D1FF74" />
      <path fillRule="evenodd" clipRule="evenodd" d={LETTERS_D} fill="#1A1A1A" />
    </svg>
  );
}

export interface ConquoSymbolProps {
  /** Tamaño en px (mínimo normativo digital: 16px según Pág. 14) */
  size?: number;
  variant?: ConquoLogoVariant;
  className?: string;
}

/**
 * Símbolo oficial independiente ("El Objetivo" — Manual de Marca Págs. 12 y 16).
 * Proporción exacta de la "o" final: R_ext=75, R_aro_ext=37.5, R_pupila=25.5.
 */
export function ConquoSymbol({
  size = 36,
  variant = 'primary',
  className,
}: ConquoSymbolProps) {
  const safeSize = Math.max(16, size);
  if (variant === 'negative') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 150 150"
        width={safeSize}
        height={safeSize}
        fill="none"
        aria-hidden="true"
        className={className}
        style={{ display: 'inline-block', flexShrink: 0 }}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M75 150a75 75 0 1 0 0-150 75 75 0 0 0 0 150Zm0-37.5a37.5 37.5 0 1 0 0-75 37.5 37.5 0 0 0 0 75ZM75 100.5a25.5 25.5 0 1 0 0-51 25.5 25.5 0 0 0 0 51Z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }

  const ringFill = variant === 'positive' ? '#FFFFFF' : '#D1FF74';
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 150 150"
      width={safeSize}
      height={safeSize}
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ display: 'inline-block', flexShrink: 0 }}
    >
      <circle cx="75" cy="75" r="75" fill="#1A1A1A" />
      <circle cx="75" cy="75" r="37.5" fill={ringFill} />
      <circle cx="75" cy="75" r="25.5" fill="#1A1A1A" />
    </svg>
  );
}
