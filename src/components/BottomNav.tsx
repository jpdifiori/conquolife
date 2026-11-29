import { Icon } from './Icon';
import './BottomNav.css';

export type TabId = 'inicio' | 'desafios' | 'conqui' | 'progreso' | 'diario';

interface BottomNavProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
}

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'inicio', label: 'Inicio', icon: 'home' },
  { id: 'desafios', label: 'Mis Desafíos', icon: 'challenges' },
  { id: 'progreso', label: 'Mi Progreso', icon: 'progress' },
  { id: 'diario', label: 'Mi Diario', icon: 'diary' },
];

/** Exact Figma compound brush spiral behind active tab icon (Inicio _ Boceto 1.svg #3) */
function ActiveSwirlBadge() {
  return (
    <svg className="bottom-nav__swirl" viewBox="0 0 48 42" fill="none" aria-hidden="true">
      <path
        d="M24.14 40.164C20.77 40.104 18.02 39.114 15.03 38.244C13.94 37.924 12.65 38.434 11.58 37.974C10.32 37.434 10.34 35.914 9.47 35.044C4.26 30.644 1.38 23.864 2.91 17.044C3.97 12.334 6.53 8.434 10.45 5.714C13.63 3.514 17.27 1.934 21.16 1.504C21.98 1.414 22.04 2.814 22 3.554C25.49 3.384 28.87 3.054 32.39 3.584C40.77 4.864 46.43 9.614 46.02 18.704C45.75 24.544 43.31 30.214 39.21 34.424C35.11 38.634 29.86 40.244 24.14 40.144V40.164ZM21.42 3.714C22.02 3.614 21.67 2.004 21.16 2.114C16.71 3.014 12.4 4.834 9.02 8.234C12.65 5.884 16.8 4.454 21.42 3.714ZM42.1 25.944C44.7 20.094 45.05 11.434 38.03 8.284C36.83 7.744 35.7 7.084 34.34 7.154C36.95 8.834 39.07 11.034 40.52 13.824C41.33 14.694 41.78 15.754 41.72 16.974C42.6 19.934 42.46 22.834 42.09 25.944H42.1ZM5.94 23.494C7.39 18.134 8.44 14.824 11.59 10.494C7.01 12.994 3.96 18.214 5.94 23.494Z"
        fill="#D1FF74"
      />
    </svg>
  );
}

export function BottomNav({ activeTab, onTabChange }: BottomNavProps) {
  const renderTab = (tab: { id: TabId; label: string; icon: string }) => {
    const isActive = activeTab === tab.id;
    return (
      <button
        key={tab.id}
        type="button"
        className={`bottom-nav__tab ${isActive ? 'bottom-nav__tab--active' : ''}`}
        onClick={() => onTabChange(tab.id)}
        aria-label={tab.label}
        aria-current={isActive ? 'page' : undefined}
      >
        <span className="bottom-nav__tab-icon">
          {isActive && <ActiveSwirlBadge />}
          <Icon name={tab.icon} size={24} />
        </span>
        <span className="bottom-nav__tab-label">{tab.label}</span>
      </button>
    );
  };

  const isConquiActive = activeTab === 'conqui';

  return (
    <nav className="bottom-nav" aria-label="Navegación principal">
      {/* Three-piece sculpted dark bar background with symmetric 50/50 wings & C1-tangent notch */}
      <div className="bottom-nav__bg" aria-hidden="true">
        <div className="bottom-nav__bg-wing bottom-nav__bg-wing--left" />
        <svg
          className="bottom-nav__bg-notch"
          viewBox="0 0 80 76"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M-1 0H3.06A6 6 0 0 1 8.67 8.13A33.5 33.5 0 1 0 71.33 8.13A6 6 0 0 1 76.94 0H81V76H-1Z"
            fill="#1A1A1A"
          />
        </svg>
        <div className="bottom-nav__bg-wing bottom-nav__bg-wing--right" />
      </div>

      {/* Unmasked foreground interactive layer */}
      <div className="bottom-nav__items">
        <div className="bottom-nav__group bottom-nav__group--left">
          {TABS.slice(0, 2).map(renderTab)}
        </div>

        {/* Center floating Conqui mascot (Exact Figma coordinates: Inicio _ Boceto 1.svg #6-#9) */}
        <button
          type="button"
          className="bottom-nav__conqui"
          onClick={() => onTabChange('conqui')}
          aria-label="Conqui"
          aria-current={isConquiActive ? 'page' : undefined}
        >
          <svg
            className="bottom-nav__conqui-svg"
            viewBox="0 0 56 56"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="28" cy="28" r="28" fill="#D2B3FF" />
            <ellipse cx="27.916" cy="27.583" rx="13.271" ry="13.164" fill="#D1FF74" />
            <path
              d="M28 10C18.06 10 10 18.06 10 28C10 37.94 18.06 46 28 46C37.94 46 46 37.94 46 28C46 18.06 37.94 10 28 10ZM28 37.24C22.895 37.24 18.76 33.105 18.76 28C18.76 22.895 22.895 18.76 28 18.76C33.105 18.76 37.24 22.895 37.24 28C37.24 33.105 33.105 37.24 28 37.24Z"
              fill="#1A1A1A"
            />
            <circle cx="28" cy="28" r="6.165" fill="#1A1A1A" />
            <g key={activeTab} className="bottom-nav__conqui-orbit">
              <path
                className={`bottom-nav__conqui-smile-arc ${isConquiActive ? 'bottom-nav__conqui-smile-arc--active' : ''}`}
                d="M27.821 51C26.237 51 24.657 50.842 23.118 50.533C22.45 50.4 22.014 49.752 22.153 49.085C22.286 48.422 22.94 47.99 23.613 48.127C26.365 48.682 29.281 48.682 32.033 48.127C32.706 47.99 33.355 48.422 33.493 49.085C33.627 49.747 33.196 50.396 32.528 50.533C30.989 50.842 29.41 51 27.826 51H27.821Z"
                fill="#1A1A1A"
              />
            </g>
          </svg>
        </button>

        <div className="bottom-nav__group bottom-nav__group--right">
          {TABS.slice(2).map(renderTab)}
        </div>
      </div>
    </nav>
  );
}
