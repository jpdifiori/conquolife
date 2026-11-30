import { Icon } from './Icon';
import type { TabId } from './BottomNav';
import {
  resolveLevelFromXp,
  resolveNextLevelProgress,
  type UserGamification,
} from '../types/conquo';

interface DesktopSidebarProps {
  activeTab: TabId;
  showProfile: boolean;
  conquiOpen: boolean;
  firstName: string;
  lastName?: string;
  email?: string;
  avatarUrl?: string | null;
  activeChallengesCount: number;
  diaryNotesCount: number;
  gamification: UserGamification;
  onSelectTab: (tab: TabId) => void;
  onToggleConqui: () => void;
  onNewObjective: () => void;
  onOpenProfile: () => void;
  onToggleMobilePreview?: () => void;
}

const SIDEBAR_ITEMS: { id: Exclude<TabId, 'conqui'>; label: string; icon: string }[] = [
  { id: 'inicio', label: 'Inicio', icon: 'home' },
  { id: 'desafios', label: 'Mis Desafíos', icon: 'challenges' },
  { id: 'progreso', label: 'Mi Progreso', icon: 'progress' },
  { id: 'diario', label: 'Mi Diario', icon: 'diary' },
];

export function DesktopSidebar({
  activeTab,
  showProfile,
  conquiOpen,
  firstName,
  lastName = '',
  email = '',
  avatarUrl,
  activeChallengesCount,
  diaryNotesCount,
  gamification,
  onSelectTab,
  onToggleConqui,
  onNewObjective,
  onOpenProfile,
  onToggleMobilePreview,
}: DesktopSidebarProps) {
  const levelDef = resolveLevelFromXp(gamification.xp);
  const nextProgress = resolveNextLevelProgress(gamification.xp);
  const fullName = `${firstName} ${lastName}`.trim() || firstName;

  return (
    <aside className="desktop-sidebar" aria-label="Barra lateral de Conquo">
      <div className="desktop-sidebar__brand">
        <button
          type="button"
          className="desktop-sidebar__logo-btn"
          onClick={() => onSelectTab('inicio')}
        >
          <img src="/favicon.svg" alt="" className="desktop-sidebar__logo" draggable={false} />
          <div className="desktop-sidebar__brand-text">
            <span className="desktop-sidebar__wordmark">CONQUO</span>
            <span className="desktop-sidebar__badge">Desktop</span>
          </div>
        </button>
      </div>

      <button
        type="button"
        className="desktop-sidebar__new-btn"
        id="btn-desktop-new-objective"
        onClick={onNewObjective}
      >
        <Icon name="plus-circle" size={19} />
        <span>Nuevo Objetivo</span>
      </button>

      <nav className="desktop-sidebar__nav" aria-label="Navegación principal desktop">
        {SIDEBAR_ITEMS.map(item => {
          const isActive = !showProfile && activeTab === item.id;
          const badge =
            item.id === 'desafios' && activeChallengesCount > 0
              ? activeChallengesCount
              : item.id === 'diario' && diaryNotesCount > 0
                ? diaryNotesCount
                : null;

          return (
            <button
              key={item.id}
              type="button"
              id={`desktop-nav-${item.id}`}
              className={`desktop-sidebar__item ${isActive ? 'desktop-sidebar__item--active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
            >
              <span className="desktop-sidebar__item-icon">
                <Icon name={item.icon} size={20} />
              </span>
              <span className="desktop-sidebar__item-label">{item.label}</span>
              {badge !== null && <span className="desktop-sidebar__item-count">{badge}</span>}
            </button>
          );
        })}
      </nav>

      {/* Docked Conqui IA Copilot Toggle */}
      <button
        type="button"
        id="btn-desktop-toggle-conqui"
        className={`desktop-sidebar__conqui-card ${conquiOpen ? 'desktop-sidebar__conqui-card--open' : ''}`}
        aria-pressed={conquiOpen}
        onClick={onToggleConqui}
      >
        <span className="desktop-sidebar__conqui-orb" aria-hidden="true">
          <span className="desktop-sidebar__conqui-eye" />
        </span>
        <span className="desktop-sidebar__conqui-info">
          <strong>Conqui IA</strong>
          <span>{conquiOpen ? 'Panel lateral activo' : 'Abrir copiloto lateral'}</span>
        </span>
        <span className="desktop-sidebar__conqui-pill">{conquiOpen ? 'ON' : 'ABRIR'}</span>
      </button>

      <div className="desktop-sidebar__spacer" />

      {/* Live Gamification Summary Card */}
      <button
        type="button"
        className="desktop-sidebar__xp-card"
        onClick={() => onSelectTab('progreso')}
        title="Ver detalle en Mi Progreso"
      >
        <div className="desktop-sidebar__xp-top">
          <span className="desktop-sidebar__xp-level">Nivel · {levelDef.name}</span>
          <span className="desktop-sidebar__xp-streak">🔥 {gamification.current_streak}d</span>
        </div>
        <div className="desktop-sidebar__xp-track" aria-hidden="true">
          <div
            className="desktop-sidebar__xp-fill"
            style={{ width: `${nextProgress.nextLevel ? nextProgress.progressPct : 100}%` }}
          />
        </div>
        <div className="desktop-sidebar__xp-meta">
          <strong>{gamification.xp} XP</strong>
          <span>
            {nextProgress.nextLevel
              ? `Próximo: ${nextProgress.nextLevel.name}`
              : 'Nivel máximo alcanzado'}
          </span>
        </div>
      </button>

      {/* Profile + Mobile Preview Switcher */}
      <div className="desktop-sidebar__footer">
        <button
          type="button"
          id="btn-desktop-open-profile"
          className={`desktop-sidebar__profile ${showProfile ? 'desktop-sidebar__profile--active' : ''}`}
          aria-current={showProfile ? 'page' : undefined}
          onClick={onOpenProfile}
        >
          <span className="desktop-sidebar__avatar">
            {avatarUrl ? (
              <img src={avatarUrl} alt={fullName} draggable={false} />
            ) : (
              <Icon name="user" size={18} />
            )}
          </span>
          <span className="desktop-sidebar__user-meta">
            <strong>{fullName}</strong>
            <span>{email || 'Mi Perfil y ajustes'}</span>
          </span>
        </button>

        {onToggleMobilePreview && (
          <button
            type="button"
            id="btn-switch-to-mobile-home"
            className="desktop-viewport-switch"
            onClick={onToggleMobilePreview}
            title="Previsualizar cómo se ve en celular"
          >
            <span>📱 Ver versión Mobile</span>
          </button>
        )}
      </div>
    </aside>
  );
}
