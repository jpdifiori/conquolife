import { Button } from './Button';

interface EmptyObjectiveStateProps {
  boldLabel: string;
  blackArrowPosition: 'bottom-left' | 'top-right';
  buttonId: string;
  onStart: () => void;
}

/**
 * Shared empty-state component for Mis Desafíos and Mi Progreso (Figma Flow 2)
 */
export function EmptyObjectiveState({
  boldLabel,
  blackArrowPosition,
  buttonId,
  onStart,
}: EmptyObjectiveStateProps) {
  const isBottomLeftBlack = blackArrowPosition === 'bottom-left';

  return (
    <div className="empty-tab">
      <p className="empty-tab__text">
        Todavía no tenés<br />
        <strong>{boldLabel}</strong>
      </p>

      <div className="empty-tab__bubble">
        {/* Hand-drawn lilac brush rectangle matching Figma */}
        <svg
          className="empty-tab__bubble-svg"
          viewBox="0 0 284 96"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M12 14C78 9 204 7 268 11C271 34 275 62 277 83"
            stroke="#C9A5FF"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M17 14C18 39 19 64 20 84"
            stroke="#C9A5FF"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <path
            d="M22 88C95 85 202 84 271 89"
            stroke="#C9A5FF"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </svg>
        <p className="empty-tab__bubble-text">
          Primero debés crear<br />
          <strong>un objetivo.</strong>
        </p>
      </div>

      <div className="empty-tab__conqui-wrap">
        <svg
          viewBox="0 0 280 250"
          fill="none"
          className="empty-tab__arrows-svg"
          aria-hidden="true"
        >
          {/* Soft white painted aura behind Conqui */}
          <circle cx="140" cy="128" r="76" fill="#FFFFFF" opacity="0.88" />
          <path
            d="M72 95C88 55 142 42 184 60C222 76 230 130 208 168C186 206 132 214 94 192C60 172 56 125 72 95Z"
            stroke="#FFFFFF"
            strokeWidth="6"
          />

          {/* Small decorative lavender dashes (top, left, right, bottom) */}
          <path d="M139 26V42" stroke="#E4D2FF" strokeWidth="6" strokeLinecap="round" />
          <path d="M36 125H54" stroke="#E4D2FF" strokeWidth="6" strokeLinecap="round" />
          <path d="M226 124H246" stroke="#E4D2FF" strokeWidth="6" strokeLinecap="round" />
          <path d="M141 210V226" stroke="#E4D2FF" strokeWidth="5" strokeLinecap="round" />

          {/* Top-left arrow */}
          <path
            d="M28 24C48 34 68 48 84 65M84 65L86 42M84 65L60 60"
            stroke="#E4D2FF"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Top-right arrow (black in Mi Progreso, lavender in Mis Desafíos) */}
          <path
            d="M254 18C232 28 208 44 192 61M192 61L191 38M192 61L214 63"
            stroke={isBottomLeftBlack ? '#E4D2FF' : '#1A1A1A'}
            strokeWidth={isBottomLeftBlack ? 6.5 : 7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Bottom-left arrow (black in Mis Desafíos, lavender in Mi Progreso) */}
          <path
            d="M26 230C42 204 62 186 83 173M83 173L58 176M83 173L84 198"
            stroke={isBottomLeftBlack ? '#1A1A1A' : '#E4D2FF'}
            strokeWidth={isBottomLeftBlack ? 7 : 6.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Bottom-right arrow */}
          <path
            d="M252 226C236 202 216 184 196 171M196 171L220 173M196 171L201 196"
            stroke="#E4D2FF"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <div className="empty-tab__conqui">
          <div className="empty-tab__conqui-ring" />
        </div>
      </div>

      <div className="empty-tab__btn">
        <Button id={buttonId} onClick={onStart}>Comenzar</Button>
      </div>
    </div>
  );
}
