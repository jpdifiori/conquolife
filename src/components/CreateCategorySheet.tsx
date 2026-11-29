import { useState, useRef, useCallback } from 'react';
import { Icon } from './Icon';
import { animateElementClose, useHorizontalCarousel } from '../lib/motion';
import {
  buildCategoryFilterPills,
  type AreaSlug,
  type UserCategory,
} from '../types/conquo';

const CATEGORY_ICON_CHOICES: { id: string; label: string }[] = [
  { id: 'sparkle-star', label: 'Propósito' },
  { id: 'palette', label: 'Creatividad' },
  { id: 'challenges', label: 'Carrera' },
  { id: 'heart', label: 'Energía' },
  { id: 'tulip', label: 'Crecimiento' },
  { id: 'coin', label: 'Proyectos' },
];

const CATEGORY_COLOR_CHOICES: { hex: string; name: string }[] = [
  { hex: '#9664F4', name: 'Violeta' },
  { hex: '#3598FF', name: 'Azul' },
  { hex: '#08B84F', name: 'Verde' },
  { hex: '#FFAE5C', name: 'Ámbar' },
  { hex: '#FF786C', name: 'Coral' },
];

/**
 * Shared Horizontal Category Filter Strip + "+" Add Category Button.
 * Reused across Mis Desafíos (Desafíos & Objetivos) and Mi Progreso.
 */
