import { useMemo, useState } from 'react';
import {
  formatMonthYearLabel,
  getLocalDateStr,
  getWeekRangeForDate,
  shiftDateByDays,
} from '../types/conquo';
import './WeekCalendar.css';

interface WeekCalendarProps {
  selectedDate?: string;
  onSelectDate?: (dateStr: string) => void;
  markedDates?: Set<string>;
}

export function WeekCalendar({
  selectedDate,
  onSelectDate,
  markedDates,
}: WeekCalendarProps) {
  const todayStr = getLocalDateStr();
  const activeDateStr = selectedDate || todayStr;
  const [expanded, setExpanded] = useState<boolean>(false);

  const { mondayStr, sundayStr, days } = useMemo(
    () => getWeekRangeForDate(activeDateStr),
    [activeDateStr]
  );

  const isTodayInVisibleWeek = todayStr >= mondayStr && todayStr <= sundayStr;
  const navOpen = expanded || !isTodayInVisibleWeek;

  return (
    <div className={`week-calendar ${navOpen ? 'week-calendar--expanded' : ''}`}>
      <div
        className={`week-calendar__nav-collapse ${navOpen ? 'week-calendar__nav-collapse--open' : ''}`}
        aria-hidden={!navOpen}
        inert={!navOpen}
      >
        <div className="week-calendar__nav-inner">
          <div className="week-calendar__nav">
            <button
              type="button"
              className="week-calendar__nav-arrow"
              onClick={() => onSelectDate?.(shiftDateByDays(activeDateStr, -7))}
              aria-label="Semana anterior"
            >
              ‹
            </button>

            <div className="week-calendar__nav-center">
              <label className="week-calendar__month-picker">
                <span>{formatMonthYearLabel(activeDateStr)}</span>
                <input
                  type="date"
                  name="calendar_jump_date"
                  value={activeDateStr}
                  onChange={e => {
                    if (e.target.value) onSelectDate?.(e.target.value);
                  }}
                  aria-label="Seleccionar fecha específica"
                />
              </label>

              {activeDateStr !== todayStr && (
                <button
                  type="button"
                  className="week-calendar__today-chip"
                  onClick={() => onSelectDate?.(todayStr)}
                >
                  Hoy
                </button>
              )}
            </div>

            <button
              type="button"
              className="week-calendar__nav-arrow"
              onClick={() => onSelectDate?.(shiftDateByDays(activeDateStr, 7))}
              aria-label="Semana siguiente"
            >
              ›
            </button>
          </div>
        </div>
      </div>

      <div className="week-calendar__days">
        {days.map(day => {
          const isSelected = day.dateStr === activeDateStr;
          const hasMarker = markedDates ? markedDates.has(day.dateStr) : false;

          return (
            <button
              key={day.dateStr}
              type="button"
              className={`week-calendar__day ${isSelected ? 'week-calendar__day--today' : ''}`}
              aria-pressed={isSelected}
              aria-label={`${day.fullLabel}${hasMarker ? ' (con actividad o notas)' : ''}`}
              onClick={() => onSelectDate?.(day.dateStr)}
            >
              {isSelected && (
                <svg
                  className="week-calendar__brush"
                  viewBox="0 0 46 68"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M7 6C14 3 32 2 39 5C43 7 43 22 42 35C41 49 43 60 39 64C34 66 29 63 23 64C16 65 8 63 5 60C2 56 4 40 4 27C4 15 3 8 7 6Z"
                    fill="#D1FF74"
                  />
                </svg>
              )}
              <span className="week-calendar__label">{day.shortLabel}</span>
              <span className="week-calendar__number">{day.number}</span>
              {hasMarker && (
                <span
                  className={`week-calendar__marker ${
                    isSelected ? 'week-calendar__marker--selected' : ''
                  }`}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className="week-calendar__handle"
        aria-expanded={navOpen}
        aria-label={navOpen ? 'Contraer controles de calendario' : 'Cambiar semana o fecha'}
        onClick={() => setExpanded(prev => !prev)}
      >
        <span className="week-calendar__handle-pill" />
      </button>
    </div>
  );
}
