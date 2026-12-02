import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  CONQUO_APP_URL,
  CONQUO_LOGO_DARK_URL,
  escapeHtml,
  sendBrevoTransactionalEmail,
} from '../_shared/brevo.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const DEFAULT_TIMEZONE = 'America/Argentina/Buenos_Aires';
const ADMIN_EMAILS = new Set([
  'juanpablo.difiori@gmail.com',
  'juanpablodifiori@gmail.com',
  'team@finaply.com',
]);

const DAYS_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTHS_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const BUILTIN_AREA_META: Record<string, { label: string; color: string }> = {
  bienestar: { label: 'Bienestar', color: '#7ED957' },
  relaciones: { label: 'Relaciones', color: '#9B6BFF' },
  finanzas: { label: 'Finanzas', color: '#FF8F6B' },
};

interface LocalClock {
  dateStr: string; // YYYY-MM-DD
  dayOfWeek: number; // 0=Dom .. 6=Sáb
  hour: number; // 0..23
  longDateEs: string;
}

function getLocalClock(now: Date, timeZone: string = DEFAULT_TIMEZONE): LocalClock {
  const safeTz = timeZone || DEFAULT_TIMEZONE;
  let y = now.getUTCFullYear();
  let m = now.getUTCMonth() + 1;
  let d = now.getUTCDate();
  let hour = now.getUTCHours();

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(now);

    for (const p of parts) {
      if (p.type === 'year') y = Number(p.value);
      if (p.type === 'month') m = Number(p.value);
      if (p.type === 'day') d = Number(p.value);
      if (p.type === 'hour') hour = Number(p.value) % 24;
    }
  } catch {
    // Fallback to UTC-3 (Argentina) if invalid IANA timezone
    const ar = new Date(now.getTime() - 3 * 3600 * 1000);
    y = ar.getUTCFullYear();
    m = ar.getUTCMonth() + 1;
    d = ar.getUTCDate();
    hour = ar.getUTCHours();
  }

  const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dayOfWeek = noonUtc.getUTCDay();
  const longDateEs = `${DAYS_ES[dayOfWeek]} ${d} de ${MONTHS_ES[m - 1]}`;

  return { dateStr, dayOfWeek, hour, longDateEs };
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function resolveLevelMeta(xp: number): {
  level: number;
  name: string;
  nextName: string | null;
  progressPct: number;
  xpToNext: number;
} {
  if (xp >= 45000) {
    return { level: 4, name: 'Maestro', nextName: null, progressPct: 100, xpToNext: 0 };
  }
  if (xp >= 15000) {
    const pct = Math.min(100, Math.round(((xp - 15000) / 30000) * 100));
    return { level: 3, name: 'Arquitecto', nextName: 'Maestro', progressPct: pct, xpToNext: 45000 - xp };
  }
  if (xp >= 4500) {
    const pct = Math.min(100, Math.round(((xp - 4500) / 10500) * 100));
    return { level: 2, name: 'Constructor', nextName: 'Arquitecto', progressPct: pct, xpToNext: 15000 - xp };
  }
  const pct = Math.min(100, Math.round((xp / 4500) * 100));
  return { level: 1, name: 'Despertar', nextName: 'Constructor', progressPct: pct, xpToNext: 4500 - xp };
}

function isNonRoutableTestEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return (
    !lower.includes('@') ||
    lower.endsWith('@finaply-test.local') ||
    lower.endsWith('@example.com') ||
    lower.endsWith('@sink.sendgrid.net') ||
    lower.endsWith('@test.local')
  );
}

function buildConquiDailyQuote(
  tone: string | undefined,
  actCount: number,
  taskCount: number
): string {
  const total = actCount + taskCount;
  if (total === 0) {
    return 'Hoy tenés la agenda despejada. Si querés dar un micro-paso, sumá una tarea rápida o revisá cómo vienen tus desafíos.';
  }
  if (tone === 'Directo') {
    return 'Elegí una sola acción para empezar primero hoy. Cumplir lo esencial sostiene tu racha sin fricción.';
  }
  if (tone === 'Motivador') {
    return '¡Cada pequeño check de hoy construye la persona en la que te estás convirtiendo! Arrancá por el paso más simple.';
  }
  return 'No hace falta hacerlo perfecto hoy: con avanzar en un hábito a tu ritmo ya estás sosteniendo el hilo de tu objetivo.';
}