export function CategoryFilterStrip({
  activeFilter,
  onSelectFilter,
  customCategories = [],
  onOpenCreateCategory,
}: {
  activeFilter: 'all' | AreaSlug;
  onSelectFilter: (next: 'all' | AreaSlug) => void;
  customCategories?: UserCategory[];
  onOpenCreateCategory?: () => void;
}) {
  const pills = buildCategoryFilterPills(customCategories);
  const filterStrip = useHorizontalCarousel({
    itemCount: pills.length,
    snapAlign: 'start',
    loop: false,
  });

  return (
    <div className="fig-filter-strip-row">
      <div
        ref={filterStrip.trackRef}
        className="fig-filter-pills fig-filter-pills--with-plus"
        onPointerDown={filterStrip.dragHandlers.onPointerDown}
        onPointerMove={filterStrip.dragHandlers.onPointerMove}
        onPointerUp={e => filterStrip.finishMouseDrag(e)}
        onPointerCancel={e => filterStrip.finishMouseDrag(e)}
        onClickCapture={filterStrip.dragHandlers.onClickCapture}
      >
        {pills.map(f => (
          <button
            key={f.id}
            type="button"
            className={`fig-filter-pill ${activeFilter === f.id ? 'fig-filter-pill--active' : ''}`}
            onClick={() => onSelectFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {onOpenCreateCategory && (
        <button
          type="button"
          id="btn-add-category-pill"
          className="fig-filter-plus-btn"
          onClick={onOpenCreateCategory}
          aria-label="Crear nueva categoría"
          title="Crear nueva categoría"
        >
          <Icon name="plus" size={16} />
        </button>
      )}
    </div>
  );
}

/**
 * Shared Bottom Sheet to create (and optionally remove) custom user categories (+).
 * Persists in conquo_obj.user_categories.
 */
export function CreateCategorySheet({
  existingCategories = [],
  onCreateCategory,
  onDeleteCategory,
  onClose,
}: {
  existingCategories?: UserCategory[];
  onCreateCategory: (params: {
    name: string;
    description?: string;
    icon?: string;
    color?: string;
    subtopicTitles?: string[];
  }) => Promise<{ category: UserCategory | null; error?: string }>;
  onDeleteCategory?: (categoryId: string) => Promise<void>;
  onClose: () => void;
}) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [icon, setIcon] = useState<string>('sparkle-star');
  const [color, setColor] = useState<string>('#9664F4');
  const [subtopicsText, setSubtopicsText] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const requestClose = useCallback(() => {
    void animateElementClose(backdropRef.current, onClose);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setErrorMsg('Ingresá al menos 2 letras para el nombre de la categoría.');
      nameInputRef.current?.focus();
      return;
    }
    if (saving) return;

    setSaving(true);
    setErrorMsg('');
    const subtopicTitles = subtopicsText
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    const res = await onCreateCategory({
      name: trimmed,
      description: description.trim() || undefined,
      icon,
      color,
      subtopicTitles: subtopicTitles.length > 0 ? subtopicTitles : undefined,
    });
    setSaving(false);

    if (!res.category) {
      setErrorMsg(res.error || 'No se pudo crear la categoría.');
      return;
    }

    onClose();
  };

  return (
    <div
      className="fig-subsheet-backdrop create-category-backdrop"
      ref={backdropRef}
      onClick={requestClose}
    >
      <div
        className="fig-subsheet fig-edit-challenge-sheet create-category-sheet"
        id="create-category-sheet"
        onClick={e => e.stopPropagation()}
      >
        <div className="obj-sheet__handle">
          <div className="obj-sheet__handle-pill" />
        </div>

        <h3 className="fig-subsheet__title" id="create-category-heading">
          Creá una<br />
          <strong>nueva categoría.</strong>
        </h3>

        <div className="fig-sheet-lime-line" />

        <form
          className="fig-edit-challenge-form"
          aria-labelledby="create-category-heading"
          noValidate
          onSubmit={handleSubmit}
        >
          <div className="fig-edit-field-group">
            <label htmlFor="input-new-category-name" className="fig-delete-reasons__label">
              Nombre de la categoría *
            </label>
            <input
              ref={nameInputRef}
              id="input-new-category-name"
              name="category_name"
              type="text"
              required
              maxLength={32}
              className="fig-underline-input"
              placeholder="Ej: Carrera, Estudios, Espiritualidad..."
              value={name}
              aria-invalid={errorMsg ? 'true' : 'false'}
              onChange={e => {
                setName(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) {
                  e.preventDefault();
                }
              }}
              autoFocus
            />
          </div>

          <div className="fig-edit-field-group">
            <label htmlFor="input-new-category-desc" className="fig-delete-reasons__label">
              Descripción breve
            </label>
            <textarea
              id="input-new-category-desc"
              name="category_description"
              rows={2}
              maxLength={140}
              className="fig-edit-textarea"
              placeholder="¿Qué aspectos de tu vida querés agrupar en esta área?"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>

          <fieldset className="fig-edit-fieldset">
            <legend className="fig-delete-reasons__label">Ícono de la categoría</legend>
            <div className="fig-edit-radio-pills">
              {CATEGORY_ICON_CHOICES.map(opt => {
                const radioId = `cat-icon-${opt.id}`;
                const checked = icon === opt.id;
                return (
                  <div key={opt.id} className="fig-edit-radio-item">
                    <input
                      type="radio"
                      id={radioId}
                      name="category_icon"
                      value={opt.id}
                      checked={checked}
                      onChange={() => setIcon(opt.id)}
                      className="visually-hidden-input"
                    />
                    <label
                      htmlFor={radioId}
                      className={`fig-edit-choice-pill fig-edit-choice-pill--icon ${
                        checked ? 'fig-edit-choice-pill--active' : ''
                      }`}
                    >
                      <Icon name={opt.id} size={15} />
                      <span>{opt.label}</span>
                    </label>
                  </div>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="fig-edit-fieldset">
            <legend className="fig-delete-reasons__label">Color distintivo</legend>
            <div className="fig-edit-radio-pills">
              {CATEGORY_COLOR_CHOICES.map(c => {
                const radioId = `cat-color-${c.hex.slice(1)}`;
                const checked = color === c.hex;
                return (
                  <div key={c.hex} className="fig-edit-radio-item">
                    <input
                      type="radio"
                      id={radioId}
                      name="category_color"
                      value={c.hex}
                      checked={checked}
                      onChange={() => setColor(c.hex)}
                      className="visually-hidden-input"
                    />
                    <label
                      htmlFor={radioId}
                      className={`fig-edit-choice-pill fig-edit-choice-pill--icon ${
                        checked ? 'fig-edit-choice-pill--active' : ''
                      }`}
                    >
                      <span
                        className="create-category-color-dot"
                        style={{ backgroundColor: c.hex }}
                        aria-hidden="true"
                      />
                      <span>{c.name}</span>
                    </label>
                  </div>
                );
              })}
            </div>
          </fieldset>

          <div className="fig-edit-field-group">
            <label htmlFor="input-new-category-subtopics" className="fig-delete-reasons__label">
              Temas o enfoques (opcional, separados por coma)
            </label>
            <input
              id="input-new-category-subtopics"
              name="category_subtopics"
              type="text"
              className="fig-underline-input"
              placeholder="Ej: Liderazgo, Cursos, Proyectos propios"
              value={subtopicsText}
              onChange={e => setSubtopicsText(e.target.value)}
            />
          </div>

          {errorMsg && (
            <p className="profile-inline-error" role="alert">
              {errorMsg}
            </p>
          )}

          {existingCategories.length > 0 && onDeleteCategory && (
            <div className="create-category-existing">
              <span className="fig-delete-reasons__label">Tus categorías creadas</span>
              <div className="create-category-existing__list">
                {existingCategories.map(cat => (
                  <div key={cat.id} className="create-category-existing__chip">
                    <Icon name={cat.icon || 'sparkle-star'} size={14} />
                    <span>{cat.name}</span>
                    <button
                      type="button"
                      onClick={() => void onDeleteCategory(cat.id)}
                      aria-label={`Eliminar categoría ${cat.name}`}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="fig-sheet-lime-line" />

          <div className="fig-sheet-pill-actions">
            <button
              type="submit"
              id="btn-submit-create-category"
              className="fig-sheet-dark-pill"
              disabled={saving}
            >
              {saving ? 'Creando...' : 'Crear categoría'}
            </button>
            <button type="button" className="fig-sheet-outline-pill" onClick={requestClose}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
