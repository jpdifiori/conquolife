/* ==========================================================================
   Centralized RFC 5545 (.ics) Calendar Reminder Exporter
   Generates weekly recurring reminders for Challenge activities.
   ========================================================================== */

import { getAreaLabel, parseLocalDate, type Challenge, type ConquoTask } from '../types/conquo';

const ICS_BYDAY: Record<number, string> = {
  0: 'SU',
  1: 'MO',
  2: 'TU',
  3: 'WE',
  4: 'TH',
  5: 'FR',
  6: 'SA',
};

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsLocalDateTime(date: Date, hh: number, mm: number): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hStr = String(hh).padStart(2, '0');
  const mStr = String(mm).padStart(2, '0');
  return `${y}${m}${d}T${hStr}${mStr}00`;
}

function nextOccurrenceForDays(daysOfWeek: number[]): Date {
  const now = new Date();
  const valid = daysOfWeek.length > 0 ? daysOfWeek : [1, 3, 5];
  for (let offset = 0; offset < 7; offset++) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    if (valid.includes(candidate.getDay())) {
      return candidate;
    }
  }
  return now;
}

export function buildChallengesIcs(challenges: Challenge[], tasks: ConquoTask[] = []): string {
  const activeChallenges = challenges.filter(c => c.status === 'active');
  const nowUtc = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const events: string[] = [];

  for (const ch of activeChallenges) {
    const areaLabel = getAreaLabel(ch.area);
    const weeks = Math.max(1, ch.duration_weeks || 4);

    for (const act of ch.activities.filter(a => a.status === 'active')) {
      const days = act.days_of_week.length > 0 ? act.days_of_week : [1, 3, 5];
      const byDayTokens = days.map(d => ICS_BYDAY[d] || 'MO').join(',');
      const [hhRaw, mmRaw] = (act.scheduled_time || '09:00').split(':');
      const startH = Math.min(23, Math.max(0, Number(hhRaw) || 9));
      const startM = Math.min(59, Math.max(0, Number(mmRaw) || 0));

      const firstDate = nextOccurrenceForDays(days);
      const endTotalMin = startH * 60 + startM + 25;
      const endH = Math.floor(endTotalMin / 60) % 24;
      const endM = endTotalMin % 60;

      const dtStart = formatIcsLocalDateTime(firstDate, startH, startM);
      const dtEnd = formatIcsLocalDateTime(firstDate, endH, endM);
      const count = Math.max(1, weeks * days.length);

      events.push(
        [
          'BEGIN:VEVENT',
          `UID:conquo-${act.id}@conquo.app`,
          `DTSTAMP:${nowUtc}`,
          `DTSTART:${dtStart}`,
          `DTEND:${dtEnd}`,
          `RRULE:FREQ=WEEKLY;BYDAY=${byDayTokens};COUNT=${count}`,
          `SUMMARY:${escapeIcsText(`Conquo · ${act.title}`)}`,
          `DESCRIPTION:${escapeIcsText(
            `[${areaLabel}] Desafío: ${ch.title}${act.description ? ` — ${act.description}` : ''}`
          )}`,
          'BEGIN:VALARM',
          'TRIGGER:-PT10M',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcsText(`Momento consciente: ${act.title}`)}`,
          'END:VALARM',
          'END:VEVENT',
        ].join('\r\n')
      );
    }
  }

  for (const task of tasks) {
    if (task.status !== 'pending' || !task.due_date) continue;
    const due = parseLocalDate(task.due_date);
    const [hhRaw, mmRaw] = (task.scheduled_time || '10:00').split(':');
    const startH = Math.min(23, Math.max(0, Number(hhRaw) || 10));
    const startM = Math.min(59, Math.max(0, Number(mmRaw) || 0));
    const endTotalMin = startH * 60 + startM + 30;
    const endH = Math.floor(endTotalMin / 60) % 24;
    const endM = endTotalMin % 60;
    const areaPrefix = task.area ? `[${getAreaLabel(task.area)}] ` : '';

    events.push(
      [
        'BEGIN:VEVENT',
        `UID:conquo-task-${task.id}@conquo.app`,
        `DTSTAMP:${nowUtc}`,
        `DTSTART:${formatIcsLocalDateTime(due, startH, startM)}`,
        `DTEND:${formatIcsLocalDateTime(due, endH, endM)}`,
        `SUMMARY:${escapeIcsText(`Conquo Tarea · ${task.title}`)}`,
        `DESCRIPTION:${escapeIcsText(`${areaPrefix}${task.description || 'Tarea puntual en Conquo'}`)}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT10M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcsText(`Tarea pendiente: ${task.title}`)}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Conquo//Objetivos Conscientes//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadChallengesIcs(
  challenges: Challenge[],
  tasks: ConquoTask[] = [],
  filename = 'conquo-recordatorios.ics'
): boolean {
  const activeActs = challenges
    .filter(c => c.status === 'active')
    .flatMap(c => c.activities.filter(a => a.status === 'active'));
  const datedTasks = tasks.filter(t => t.status === 'pending' && Boolean(t.due_date));
  if (activeActs.length === 0 && datedTasks.length === 0) return false;

  const icsContent = buildChallengesIcs(challenges, tasks);
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}