function buildDailyDigestEmail(params: {
  firstName: string;
  longDateEs: string;
  streak: number;
  xp: number;
  levelName: string;
  conquiQuote: string;
  todayActivities: {
    title: string;
    challengeTitle: string;
    areaLabel: string;
    scheduledTime?: string | null;
    completedToday: boolean;
  }[];
  pendingTasks: {
    title: string;
    contextLabel: string;
    dueLabel: string;
    priority: string;
  }[];
}): { subject: string; html: string; text: string } {
  const safeName = escapeHtml(params.firstName || 'Hola');
  const actCount = params.todayActivities.length;
  const taskCount = params.pendingTasks.length;

  const actWord = actCount === 1 ? 'actividad' : 'actividades';
  const taskWord = taskCount === 1 ? 'tarea' : 'tareas';

  let subject = `☀️ Tu día en Conquo · ${params.longDateEs}`;
  if (actCount > 0 && taskCount > 0) {
    subject = `☀️ Tu día en Conquo · ${actCount} ${actWord} y ${taskCount} ${taskWord}`;
  } else if (actCount > 0) {
    subject = `☀️ Tu día en Conquo · ${actCount} ${actWord} para hoy`;
  } else if (taskCount > 0) {
    subject = `☀️ Tu día en Conquo · ${taskCount} ${taskWord} pendiente${taskCount === 1 ? '' : 's'}`;
  } else {
    subject = `☀️ Tu día en Conquo · Día liviano para avanzar a tu ritmo`;
  }

  const activitiesHtml =
    actCount > 0
      ? params.todayActivities
          .map(act => {
            const badgeStyle = act.completedToday
              ? 'background:#E4FCEB;color:#0F6E32;'
              : 'background:#D1FF74;color:#1A1A1A;';
            const badgeLabel = act.completedToday ? '✓ Hecha' : '+50 XP';
            const timePart = act.scheduledTime ? ` · ⏰ ${escapeHtml(act.scheduledTime.slice(0, 5))}` : '';
            return `<tr>
              <td style="padding:0 0 10px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FAF8FF;border:1px solid #EAE2FA;border-radius:16px;">
                  <tr>
                    <td style="padding:13px 15px;">
                      <div style="font-size:14px;font-weight:700;color:#1A1A1A;line-height:1.35;">${escapeHtml(act.title)}</div>
                      <div style="font-size:12px;color:#5D5470;margin-top:3px;">
                        <strong style="color:#5B32B8;">${escapeHtml(act.areaLabel)}</strong> · ${escapeHtml(act.challengeTitle)}${timePart}
                      </div>
                    </td>
                    <td align="right" valign="middle" style="padding:13px 15px 13px 6px;white-space:nowrap;">
                      <span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;${badgeStyle}">${badgeLabel}</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`;
          })
          .join('')
      : `<tr>
          <td style="padding:12px 15px;background:#F8F7FB;border-radius:14px;font-size:13px;color:#655E75;">
            Hoy no tenés actividades de desafío programadas. ¡Buen día para descansar o avanzar liviano!
          </td>
        </tr>`;

  const tasksHtml =
    taskCount > 0
      ? params.pendingTasks
          .slice(0, 8)
          .map(t => {
            const prioDot =
              t.priority === 'high' ? '🔴 ' : t.priority === 'low' ? '🟢 ' : '⚡ ';
            return `<tr>
              <td style="padding:0 0 8px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FFFFFF;border:1px solid #ECE8F4;border-radius:14px;">
                  <tr>
                    <td style="padding:11px 14px;">
                      <div style="font-size:13.5px;font-weight:600;color:#1A1A1A;line-height:1.35;">${prioDot}${escapeHtml(t.title)}</div>
                      <div style="font-size:11.5px;color:#6C647D;margin-top:2px;">${escapeHtml(t.contextLabel)} · ${escapeHtml(t.dueLabel)}</div>
                    </td>
                    <td align="right" valign="middle" style="padding:11px 14px 11px 6px;white-space:nowrap;">
                      <span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#F3ECFF;color:#512C96;font-size:11px;font-weight:700;">+25 XP</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`;
          })
          .join('')
      : '';

  const tasksSectionHtml =
    taskCount > 0
      ? `<div style="margin-top:22px;">
          <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#5B32B8;margin-bottom:10px;">
            ⚡ Tus tareas pendientes (${taskCount})
          </div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            ${tasksHtml}
          </table>
        </div>`
      : '';

  const textLines = [
    `¡Buen día, ${params.firstName || 'Hola'}! (${params.longDateEs})`,
    `Racha: ${params.streak} días · Nivel ${params.levelName} (${params.xp} XP)`,
    '',
    `ACTIVIDADES DE HOY (${actCount}):`,
    ...(actCount > 0
      ? params.todayActivities.map(a => `- ${a.title} (${a.areaLabel} · ${a.challengeTitle})`)
      : ['- Sin actividades programadas para hoy.']),
    ...(taskCount > 0
      ? [
          '',
          `TAREAS PENDIENTES (${taskCount}):`,
          ...params.pendingTasks.slice(0, 8).map(t => `- ${t.title} (${t.dueLabel})`),
        ]
      : []),
    '',
    `Conqui: "${params.conquiQuote}"`,
    '',
    `Abrí tu día en Conquo: ${CONQUO_APP_URL}/?screen=home&tab=inicio`,
  ];

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F6F2FF;font-family:'Poppins',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1A1A1A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F6F2FF;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#FFFFFF;border-radius:28px;overflow:hidden;box-shadow:0 12px 34px rgba(26,26,26,0.08);">
          <!-- Header Core Black -->
          <tr>
            <td style="background-color:#1A1A1A;padding:26px 28px 22px;text-align:left;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <img src="${CONQUO_LOGO_DARK_URL}" alt="conquo" width="128" style="display:block;border:0;height:auto;" />
                  </td>
                  <td align="right">
                    <span style="display:inline-block;background-color:#D1FF74;color:#1A1A1A;font-size:10.5px;font-weight:800;letter-spacing:0.06em;padding:5px 12px;border-radius:999px;text-transform:uppercase;">
                      ☀️ Tu día
                    </span>
                  </td>
                </tr>
              </table>
              <h1 style="margin:18px 0 4px;font-size:23px;line-height:1.25;font-weight:700;color:#FFFFFF;">
                ¡Buen día, ${safeName}!
              </h1>
              <p style="margin:0;font-size:13px;color:#D2B3FF;font-weight:500;">
                ${escapeHtml(params.longDateEs)} · 🔥 Racha: ${params.streak} ${params.streak === 1 ? 'día' : 'días'} · Nivel ${escapeHtml(params.levelName)} (${params.xp} XP)
              </p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:26px 26px 20px;">
              <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#1A1A1A;margin-bottom:10px;">
                🎯 Actividades de tus desafíos hoy (${actCount})
              </div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                ${activitiesHtml}
              </table>

              ${tasksSectionHtml}

              <!-- Conqui Quote -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:22px;background-color:#F5FFE0;border:1.5px solid #CBEF78;border-radius:18px;">
                <tr>
                  <td style="padding:14px 16px;">
                    <div style="font-size:11px;font-weight:800;color:#2E3B10;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:4px;">
                      💬 Conqui IA
                    </div>
                    <div style="font-size:13px;line-height:1.5;color:#1A1A1A;">
                      ${escapeHtml(params.conquiQuote)}
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Primary CTA -->
              <div style="text-align:center;margin:26px 0 8px;">
                <a href="${CONQUO_APP_URL}/?screen=home&tab=inicio" style="display:inline-block;background-color:#D1FF74;color:#1A1A1A;font-size:14px;font-weight:700;text-decoration:none;padding:14px 30px;border-radius:999px;border:1.5px solid #1A1A1A;">
                  Ir a mi día en Conquo →
                </a>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 26px 24px;border-top:1px solid #F0ECF7;text-align:center;">
              <p style="margin:0;font-size:11.5px;line-height:1.55;color:#7A7289;">
                Recibís este resumen matutino porque tenés activadas las notificaciones en Conquo.<br />
                Podés pausarlas cuando quieras desde <a href="${CONQUO_APP_URL}/?screen=home&profile=1" style="color:#5B32B8;text-decoration:underline;">Mi Perfil → Configuración</a>.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text: textLines.join('\n') };
}

