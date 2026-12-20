import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Icon } from '../../../components/Icon';
import { Button } from '../../../components/Button';
import { animateElementClose } from '../../../lib/motion';
import { startSpanishSpeechDictation, type SpeechSessionHandle } from '../../../lib/speech';
import {
  formatShortDayMonth,
  formatSpanishLongDate,
  getDiaryNoteDateStr,
  type AreaLabel,
  type DiaryNote,
  type UserCategory,
} from '../../../types/conquo';

interface DiarioTabProps {
  notes: DiaryNote[];
  customCategories?: UserCategory[];
  selectedDate: string;
  initialNoteId?: string | null;
  onClearInitialNoteId?: () => void;
  onDiscussNoteWithConqui?: (prompt: string) => void;
  onOpenCreateCategory?: () => void;
  onSelectDate?: (dateStr: string) => void;
  onCreateNote: (params: {
    note_type: 'guided' | 'flash';
    category: AreaLabel | null;
    title?: string;
    content?: string;
    answers?: Record<string, string>;
    intensity?: 'baja' | 'media' | 'alta' | null;
    note_date?: string;
  }) => Promise<void>;
  onUpdateNote: (
    noteId: string,
    updates: {
      category?: AreaLabel | null;
      is_favorite?: boolean;
      title?: string;
      content?: string;
      answers?: Record<string, string>;
    }
  ) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

const CATEGORY_CARDS: {
  id: string;
  category: AreaLabel | null;
  title: string;
  desc: string;
  icon: string;
  markFavorite?: boolean;
}[] = [
  {
    id: 'relaciones',
    category: 'Relaciones',
    title: 'Relaciones',
    desc: 'Inspiraciones sobre tus vínculos',
    icon: 'tulip',
  },
  {
    id: 'bienestar',
    category: 'Bienestar',
    title: 'Bienestar',
    desc: 'Escribí hoy sobre tu ánimo',
    icon: 'heart',
  },
  {
    id: 'finanzas',
    category: 'Finanzas',
    title: 'Finanzas',
    desc: 'Anota para ahorrar o invertir',
    icon: 'finance-arrows',
  },
  {
    id: 'favoritos',
    category: null,
    title: 'Favoritos',
    desc: 'Tus inspiraciones guardadas',
    icon: 'sparkle-star',
    markFavorite: true,
  },
];

const MOOD_OPTIONS: {
  id: string;
  label: string;
  intensity: 'alta' | 'media' | 'baja';
  mouthPath: string;
  eyesType: 'squint' | 'dots';
}[] = [
  { id: 'malestar', label: 'Malestar', intensity: 'alta', mouthPath: 'M9 16l1.5-1.2L12 16l1.5-1.2L15 16', eyesType: 'squint' },
  { id: 'desanimo', label: 'Desánimo', intensity: 'media', mouthPath: 'M9 16.2c.9-1.2 2-1.8 3-1.8s2.1.6 3 1.8', eyesType: 'dots' },
  { id: 'neutralidad', label: 'Neutralidad', intensity: 'baja', mouthPath: 'M9 15.2h6', eyesType: 'dots' },
  { id: 'alegria', label: 'Alegría', intensity: 'media', mouthPath: 'M9 14.5c.8 1.4 1.9 2 3 2s2.2-.6 3-2', eyesType: 'dots' },
  { id: 'diversion', label: 'Diversión', intensity: 'alta', mouthPath: 'M8.5 14c.8 2.2 2 3 3.5 3s2.7-.8 3.5-3H8.5z', eyesType: 'dots' },
];

const FEELING_TAGS = [
  { label: 'Produces bien', tone: 'peach' },
  { label: 'Sientes gratitud', tone: 'yellow' },
  { label: 'Te inspiras', tone: 'coral' },
  { label: 'Sientes motivación', tone: 'coral' },
  { label: 'Tienes energía', tone: 'yellow' },
  { label: 'Sintonizas bien', tone: 'peach' },
  { label: 'Sientes satisfacción', tone: 'yellow' },
  { label: 'Miras lo positivo', tone: 'peach' },
  { label: 'Todo organizado', tone: 'yellow' },
  { label: 'Sientes alivio', tone: 'coral' },
] as const;

function splitDateAndYear(dateInput?: string | Date): { dayMonth: string; yearTime: string } {
  const d =
    typeof dateInput === 'string'
      ? new Date(dateInput.length === 10 ? `${dateInput}T12:00:00` : dateInput)
      : dateInput || new Date();
  const full = formatSpanishLongDate(d); // "Jueves 11 de mayo de 2026"
  const withoutYear = full.replace(/\s+de\s+\d{4}$/, '');
  const now = new Date();
  const hh = String(d.getHours() || now.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes() || now.getMinutes()).padStart(2, '0');
  return {
    dayMonth: withoutYear,
    yearTime: `${d.getFullYear()} | ${hh}:${mm} h`,
  };
}

export function DiarioTab({
  notes,
  customCategories = [],
  selectedDate,
  initialNoteId,
  onClearInitialNoteId,
  onDiscussNoteWithConqui,
  onOpenCreateCategory,
  onSelectDate,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
}: DiarioTabProps) {
  const allCategoryCards = useMemo(() => {
    const base = CATEGORY_CARDS.slice(0, 3);
    const custom = customCategories.map(cat => ({
      id: cat.slug,
      category: cat.name as AreaLabel,
      title: cat.name,
      desc: (cat.description || 'Reflexiones e ideas sobre esta área').slice(0, 44),
      icon: cat.icon || 'sparkle-star',
      markFavorite: false,
    }));
    const fav = CATEGORY_CARDS[3];
    return [...base, ...custom, fav];
  }, [customCategories]);

  const allCategoryLabels = useMemo<AreaLabel[]>(() => {
    const labels: AreaLabel[] = ['Relaciones', 'Bienestar', 'Finanzas'];
    for (const cat of customCategories) {
      if (!labels.includes(cat.name)) labels.push(cat.name);
    }
    return labels;
  }, [customCategories]);
  const [wizardStep, setWizardStep] = useState<null | 'category' | 'mood' | 'editor'>(null);
  const [wizardDir, setWizardDir] = useState<'forward' | 'backward'>('forward');
  const wizardBackdropRef = useRef<HTMLDivElement>(null);
  const detailBackdropRef = useRef<HTMLDivElement>(null);
  const filterBackdropRef = useRef<HTMLDivElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  const closeWizardSheet = useCallback(() => {
    void animateElementClose(wizardBackdropRef.current, () => setWizardStep(null));
  }, []);

  const closeDetailSheet = useCallback(() => {
    void animateElementClose(detailBackdropRef.current, () => setSelectedNoteId(null));
  }, []);

  const closeFilterSheet = useCallback(() => {
    void animateElementClose(filterBackdropRef.current, () => setShowFilterSheet(false));
  }, []);
  const [viewAllDates, setViewAllDates] = useState<boolean>(false);
  const [isFlashMode, setIsFlashMode] = useState<boolean>(false);
  const [selectedCatId, setSelectedCatId] = useState<string>('relaciones');
  const [selectedMood, setSelectedMood] = useState<string>('alegria');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [noteTitle, setNoteTitle] = useState<string>('');
  const [noteBody, setNoteBody] = useState<string>('');
  const [customTagInput, setCustomTagInput] = useState<string>('');
  const [showTagInput, setShowTagInput] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  // Voice dictation in Note Editor (flow_13_s8.png)
  const [dictating, setDictating] = useState<boolean>(false);
  const recRef = useRef<SpeechSessionHandle | null>(null);

  // Detail Sheet (Flow 15: flow_15_s2.png)
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [detailTitle, setDetailTitle] = useState<string>('');
  const [detailBody, setDetailBody] = useState<string>('');
  const [detailCat, setDetailCat] = useState<AreaLabel | null>(null);
  const [detailTagText, setDetailTagText] = useState<string>('');

  // Filter Sheet (Flow 14: flow_14_s2.png)
  const [showFilterSheet, setShowFilterSheet] = useState<boolean>(false);
  const [filterArea, setFilterArea] = useState<'all' | AreaLabel>('all');
  const [filterFavoritesOnly, setFilterFavoritesOnly] = useState<boolean>(false);
  const [filterFlashOnly, setFilterFlashOnly] = useState<boolean>(false);
  const [filterKeyword, setFilterKeyword] = useState<string>('');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [filterTag, setFilterTag] = useState<string>('');

  useEffect(() => {
    return () => recRef.current?.stop();
  }, []);

  // Clicking any day in WeekCalendar focuses Mi Diario on that selected date
  useEffect(() => {
    setViewAllDates(false);
  }, [selectedDate]);

  // Open target note immediately when navigated from "Retomá tu última nota" on Inicio
  useEffect(() => {
    if (!initialNoteId) return;
    const found = notes.find(n => n.id === initialNoteId);
    if (found) {
      setViewAllDates(true);
      setSelectedNoteId(found.id);
      setDetailTitle(
        found.title || (found.note_type === 'flash' ? 'Nota Instantánea' : 'Reflexión del día')
      );
      setDetailBody(found.content || '');
      setDetailCat(found.category);
      setDetailTagText(found.answers?.['Sensaciones y etiquetas'] || '');
    }
    onClearInitialNoteId?.();
  }, [initialNoteId, notes, onClearInitialNoteId]);

  const selectedDateFormatted = useMemo(
    () => formatSpanishLongDate(selectedDate),
    [selectedDate]
  );
  const selectedShortLabel = useMemo(
    () => formatShortDayMonth(selectedDate),
    [selectedDate]
  );
  const selectedNote = notes.find(n => n.id === selectedNoteId) || null;

  const hasCustomRangeFilter = Boolean(
    filterDateFrom || filterDateTo || filterFavoritesOnly || filterFlashOnly
  );

  const filteredNotes = useMemo(() => {
    return notes.filter(n => {
      const noteDateKey = getDiaryNoteDateStr(n);
      if (filterDateFrom || filterDateTo) {
        if (filterDateFrom && noteDateKey < filterDateFrom) return false;
        if (filterDateTo && noteDateKey > filterDateTo) return false;
      } else if (!viewAllDates && !filterFavoritesOnly && !filterFlashOnly && noteDateKey !== selectedDate) {
        return false;
      }

      if (filterFavoritesOnly && !n.is_favorite) return false;
      if (filterFlashOnly && n.note_type !== 'flash') return false;
      if (filterArea !== 'all' && n.category !== filterArea) return false;
      if (filterTag.trim()) {
        const tagsStr = JSON.stringify(n.answers || {}).toLowerCase();
        if (!tagsStr.includes(filterTag.trim().toLowerCase())) return false;
      }
      if (filterKeyword.trim()) {
        const kw = filterKeyword.trim().toLowerCase();
        const hay = `${n.title || ''} ${n.content || ''} ${JSON.stringify(n.answers || '')}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [
    notes,
    selectedDate,
    viewAllDates,
    filterFavoritesOnly,
    filterFlashOnly,
    filterArea,
    filterDateFrom,
    filterDateTo,
    filterTag,
    filterKeyword,
  ]);

  const latestOtherNoteDate = useMemo(() => {
    const other = notes.find(n => getDiaryNoteDateStr(n) !== selectedDate);
    return other ? getDiaryNoteDateStr(other) : null;
  }, [notes, selectedDate]);

  const instantNotes = filteredNotes.filter(n => n.note_type === 'flash' && !n.category);
  const categorizedNotes = filteredNotes.filter(n => !(n.note_type === 'flash' && !n.category));

  const openNoteWizard = () => {
    setIsFlashMode(false);
    setSelectedCatId('relaciones');
    setSelectedMood('alegria');
    setSelectedTags([]);
    setNoteTitle('');
    setNoteBody('');
    setCustomTagInput('');
    setShowTagInput(false);
    setWizardDir('forward');
    setWizardStep('category');
  };

  const openFlashQuick = () => {
    setIsFlashMode(true);
    setSelectedMood('neutralidad');
    setSelectedTags([]);
    setNoteTitle('');
    setNoteBody('');
    setCustomTagInput('');
    setShowTagInput(false);
    setWizardDir('forward');
    setWizardStep('editor');
  };

  const toggleTag = (tag: string) => {
    setSelectedTags(prev =>
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    );
  };

  const handleToggleDictation = () => {
    if (dictating) {
      recRef.current?.stop();
      setDictating(false);
      return;
    }
    const session = startSpanishSpeechDictation({
      onTranscript: txt => setNoteBody(prev => (prev ? `${prev} ${txt}` : txt)),
      onEnd: () => setDictating(false),
    });
    if (session) {
      recRef.current = session;
      setDictating(true);
    }
  };

  const handleCreateNoteSubmit = async () => {
    if ((!noteTitle.trim() && !noteBody.trim()) || saving) return;
    setSaving(true);
    recRef.current?.stop();
    setDictating(false);

    const pickedCard = allCategoryCards.find(c => c.id === selectedCatId);
    const moodDef = MOOD_OPTIONS.find(m => m.id === selectedMood);

    const metadataAnswers: Record<string, string> = {};
    if (!isFlashMode && moodDef) {
      metadataAnswers['Estado de ánimo'] = moodDef.label;
    }
    if (selectedTags.length > 0) {
      metadataAnswers['Sensaciones y etiquetas'] = selectedTags.join(', ');
    }

    await onCreateNote({
      note_type: isFlashMode ? 'flash' : 'guided',
      category: isFlashMode ? null : pickedCard?.category ?? 'Bienestar',
      title: noteTitle.trim() || (isFlashMode ? 'Nota instantánea' : moodDef?.label || 'Nota del día'),
      content: noteBody.trim(),
      answers: metadataAnswers,
      intensity: isFlashMode ? null : moodDef?.intensity ?? 'media',
      note_date: selectedDate,
    });

    setSaving(false);
    setWizardStep(null);
  };

  const openNoteDetail = (note: DiaryNote) => {
    setSelectedNoteId(note.id);
    setDetailTitle(
      note.title || (note.note_type === 'flash' ? 'Nota Instantánea' : 'Reflexión del día')
    );
    setDetailBody(note.content || '');
    setDetailCat(note.category);
    setDetailTagText(note.answers?.['Sensaciones y etiquetas'] || '');
  };

  const progressFilledCount =
    wizardStep === 'category' ? 1 : wizardStep === 'mood' ? 3 : 4;

  const { dayMonth: editorDayMonth, yearTime: editorYearTime } = splitDateAndYear(selectedDate);

  return (
    <div className="diario-tab">
      <div className="diario-tab__top-row">
        <p className="diario-tab__heading">
          Despejá <strong>tu mente</strong><br />
          ahora.
        </p>

        {notes.length > 0 && (
          <button
            type="button"
            className="fig-diary-filter-btn"
            onClick={() => setShowFilterSheet(true)}
            aria-label="Filtrar notas"
          >
            <Icon name="filter" size={18} />
          </button>
        )}
      </div>

      <div className="diario-tab__cta-row">
        <button
          type="button"
          className={`diario-tab__card ${wizardStep && !isFlashMode ? 'diario-tab__card--active' : ''}`}
          id="btn-crear-nota"
          onClick={openNoteWizard}
        >
          <div className="diario-tab__card-icon">
            <Icon name="pen-diary" size={20} />
          </div>
          <div className="diario-tab__card-content">
            <span className="diario-tab__card-title">Crear una nueva nota</span>
            <span className="diario-tab__card-date">{selectedDateFormatted}</span>
          </div>
          <span className="diario-tab__card-arrow">
            <Icon name="arrow-right" size={20} />
          </span>
        </button>

        <button
          type="button"
          className={`diario-tab__card diario-tab__card--flash ${
            wizardStep && isFlashMode ? 'diario-tab__card--active' : ''
          }`}
          id="btn-crear-nota-rapida"
          onClick={openFlashQuick}
        >
          <div className="diario-tab__card-icon diario-tab__card-icon--flash">
            <Icon name="flash-book" size={20} />
          </div>
          <div className="diario-tab__card-content">
            <span className="diario-tab__card-title">Nota rápida</span>
            <span className="diario-tab__card-date">Escribí directo sin elegir categoría</span>
          </div>
          <span className="diario-tab__card-arrow">
            <Icon name="arrow-right" size={20} />
          </span>
        </button>
      </div>

      {/* Date Context Bar linking WeekCalendar selection <-> Diary Notes */}
      {notes.length > 0 && (
        <div className="diario-date-context-bar">
          <span className="diario-date-context-bar__label">
            {hasCustomRangeFilter
              ? `Filtro activo (${filteredNotes.length})`
              : viewAllDates
                ? `Todas tus notas (${filteredNotes.length})`
                : `Escrito el ${selectedShortLabel} (${filteredNotes.length})`}
          </span>

          {!hasCustomRangeFilter && (
            <button
              type="button"
              className="diario-date-context-bar__toggle"
              onClick={() => setViewAllDates(prev => !prev)}
            >
              {viewAllDates ? `Ver ${selectedShortLabel}` : `Ver todas (${notes.length})`}
            </button>
          )}
        </div>
      )}

      {/* Empty Selected Day Card when user has notes on other days */}
      {notes.length > 0 && !viewAllDates && !hasCustomRangeFilter && filteredNotes.length === 0 && (
        <div className="diario-empty-day-card">
          <p className="diario-empty-day-card__title">
            No escribiste notas el <strong>{selectedDateFormatted}</strong>.
          </p>
          <div className="diario-empty-day-card__actions">
            <button
              type="button"
              className="diario-empty-day-chip diario-empty-day-chip--primary"
              onClick={openNoteWizard}
            >
              + Escribir en este día
            </button>
            {latestOtherNoteDate && onSelectDate && (
              <button
                type="button"
                className="diario-empty-day-chip"
                onClick={() => onSelectDate(latestOtherNoteDate)}
              >
                Ir a última nota ({formatShortDayMonth(latestOtherNoteDate)})
              </button>
            )}
          </div>
        </div>
      )}

      {/* NOTAS INSTANTÁNEAS (Figma Flow 14: flow_14_s1.png) */}
      {instantNotes.length > 0 && (
        <section className="fig-instant-section">
          <div className="fig-lime-pill-brush">
            <svg viewBox="0 0 230 38" fill="none" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M8 9C42 4 188 4 222 9C227 12 226 25 219 32C211 36 162 35 114 35C62 35 18 36 11 30C4 25 3 12 8 9Z"
                fill="#D1FF74"
              />
            </svg>
            <span>NOTAS INSTÁNTANEAS</span>
          </div>

          <div className="fig-instant-list">
            {instantNotes.map(note => (
              <button
                key={note.id}
                type="button"
                className="fig-instant-card"
                onClick={() => openNoteDetail(note)}
              >
                <span className="fig-instant-card__icon">
                  <Icon name="flash-book" size={20} color="#FFFFFF" />
                </span>
                <span className="fig-instant-card__info">
                  <strong>{note.title || (note.content || '').slice(0, 34) || 'Nota instantánea'}</strong>
                  <span>{formatSpanishLongDate(note.note_date || note.created_at)}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* SAVED / CATEGORIZED NOTES */}
      {categorizedNotes.length > 0 && (
        <section className="fig-instant-section">
          <div className="fig-lime-pill-brush">
            <svg viewBox="0 0 180 38" fill="none" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M8 9C36 4 144 4 172 9C177 12 176 25 169 32C161 36 122 35 88 35C48 35 16 36 10 30C4 25 3 12 8 9Z"
                fill="#D1FF74"
              />
            </svg>
            <span>TUS NOTAS</span>
          </div>

          <div className="diario-tab__notes-list">
            {categorizedNotes.map(note => {
              const preview = note.content || Object.values(note.answers || {})[0] || '';
              return (
                <div
                  key={note.id}
                  className="diario-tab__note-item"
                  onClick={() => openNoteDetail(note)}
                >
                  <div className="diario-tab__note-left">
                    <span className="diario-tab__note-category">
                      {note.is_favorite ? '★ ' : ''}
                      {note.category || 'Favoritos'}
                    </span>
                    <strong className="fig-note-item-title">
                      {note.title || preview.slice(0, 38) || 'Reflexión del día'}
                    </strong>
                    {preview && <span className="diario-tab__note-preview">{preview}</span>}
                    <span className="diario-tab__note-date">
                      {formatSpanishLongDate(note.note_date || note.created_at)}
                    </span>
                  </div>
                  <Icon name="arrow-right" size={16} className="diario-tab__note-arrow" />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Hand-drawn lavender outline clouds (Figma home-diario.png exact match) */}
      <div className="diario-tab__clouds" aria-hidden="true">
        <svg
          viewBox="0 0 393 430"
          fill="none"
          preserveAspectRatio="xMidYMin meet"
          className="diario-tab__cloud-svg"
        >
          {/* Main upper-left lavender cloud with inner loop */}
          <path
            d="M-16 48C14 8 82 2 118 46C146 14 218 20 226 78C268 58 314 92 304 148C294 204 222 222 138 208C104 202 88 168 106 152C124 136 144 162 124 198C104 234 38 250 -18 222"
            stroke="#DEC2FF"
            strokeWidth="25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Lower-right medium cloud */}
          <path
            d="M238 398C216 352 226 266 278 278C294 234 358 228 378 272C402 258 422 292 406 336C392 376 356 392 342 342C326 388 286 404 274 352"
            stroke="#ECD9FF"
            strokeWidth="20"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Lower-left soft cloud */}
          <path
            d="M58 382C40 344 58 296 96 308C112 280 156 284 166 314C192 302 206 338 188 380"
            stroke="#F2E6FF"
            strokeWidth="13"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* ====================================================================
          NOTE CREATION WIZARD SHEET (Figma Flow 13: flow_13_s3..s8.png)
          ==================================================================== */}
      {wizardStep && (
        <div className="obj-sheet-backdrop" ref={wizardBackdropRef} onClick={closeWizardSheet}>
          <div className="obj-sheet fig-diary-sheet" onClick={e => e.stopPropagation()}>
            <div className="fig-diary-sheet__topbar">
              <button
                type="button"
                className="obj-sheet__nav-btn"
                onClick={() => {
                  if (wizardStep === 'editor' && !isFlashMode) {
                    setWizardDir('backward');
                    setWizardStep('mood');
                  } else if (wizardStep === 'mood') {
                    setWizardDir('backward');
                    setWizardStep('category');
                  } else {
                    closeWizardSheet();
                  }
                }}
                aria-label="Volver"
              >
                <Icon name="arrow-left" size={20} />
              </button>

              <div className="fig-diary-segments" aria-hidden="true">
                {[1, 2, 3, 4, 5].map(seg => (
                  <span
                    key={seg}
                    className={`fig-diary-seg ${
                      seg <= progressFilledCount ? 'fig-diary-seg--active' : ''
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                className="obj-sheet__close-btn"
                onClick={closeWizardSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            {/* STEP 1: 2x2 Category Grid + Instant Note CTA (flow_13_s3.png) */}
            {wizardStep === 'category' && (
              <div
                key="diary-step-category"
                className={`obj-sheet__body ${
                  wizardDir === 'forward' ? 'conquo-step-forward' : 'conquo-step-backward'
                }`}
              >
                <h2 className="obj-sheet__serif-heading">
                  Elegí o creá<br />
                  <strong>una categoría.</strong>
                </h2>

                <div className="fig-diary-cat-grid">
                  {allCategoryCards.map(card => {
                    const active = selectedCatId === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        className={`fig-diary-cat-tile ${
                          active ? 'fig-diary-cat-tile--active' : ''
                        }`}
                        onClick={() => {
                          setSelectedCatId(card.id);
                          setWizardDir('forward');
                          setWizardStep('mood');
                        }}
                      >
                        <span className="fig-diary-cat-tile__icon">
                          <Icon name="brush-square" size={56} className="fig-brush-tile-bg" />
                          <Icon name={card.icon} size={26} className="fig-brush-tile-fg" />
                        </span>
                        <strong>{card.title}</strong>
                        <span>{card.desc}</span>
                      </button>
                    );
                  })}

                  {onOpenCreateCategory && (
                    <button
                      type="button"
                      id="btn-diary-add-category"
                      className="fig-diary-cat-tile fig-diary-cat-tile--add"
                      onClick={onOpenCreateCategory}
                    >
                      <span className="fig-diary-cat-tile__icon">
                        <Icon name="brush-square" size={56} className="fig-brush-tile-bg" />
                        <Icon name="plus" size={26} className="fig-brush-tile-fg" />
                      </span>
                      <strong>+ Categoría</strong>
                      <span>Creá un área nueva a tu medida</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  className="fig-create-cat-black-btn"
                  onClick={openFlashQuick}
                  id="btn-nota-flash"
                >
                  <Icon name="grid-plus" size={19} />
                  <span>Crear nota instantánea</span>
                </button>
              </div>
            )}

            {/* STEP 2: Mood Faces + Feeling Tags Grid (flow_13_s5.png & flow_13_s7.png) */}
            {wizardStep === 'mood' && (
              <div
                key="diary-step-mood"
                className={`obj-sheet__body ${
                  wizardDir === 'forward' ? 'conquo-step-forward' : 'conquo-step-backward'
                }`}
              >
                <h2 className="obj-sheet__serif-heading">
                  ¿Cómo <strong>te sentís hoy?</strong>
                </h2>

                <div className="fig-mood-faces-row">
                  {MOOD_OPTIONS.map(m => {
                    const active = selectedMood === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`fig-mood-face-btn ${active ? 'active' : ''}`}
                        onClick={() => setSelectedMood(m.id)}
                      >
                        <span className="fig-mood-face-circle">
                          {active && (
                            <svg
                              className="fig-mood-face-swirl"
                              viewBox="0 0 48 42"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M24.14 40.164C20.77 40.104 18.02 39.114 15.03 38.244C13.94 37.924 12.65 38.434 11.58 37.974C10.32 37.434 10.34 35.914 9.47 35.044C4.26 30.644 1.38 23.864 2.91 17.044C3.97 12.334 6.53 8.434 10.45 5.714C13.63 3.514 17.27 1.934 21.16 1.504C21.98 1.414 22.04 2.814 22 3.554C25.49 3.384 28.87 3.054 32.39 3.584C40.77 4.864 46.43 9.614 46.02 18.704C45.75 24.544 43.31 30.214 39.21 34.424C35.11 38.634 29.86 40.244 24.14 40.144V40.164Z"
                                fill="#D1FF74"
                              />
                            </svg>
                          )}
                          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="fig-mood-face-svg">
                            <circle cx="12" cy="12" r="9.5" stroke="#1A1A1A" strokeWidth="1.5" />
                            {m.eyesType === 'squint' ? (
                              <path
                                d="M8.2 9.2l1.8 1.3-1.8 1.3M15.8 9.2L14 10.5l1.8 1.3"
                                stroke="#1A1A1A"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            ) : (
                              <>
                                <circle cx="9.2" cy="10.2" r="1.1" fill="#1A1A1A" />
                                <circle cx="14.8" cy="10.2" r="1.1" fill="#1A1A1A" />
                              </>
                            )}
                            <path
                              d={m.mouthPath}
                              stroke="#1A1A1A"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                        <span className="fig-mood-face-label">{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="fig-feeling-tags-grid">
                  {FEELING_TAGS.map(ft => {
                    const picked = selectedTags.includes(ft.label);
                    return (
                      <button
                        key={ft.label}
                        type="button"
                        className={`fig-feeling-tag ${
                          picked ? `fig-feeling-tag--${ft.tone}` : ''
                        }`}
                        onClick={() => toggleTag(ft.label)}
                      >
                        <span>{ft.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="obj-sheet__footer">
                  <Button
                    onClick={() => {
                      setWizardDir('forward');
                      setWizardStep('editor');
                    }}
                  >
                    Continuar
                  </Button>
                </div>
              </div>
            )}

            {/* STEP 3: Soltá tus pensamientos Editor (flow_13_s8.png) */}
            {wizardStep === 'editor' && (
              <div
                key="diary-step-editor"
                className={`obj-sheet__body fig-editor-body ${
                  wizardDir === 'forward' ? 'conquo-step-forward' : 'conquo-step-backward'
                }`}
              >
                <h2 className="obj-sheet__serif-heading">
                  Soltá<br />
                  <strong>tus pensamientos.</strong>
                </h2>

                <div className="fig-editor-meta">
                  <span className="fig-editor-meta__date">{editorDayMonth}</span>
                  <span className="fig-editor-meta__time">{editorYearTime}</span>
                </div>

                <input
                  type="text"
                  className="fig-editor-title-input"
                  placeholder="Comienza con un título"
                  value={noteTitle}
                  onChange={e => setNoteTitle(e.target.value)}
                  enterKeyHint="next"
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      bodyTextareaRef.current?.focus();
                    }
                  }}
                  autoFocus
                  id="input-diary-title"
                />

                <textarea
                  ref={bodyTextareaRef}
                  className="fig-editor-textarea"
                  placeholder="Escribe aquí"
                  value={noteBody}
                  onChange={e => setNoteBody(e.target.value)}
                  rows={5}
                  id="input-flash-note"
                />

                {selectedTags.length > 0 && (
                  <div className="fig-editor-tags-row">
                    {selectedTags.map(t => (
                      <span key={t} className="fig-editor-tag-pill">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}

                {showTagInput && (
                  <div className="fig-editor-add-tag">
                    <input
                      type="text"
                      placeholder="Nueva etiqueta..."
                      value={customTagInput}
                      onChange={e => setCustomTagInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && customTagInput.trim()) {
                          e.preventDefault();
                          toggleTag(customTagInput.trim());
                          setCustomTagInput('');
                          setShowTagInput(false);
                        }
                      }}
                    />
                  </div>
                )}

                <div className="fig-editor-toolbar">
                  <div className="fig-editor-tools">
                    <button
                      type="button"
                      className={`fig-tool-circle ${dictating ? 'active' : ''}`}
                      onClick={handleToggleDictation}
                      aria-label="Dictar nota por voz"
                    >
                      <Icon name="mic" size={16} />
                    </button>
                    <button
                      type="button"
                      className="fig-tool-circle fig-tool-circle--text"
                      onClick={() => bodyTextareaRef.current?.focus()}
                      aria-label="Formato de texto"
                    >
                      Aa
                    </button>
                    <button
                      type="button"
                      className="fig-tool-circle"
                      onClick={() => !isFlashMode && setWizardStep('mood')}
                      aria-label="Estado de ánimo"
                      title="Cambiar estado de ánimo"
                    >
                      <Icon name="palette" size={17} />
                    </button>
                    <button
                      type="button"
                      className="fig-tool-circle"
                      onClick={() => setShowTagInput(prev => !prev)}
                      aria-label="Agregar etiqueta"
                    >
                      <Icon name="plus" size={17} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className="fig-create-note-pill"
                    disabled={(!noteTitle.trim() && !noteBody.trim()) || saving}
                    onClick={handleCreateNoteSubmit}
                    id="btn-save-flash"
                  >
                    {saving ? 'Guardando...' : 'Crear nota'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          NOTE DETAIL & CATEGORIZATION SHEET (Figma Flow 15: flow_15_s2.png)
          ==================================================================== */}
      {selectedNote && (
        <div className="obj-sheet-backdrop" ref={detailBackdropRef} onClick={closeDetailSheet}>
          <div className="obj-sheet fig-diary-sheet" onClick={e => e.stopPropagation()}>
            <div className="obj-sheet__handle">
              <div className="obj-sheet__handle-pill" />
            </div>

            <div className="obj-sheet__topbar">
              <button
                type="button"
                className="obj-sheet__nav-btn"
                onClick={closeDetailSheet}
                aria-label="Volver"
              >
                <Icon name="arrow-left" size={20} />
              </button>

              <button
                type="button"
                className="fig-fav-btn"
                onClick={() =>
                  onUpdateNote(selectedNote.id, { is_favorite: !selectedNote.is_favorite })
                }
                aria-label="Favorito"
              >
                <Icon name={selectedNote.is_favorite ? 'star-solid' : 'star-outline'} size={20} />
              </button>

              <button
                type="button"
                className="obj-sheet__close-btn"
                onClick={closeDetailSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <div className="obj-sheet__body fig-editor-body">
              {(() => {
                const { dayMonth, yearTime } = splitDateAndYear(
                  selectedNote.note_date || selectedNote.created_at
                );
                return (
                  <div className="fig-editor-meta">
                    <span className="fig-editor-meta__date">{dayMonth}</span>
                    <span className="fig-editor-meta__time">{yearTime}</span>
                  </div>
                );
              })()}

              <label htmlFor="detail-note-title" className="sr-only">
                Título de la nota
              </label>
              <input
                id="detail-note-title"
                name="note_title"
                type="text"
                className="fig-editor-title-input"
                placeholder="Título de la nota"
                value={detailTitle}
                onChange={e => setDetailTitle(e.target.value)}
              />

              <label htmlFor="detail-note-body" className="sr-only">
                Contenido de la nota
              </label>
              <textarea
                id="detail-note-body"
                name="note_body"
                className="fig-editor-textarea"
                placeholder="Escribí o ampliá tu reflexión..."
                rows={4}
                value={detailBody}
                onChange={e => setDetailBody(e.target.value)}
              />

              {/* Categoría Row (Figma flow_15_s2.png + Custom Categories) */}
              <div className="fig-note-meta-section">
                <span className="fig-note-meta-label">Categoría</span>
                <div className="fig-categorize-pills">
                  {allCategoryLabels.map(cat => (
                    <button
                      key={cat}
                      type="button"
                      className={detailCat === cat ? 'active' : ''}
                      onClick={() => setDetailCat(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                  {onOpenCreateCategory && (
                    <button
                      type="button"
                      className="fig-categorize-pill--add"
                      onClick={onOpenCreateCategory}
                    >
                      + Nueva
                    </button>
                  )}
                </div>
              </div>

              {/* Etiquetas Row (Figma flow_15_s2.png) */}
              <div className="fig-note-meta-section">
                <label htmlFor="detail-note-tags" className="fig-note-meta-label">
                  Etiquetas
                </label>
                <input
                  id="detail-note-tags"
                  name="note_tags"
                  type="text"
                  className="fig-note-tags-input"
                  placeholder="Agregar etiquetas separadas por coma..."
                  value={detailTagText}
                  onChange={e => setDetailTagText(e.target.value)}
                />
              </div>

              <div className="obj-sheet__footer">
                {onDiscussNoteWithConqui && (
                  <button
                    type="button"
                    className="fig-secondary-pill-btn"
                    onClick={() => {
                      const summaryTitle = detailTitle.trim() || selectedNote.title || 'mi nota';
                      const summaryBody = (detailBody.trim() || selectedNote.content || '').slice(
                        0,
                        280
                      );
                      setSelectedNoteId(null);
                      onDiscussNoteWithConqui(
                        `Quiero conversar sobre esta nota de mi diario ("${summaryTitle}"): ${summaryBody}`
                      );
                    }}
                  >
                    💬 Conversar sobre esta nota con Conqui
                  </button>
                )}

                <Button
                  onClick={async () => {
                    const updatedAnswers = {
                      ...(selectedNote.answers || {}),
                      ...(detailTagText.trim()
                        ? { 'Sensaciones y etiquetas': detailTagText.trim() }
                        : {}),
                    };
                    await onUpdateNote(selectedNote.id, {
                      title: detailTitle.trim() || selectedNote.title || 'Nota del día',
                      content: detailBody.trim(),
                      category: detailCat,
                      answers: updatedAnswers,
                    });
                    setSelectedNoteId(null);
                  }}
                >
                  Guardar nota
                </Button>

                <button
                  type="button"
                  className="fig-delete-note-btn"
                  onClick={async () => {
                    await onDeleteNote(selectedNote.id);
                    setSelectedNoteId(null);
                  }}
                >
                  Eliminar nota
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          FILTER NOTES SHEET ("Filtrá tus notas como prefieras." — flow_14_s2.png)
          ==================================================================== */}
      {showFilterSheet && (
        <div className="obj-sheet-backdrop" ref={filterBackdropRef} onClick={closeFilterSheet}>
          <div className="obj-sheet fig-filter-sheet" onClick={e => e.stopPropagation()}>
            <div className="obj-sheet__handle">
              <div className="obj-sheet__handle-pill" />
            </div>

            <div className="obj-sheet__body">
              <h2 className="obj-sheet__serif-heading">
                <strong>Filtrá tus notas</strong><br />
                como prefieras.
              </h2>

              <div className="fig-filter-group">
                <span className="fig-filter-group__label">Por fecha</span>
                <div className="fig-filter-dates-row">
                  <label className="fig-date-pill">
                    <span>Inicio</span>
                    <input
                      type="date"
                      value={filterDateFrom}
                      onChange={e => setFilterDateFrom(e.target.value)}
                    />
                  </label>
                  <label className="fig-date-pill">
                    <span>Final</span>
                    <input
                      type="date"
                      value={filterDateTo}
                      onChange={e => setFilterDateTo(e.target.value)}
                    />
                  </label>
                </div>
              </div>

              <div className="fig-filter-group">
                <span className="fig-filter-group__label">Por áreas Conquo</span>
                <div className="fig-categorize-pills">
                  {(['all', ...allCategoryLabels] as const).map(opt => (
                    <button
                      key={opt}
                      type="button"
                      className={filterArea === opt ? 'active' : ''}
                      onClick={() => setFilterArea(opt)}
                    >
                      {opt === 'all' ? 'Todas' : opt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="fig-filter-group">
                <span className="fig-filter-group__label">Por tus etiquetas</span>
                <input
                  type="text"
                  className="fig-note-tags-input"
                  placeholder="Ej: gratitud, motivación..."
                  value={filterTag}
                  onChange={e => setFilterTag(e.target.value)}
                />
              </div>

              <div className="fig-filter-group">
                <span className="fig-filter-group__label">Por palabras clave</span>
                <input
                  type="text"
                  className="fig-note-tags-input"
                  placeholder="Buscar en título o contenido..."
                  value={filterKeyword}
                  onChange={e => setFilterKeyword(e.target.value)}
                />
              </div>

              <div className="fig-filter-group">
                <span className="fig-filter-group__label">Tipo de nota</span>
                <div className="fig-categorize-pills">
                  <button
                    type="button"
                    className={filterFavoritesOnly ? 'active' : ''}
                    onClick={() => setFilterFavoritesOnly(prev => !prev)}
                  >
                    ★ Favoritas
                  </button>
                  <button
                    type="button"
                    className={filterFlashOnly ? 'active' : ''}
                    onClick={() => setFilterFlashOnly(prev => !prev)}
                  >
                    ⚡ Instantáneas
                  </button>
                </div>
              </div>

              <div className="fig-filter-actions">
                <button
                  type="button"
                  className="fig-filter-apply-btn"
                  onClick={closeFilterSheet}
                >
                  Aplicar
                </button>
                <button
                  type="button"
                  className="fig-filter-clear-btn"
                  onClick={() => {
                    setFilterArea('all');
                    setFilterFavoritesOnly(false);
                    setFilterFlashOnly(false);
                    setFilterKeyword('');
                    setFilterDateFrom('');
                    setFilterDateTo('');
                    setFilterTag('');
                  }}
                >
                  Borrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