function buildWeeklyDigestEmail(params: {
  firstName: string;
  weekRangeLabel: string;
  habitsDone7d: number;
  tasksDone7d: number;
  streak: number;
  longestStreak: number;
  xp: number;
  levelName: string;
  nextLevelName: string | null;
  levelProgressPct: number;
  xpToNext: number;
  areaRings: { label: string; pct: number; color: string }[];
  activeChallenges: { title: string; objectiveTitle: string; areaLabel: string }[];
}): { subject: string; html: string; text: string } {
  const safeName = escapeHtml(params.firstName || 'Hola');
  const totalWins = params.habitsDone7d + params.tasksDone7d;

  const subject =
    totalWins > 0
      ? `📊 Tu semana en Conquo · ${totalWins} ${totalWins === 1 ? 'logro cumplido' : 'logros cumplidos'} (${params.xp} XP)`
      : `📊 Tu semana en Conquo · Tu mapa de objetivos para arrancar la semana`;

  const ringsHtml = params.areaRings
    .map(
      r => `<tr>
        <td style="padding:0 0 12px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            <tr>
              <td style="font-size:13px;font-weight:700;color:#1A1A1A;padding-bottom:5px;">${escapeHtml(r.label)}</td>
              <td align="right" style="font-size:13px;font-weight:800;color:#1A1A1A;padding-bottom:5px;">${r.pct}%</td>
            </tr>
            <tr>
              <td colspan="2">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#EFEAF7;border-radius:999px;height:10px;overflow:hidden;">
                  <tr>
                    <td width="${Math.max(3, r.pct)}%" style="background:${r.color};height:10px;border-radius:999px;"></td>
                    <td width="${Math.max(0, 100 - Math.max(3, r.pct))}%"></td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>`
    )
    .join('');

  const challengesHtml =
    params.activeChallenges.length > 0
      ? params.activeChallenges
          .slice(0, 6)
          .map(
            ch => `<tr>
              <td style="padding:0 0 8px;">
                <div style="padding:11px 14px;background:#FAF8FF;border:1px solid #EAE2FA;border-radius:14px;">
                  <div style="font-size:13.5px;font-weight:700;color:#1A1A1A;">${escapeHtml(ch.title)}</div>
                  <div style="font-size:11.5px;color:#5D5470;margin-top:2px;">
                    <strong style="color:#5B32B8;">${escapeHtml(ch.areaLabel)}</strong> · Objetivo: ${escapeHtml(ch.objectiveTitle)}
                  </div>
                </div>
              </td>
            </tr>`
          )
          .join('')
      : `<tr><td style="font-size:13px;color:#6C647D;">Elegí un objetivo esta semana para activar tu próximo desafío de 4 semanas.</td></tr>`;

  const nextLevelLine = params.nextLevelName
    ? `Estás a ${params.xpToNext} XP de alcanzar el nivel ${escapeHtml(params.nextLevelName)}.`
    : `¡Alcanzaste el nivel máximo Maestro!`;

  const text = [
    `¡Nueva semana, ${params.firstName || 'Hola'}! (${params.weekRangeLabel})`,
    `Hábitos cumplidos: ${params.habitsDone7d} · Tareas hechas: ${params.tasksDone7d} · Racha: ${params.streak}d`,
    `Nivel ${params.levelName} (${params.xp} XP)`,
    '',
    'AVANCE POR CATEGORÍA:',
    ...params.areaRings.map(r => `- ${r.label}: ${r.pct}%`),
    '',
    `Ver mi progreso completo: ${CONQUO_APP_URL}/?screen=home&tab=progreso`,
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F6F2FF;font-family:'Poppins',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1A1A1A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F6F2FF;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#FFFFFF;border-radius:28px;overflow:hidden;box-shadow:0 12px 34px rgba(26,26,26,0.08);">
          <!-- Header -->
          <tr>
            <td style="background-color:#1A1A1A;padding:26px 28px 22px;text-align:left;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <img src="${CONQUO_LOGO_DARK_URL}" alt="conquo" width="128" style="display:block;border:0;height:auto;" />
                  </td>
                  <td align="right">
                    <span style="display:inline-block;background-color:#D2B3FF;color:#1A1A1A;font-size:10.5px;font-weight:800;letter-spacing:0.06em;padding:5px 12px;border-radius:999px;text-transform:uppercase;">
                      📊 Resumen semanal
                    </span>
                  </td>
                </tr>
              </table>
              <h1 style="margin:18px 0 4px;font-size:23px;line-height:1.25;font-weight:700;color:#FFFFFF;">
                Así viene tu evolución, ${safeName}
              </h1>
              <p style="margin:0;font-size:13px;color:#D1FF74;font-weight:500;">
                ${escapeHtml(params.weekRangeLabel)}
              </p>
            </td>
          </tr>

          <!-- KPI Grid -->
          <tr>
            <td style="padding:24px 26px 18px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
                <tr>
                  <td width="32%" style="background:#F7F3FF;border-radius:16px;padding:12px 10px;text-align:center;">
                    <div style="font-size:22px;font-weight:800;color:#1A1A1A;">${params.habitsDone7d}</div>
                    <div style="font-size:11px;color:#5D5470;font-weight:600;">Hábitos (7d)</div>
                  </td>
                  <td width="2%"></td>
                  <td width="32%" style="background:#F5FFE0;border-radius:16px;padding:12px 10px;text-align:center;">
                    <div style="font-size:22px;font-weight:800;color:#1A1A1A;">${params.tasksDone7d}</div>
                    <div style="font-size:11px;color:#2E3B10;font-weight:600;">Tareas (7d)</div>
                  </td>
                  <td width="2%"></td>
                  <td width="32%" style="background:#1A1A1A;border-radius:16px;padding:12px 10px;text-align:center;">
                    <div style="font-size:22px;font-weight:800;color:#D1FF74;">🔥 ${params.streak}d</div>
                    <div style="font-size:11px;color:#FFFFFF;font-weight:600;">Racha activa</div>
                  </td>
                </tr>
              </table>

              <!-- Level Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#1A1A1A;border-radius:18px;margin-bottom:22px;">
                <tr>
                  <td style="padding:15px 18px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="font-size:13px;font-weight:700;color:#FFFFFF;">Nivel ${escapeHtml(params.levelName)}</td>
                        <td align="right" style="font-size:13px;font-weight:800;color:#D1FF74;">${params.xp} XP</td>
                      </tr>
                    </table>
                    <div style="font-size:11.5px;color:#CFC9DC;margin-top:4px;">${nextLevelLine}</div>
                  </td>
                </tr>
              </table>

              <!-- Rings by Area -->
              <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#1A1A1A;margin-bottom:12px;">
                🟣 Avance de tus anillos por categoría
              </div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                ${ringsHtml}
              </table>

              <!-- Active Challenges -->
              <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#5B32B8;margin:18px 0 10px;">
                🚀 Desafíos activos (${params.activeChallenges.length})
              </div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                ${challengesHtml}
              </table>

              <!-- CTA -->
              <div style="text-align:center;margin:26px 0 8px;">
                <a href="${CONQUO_APP_URL}/?screen=home&tab=progreso" style="display:inline-block;background-color:#D1FF74;color:#1A1A1A;font-size:14px;font-weight:700;text-decoration:none;padding:14px 30px;border-radius:999px;border:1.5px solid #1A1A1A;">
                  Ver mi progreso en Conquo →
                </a>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 26px 24px;border-top:1px solid #F0ECF7;text-align:center;">
              <p style="margin:0;font-size:11.5px;line-height:1.55;color:#7A7289;">
                Recibís este resumen semanal porque tenés activadas las notificaciones en Conquo.<br />
                Podés ajustarlas cuando quieras en <a href="${CONQUO_APP_URL}/?screen=home&profile=1" style="color:#5B32B8;text-decoration:underline;">Mi Perfil → Configuración</a>.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return Response.json({ error: 'Método no permitido' }, { status: 405, headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceRoleKey) {
      return Response.json(
        { error: 'Configuración del servidor incompleta' },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const db = admin.schema('conquo_obj');

    const url = new URL(req.url);
    const body =
      req.method === 'POST'
        ? ((await req.json().catch(() => ({}))) as Record<string, unknown>)
        : {};

    const mode = String(body.mode || url.searchParams.get('mode') || 'daily').toLowerCase();
    if (mode !== 'daily' && mode !== 'weekly') {
      return Response.json(
        { error: 'Modo inválido (usar daily o weekly)' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const targetEmailRaw = String(body.targetEmail || url.searchParams.get('email') || '')
      .trim()
      .toLowerCase();
    const force =
      body.force === true || body.force === '1' || url.searchParams.get('force') === '1';

    // Verify caller privilege if `force` or `targetEmail` is requested
    const digestSecret = (Deno.env.get('CONQUO_DIGEST_SECRET') || '').trim();
    const authHeader = req.headers.get('Authorization') || '';
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    const querySecret = (url.searchParams.get('secret') || '').trim();

    let isPrivilegedCaller = Boolean(
      digestSecret && (bearer === digestSecret || querySecret === digestSecret)
    );

    if (!isPrivilegedCaller && bearer && bearer.split('.').length === 3) {
      const { data: jwtData } = await admin.auth.getUser(bearer);
      const callerEmail = (jwtData?.user?.email || '').trim().toLowerCase();
      if (ADMIN_EMAILS.has(callerEmail)) {
        isPrivilegedCaller = true;
      }
    }

    if ((force || targetEmailRaw) && !isPrivilegedCaller) {
      return Response.json(
        { error: 'No autorizado para ejecución manual forzada.' },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    const now = new Date();
    const defaultClock = getLocalClock(now, DEFAULT_TIMEZONE);

    // Gate automated cron invocations to the valid local morning window
    if (!force) {
      if (mode === 'daily' && (defaultClock.hour < 6 || defaultClock.hour > 10)) {
        return Response.json(
          { ok: true, skipped: 'outside_daily_morning_window', localHour: defaultClock.hour },
          { status: 200, headers: CORS_HEADERS }
        );
      }
      if (
        mode === 'weekly' &&
        (defaultClock.dayOfWeek !== 1 || defaultClock.hour < 6 || defaultClock.hour > 12)
      ) {
        return Response.json(
          {
            ok: true,
            skipped: 'outside_weekly_monday_window',
            dayOfWeek: defaultClock.dayOfWeek,
            localHour: defaultClock.hour,
          },
          { status: 200, headers: CORS_HEADERS }
        );
      }
    }

    // Load candidate Conquo users
    let usersQuery = db
      .from('users')
      .select('id, email, first_name, account_status, paused_until, preferences');
    if (targetEmailRaw) {
      usersQuery = usersQuery.ilike('email', targetEmailRaw);
    }

    const { data: rawUsers, error: usersErr } = await usersQuery;
    if (usersErr) {
      console.error('[conquo-email-digests] Users query error:', usersErr);
      return Response.json(
        { error: 'Error al consultar usuarios de Conquo.' },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const users = (rawUsers || []).filter(u => u.email && !isNonRoutableTestEmail(u.email));
    let sentCount = 0;
    const details: Record<string, unknown>[] = [];

    for (const user of users) {
      const prefs = ((user.preferences as Record<string, unknown>) || {}) as Record<
        string,
        unknown
      >;
      const userTz = typeof prefs.timezone === 'string' && prefs.timezone ? prefs.timezone : DEFAULT_TIMEZONE;
      const clock = getLocalClock(now, userTz);
      const todayStr = clock.dateStr;

      // 1. Respect account pause
      const isPaused =
        user.account_status === 'paused' &&
        (!user.paused_until || String(user.paused_until).slice(0, 10) >= todayStr);
      if (isPaused && !force) {
        details.push({ email: user.email, status: 'skipped_account_paused' });
        continue;
      }

      // 2. Respect user notification preferences
      if (mode === 'daily' && prefs.daily_reminders === false && !force) {
        details.push({ email: user.email, status: 'skipped_daily_disabled' });
        continue;
      }
      if (mode === 'weekly' && prefs.weekly_summary === false && !force) {
        details.push({ email: user.email, status: 'skipped_weekly_disabled' });
        continue;
      }

      // 3. Per-day / per-week idempotency guard
      if (mode === 'daily' && prefs.last_daily_digest_date === todayStr && !force) {
        details.push({ email: user.email, status: 'skipped_already_sent_today' });
        continue;
      }
      if (mode === 'weekly' && prefs.last_weekly_digest_date === todayStr && !force) {
        details.push({ email: user.email, status: 'skipped_already_sent_this_week' });
        continue;
      }

      const weekStartStr = shiftDateStr(todayStr, -6);

      // Load user's active bundle from isolated `conquo_obj` schema
      const [objsRes, chsRes, actsRes, logsRes, tasksRes, catsRes, gamRes] = await Promise.all([
        db.from('objectives').select('id, title, topic, statement, area, status').eq('user_id', user.id),
        db.from('challenges').select('id, objective_id, title, area, status').eq('user_id', user.id),
        db
          .from('activities')
          .select('id, challenge_id, title, days_of_week, target_per_week, scheduled_time, status')
          .eq('user_id', user.id),
        db
          .from('activity_logs')
          .select('activity_id, challenge_id, log_date, completed')
          .eq('user_id', user.id)
          .eq('completed', true)
          .gte('log_date', weekStartStr)
          .lte('log_date', todayStr),
        db
          .from('tasks')
          .select('id, objective_id, challenge_id, area, title, due_date, priority, status, completed_date, completed_at')
          .eq('user_id', user.id),
        db.from('user_categories').select('slug, name, color').eq('user_id', user.id),
        db
          .from('user_gamification')
          .select('xp, level, current_streak, longest_streak')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      const objectives = objsRes.data || [];
      const challenges = chsRes.data || [];
      const activities = actsRes.data || [];
      const logs = logsRes.data || [];
      const tasks = tasksRes.data || [];
      const customCats = catsRes.data || [];
      const gam = gamRes.data || { xp: 0, level: 1, current_streak: 0, longest_streak: 0 };

      const activeChallenges = challenges.filter(c => c.status === 'active');
      const pendingTasksAll = tasks.filter(t => t.status === 'pending');

      // Skip completely empty accounts in automated runs so dormant signups aren't spammed
      if (!force && activeChallenges.length === 0 && tasks.length === 0) {
        details.push({ email: user.email, status: 'skipped_no_challenges_or_tasks' });
        continue;
      }

      const resolveAreaMeta = (slug: string | null | undefined) => {
        if (!slug) return { label: 'General', color: '#9B6BFF' };
        if (BUILTIN_AREA_META[slug]) return BUILTIN_AREA_META[slug];
        const found = customCats.find(c => c.slug === slug);
        return {
          label: found?.name || slug,
          color: found?.color || '#8D5CF6',
        };
      };

      const objMap = new Map(objectives.map(o => [o.id, o]));
      const chMap = new Map(challenges.map(c => [c.id, c]));
      const levelMeta = resolveLevelMeta(Number(gam.xp || 0));

      if (mode === 'daily') {
        const todayDoneSet = new Set(
          logs.filter(l => String(l.log_date).slice(0, 10) === todayStr).map(l => l.activity_id)
        );

        const todayActivities = activities
          .filter(a => {
            if (a.status !== 'active') return false;
            const parentCh = chMap.get(a.challenge_id);
            if (!parentCh || parentCh.status !== 'active') return false;
            const days = Array.isArray(a.days_of_week) ? a.days_of_week : [];
            return days.includes(clock.dayOfWeek);
          })
          .map(a => {
            const parentCh = chMap.get(a.challenge_id)!;
            const areaMeta = resolveAreaMeta(parentCh.area);
            return {
              title: a.title,
              challengeTitle: parentCh.title,
              areaLabel: areaMeta.label,
              scheduledTime: a.scheduled_time,
              completedToday: todayDoneSet.has(a.id),
            };
          });

        const pendingForToday = pendingTasksAll
          .filter(t => !t.due_date || String(t.due_date).slice(0, 10) <= todayStr)
          .map(t => {
            const linkedCh = t.challenge_id ? chMap.get(t.challenge_id) : undefined;
            const linkedObj = t.objective_id ? objMap.get(t.objective_id) : undefined;
            const contextLabel = linkedCh
              ? `Desafío: ${linkedCh.title}`
              : linkedObj
                ? `Objetivo: ${linkedObj.title || linkedObj.topic || 'Activo'}`
                : t.area
                  ? resolveAreaMeta(t.area).label
                  : 'Tarea puntual';
            const dueStr = t.due_date ? String(t.due_date).slice(0, 10) : null;
            const dueLabel = !dueStr
              ? 'Sin fecha'
              : dueStr === todayStr
                ? 'Para hoy'
                : `Vencida (${dueStr.split('-').reverse().join('/')})`;
            return {
              title: t.title,
              contextLabel,
              dueLabel,
              priority: String(t.priority || 'medium'),
            };
          });

        const quote = buildConquiDailyQuote(
          typeof prefs.conqui_tone === 'string' ? prefs.conqui_tone : undefined,
          todayActivities.length,
          pendingForToday.length
        );

        const { subject, html, text } = buildDailyDigestEmail({
          firstName: user.first_name || 'Hola',
          longDateEs: clock.longDateEs,
          streak: Number(gam.current_streak || 0),
          xp: Number(gam.xp || 0),
          levelName: levelMeta.name,
          conquiQuote: quote,
          todayActivities,
          pendingTasks: pendingForToday,
        });

        const sendRes = await sendBrevoTransactionalEmail({
          toEmail: user.email,
          toName: user.first_name || undefined,
          subject,
          html,
          text,
        });

        if (sendRes.ok) {
          sentCount += 1;
          await db
            .from('users')
            .update({
              preferences: { ...prefs, last_daily_digest_date: todayStr },
              updated_at: new Date().toISOString(),
            })
            .eq('id', user.id);
          details.push({
            email: user.email,
            status: 'sent_daily',
            sender: sendRes.senderEmail,
            activities: todayActivities.length,
            tasks: pendingForToday.length,
          });
        } else {
          details.push({
            email: user.email,
            status: 'error_daily',
            error: sendRes.errorText,
          });
        }
      } else {
        // WEEKLY SUMMARY MODE
        const habitsDone7d = logs.length;
        const tasksDone7d = tasks.filter(t => {
          if (t.status !== 'completed') return false;
          const cDate = t.completed_date
            ? String(t.completed_date).slice(0, 10)
            : t.completed_at
              ? String(t.completed_at).slice(0, 10)
              : '';
          return cDate >= weekStartStr && cDate <= todayStr;
        }).length;

        const areaSlugs = [
          'bienestar',
          'relaciones',
          'finanzas',
          ...customCats.map(c => c.slug),
        ];

        const areaRings = areaSlugs.map(slug => {
          const meta = resolveAreaMeta(slug);
          const areaChIds = new Set(
            challenges.filter(c => c.area === slug && c.status !== 'paused').map(c => c.id)
          );
          const areaActs = activities.filter(
            a => a.status === 'active' && areaChIds.has(a.challenge_id)
          );
          const habitTarget = areaActs.reduce(
            (sum, a) =>
              sum +
              (Number(a.target_per_week) ||
                (Array.isArray(a.days_of_week) ? a.days_of_week.length : 1) ||
                1),
            0
          );
          const habitDone = logs.filter(l => areaChIds.has(l.challenge_id)).length;

          const areaTasks = tasks.filter(t => t.area === slug && t.status !== 'paused');
          const areaTasksInWeek = areaTasks.filter(t => {
            if (t.status === 'completed') {
              const cd = t.completed_date
                ? String(t.completed_date).slice(0, 10)
                : t.completed_at
                  ? String(t.completed_at).slice(0, 10)
                  : '';
              return cd >= weekStartStr && cd <= todayStr;
            }
            if (t.due_date) {
              const dd = String(t.due_date).slice(0, 10);
              return dd >= weekStartStr && dd <= todayStr;
            }
            return true;
          });
          const areaTasksDone = areaTasksInWeek.filter(t => t.status === 'completed').length;

          const totalTarget = habitTarget + areaTasksInWeek.length;
          const totalDone = Math.min(habitTarget, habitDone) + areaTasksDone;
          const pct =
            totalTarget > 0 ? Math.min(100, Math.round((totalDone / totalTarget) * 100)) : 0;

          return { label: meta.label, pct, color: meta.color };
        });

        const activeChallengesSummary = activeChallenges.map(ch => {
          const obj = ch.objective_id ? objMap.get(ch.objective_id) : undefined;
          const objectiveTitle =
            obj?.title?.trim() || obj?.topic?.trim() || obj?.statement?.slice(0, 48) || ch.title;
          return {
            title: ch.title,
            objectiveTitle,
            areaLabel: resolveAreaMeta(ch.area).label,
          };
        });

        const [sy, sm, sd] = weekStartStr.split('-').map(Number);
        const [ey, em, ed] = todayStr.split('-').map(Number);
        const weekRangeLabel = `${sd} de ${MONTHS_ES[sm - 1]} al ${ed} de ${MONTHS_ES[em - 1]} de ${ey}`;

        const { subject, html, text } = buildWeeklyDigestEmail({
          firstName: user.first_name || 'Hola',
          weekRangeLabel,
          habitsDone7d,
          tasksDone7d,
          streak: Number(gam.current_streak || 0),
          longestStreak: Number(gam.longest_streak || 0),
          xp: Number(gam.xp || 0),
          levelName: levelMeta.name,
          nextLevelName: levelMeta.nextName,
          levelProgressPct: levelMeta.progressPct,
          xpToNext: levelMeta.xpToNext,
          areaRings,
          activeChallenges: activeChallengesSummary,
        });

        const sendRes = await sendBrevoTransactionalEmail({
          toEmail: user.email,
          toName: user.first_name || undefined,
          subject,
          html,
          text,
        });

        if (sendRes.ok) {
          sentCount += 1;
          await db
            .from('users')
            .update({
              preferences: { ...prefs, last_weekly_digest_date: todayStr },
              updated_at: new Date().toISOString(),
            })
            .eq('id', user.id);
          details.push({
            email: user.email,
            status: 'sent_weekly',
            sender: sendRes.senderEmail,
            habitsDone7d,
            tasksDone7d,
          });
        } else {
          details.push({
            email: user.email,
            status: 'error_weekly',
            error: sendRes.errorText,
          });
        }
      }
    }

    return Response.json(
      { ok: true, mode, date: defaultClock.dateStr, sentCount, details },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error('[conquo-email-digests] Unhandled error:', err);
    return Response.json(
      { error: 'Error inesperado al procesar correos de Conquo.' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
});
