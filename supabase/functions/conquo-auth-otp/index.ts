import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const SENDER = { name: 'Conquo', email: 'team@finaply.com' };
const CONQUO_APP_URL = 'https://www.conquo.app';
const CONQUO_LOGO_DARK_URL = 'https://www.conquo.app/images/conquo-logo-dark.png?v=3';
const CONQUO_LOGO_LIGHT_URL = 'https://www.conquo.app/images/conquo-logo-light.png?v=3';
const MAX_OTP_ATTEMPTS = 5;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendBrevoTransactionalEmail(params: {
  toEmail: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; status: number; errorText?: string }> {
  const brevoKey = (Deno.env.get('BREVO_API_KEY') || '')
    .trim()
    .replace(/^["']|["']$/g, '');

  if (!brevoKey) {
    console.error('[conquo-auth-otp] Missing BREVO_API_KEY secret');
    return { ok: false, status: 500, errorText: 'Missing BREVO_API_KEY' };
  }

  const recipient = params.toName?.trim()
    ? { email: params.toEmail, name: params.toName.trim() }
    : { email: params.toEmail };

  const res = await fetch(BREVO_API_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'api-key': brevoKey,
    },
    body: JSON.stringify({
      sender: SENDER,
      to: [recipient],
      subject: params.subject,
      htmlContent: params.html,
      textContent: params.text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('[conquo-auth-otp] Brevo error:', res.status, errText);
    return { ok: false, status: res.status, errorText: errText };
  }

  return { ok: true, status: res.status };
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSixDigitCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const num = 100000 + (buf[0] % 900000);
  return String(num);
}

function generateHexToken(byteLen = 32): string {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return Array.from(buf)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function buildVerificationEmailHtml(code: string): { html: string; text: string } {
  const text = `Tu código de seguridad para crear tu cuenta en Conquo es: ${code}\n\nEste código vence en 10 minutos.\nSi no solicitaste crear una cuenta en Conquo, podés ignorar este correo de forma segura.`;
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Código de seguridad Conquo</title>
</head>
<body style="margin:0;padding:0;background-color:#F6F2FF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1A1A1A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;background:#FFFFFF;border-radius:28px;padding:36px 28px;box-shadow:0 10px 30px rgba(26,26,26,0.06);">
          <tr>
            <td align="center" style="padding-bottom:18px;">
              <img
                src="${CONQUO_LOGO_DARK_URL}"
                width="216"
                height="55"
                alt="Conquo"
                style="display:block;width:216px;height:auto;margin:0 auto;border:0;"
              />
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom:16px;">
              <div style="display:inline-block;background:#D1FF74;color:#1A1A1A;font-weight:700;font-size:11px;letter-spacing:0.1em;padding:5px 16px;border-radius:999px;">
                CÓDIGO DE SEGURIDAD
              </div>
            </td>
          </tr>
          <tr>
            <td align="center" style="font-size:22px;font-weight:700;line-height:30px;color:#1A1A1A;padding-bottom:10px;">
              Verificá tu correo electrónico
            </td>
          </tr>
          <tr>
            <td align="center" style="font-size:14px;line-height:22px;color:#5C5C5C;padding-bottom:24px;">
              Ingresá este código de 6 dígitos en la aplicación para confirmar tu identidad y continuar con la creación de tu cuenta:
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom:24px;">
              <div style="background:#1A1A1A;color:#D1FF74;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:10px;padding:18px 26px;border-radius:20px;display:inline-block;">
                ${code}
              </div>
            </td>
          </tr>
          <tr>
            <td align="center" style="font-size:12.5px;line-height:19px;color:#7E7E7E;padding-bottom:16px;">
              Por tu seguridad, este código es de un solo uso y <strong>vence en 10 minutos</strong>. Una vez creada tu cuenta, siempre ingresarás con tu email y contraseña.
            </td>
          </tr>
          <tr>
            <td align="center" style="border-top:1px solid #EFEFEF;padding-top:16px;font-size:11.5px;line-height:17px;color:#9A9A9A;">
              Si no solicitaste crear una cuenta en Conquo, ignorá este mensaje. Nadie puede activar tu cuenta sin este código.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  return { html, text };
}

function buildPasswordRecoveryEmailHtml(recoveryUrl: string): { html: string; text: string } {
  const safeUrl = escapeHtml(recoveryUrl);
  const text = [
    `Recibimos una solicitud para restablecer tu contraseña en Conquo.`,
    ``,
    `Abrí este enlace para elegir una nueva contraseña:`,
    `${recoveryUrl}`,
    ``,
    `Este enlace es de un solo uso. Si no solicitaste cambiar tu contraseña, podés ignorar este correo de forma segura.`,
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Recuperá tu contraseña en Conquo</title>
</head>
<body style="margin:0;padding:0;background-color:#F6F2FF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1A1A1A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;background:#FFFFFF;border-radius:28px;padding:36px 28px;box-shadow:0 10px 30px rgba(26,26,26,0.06);">
          <tr>
            <td align="center" style="padding-bottom:18px;">
              <img
                src="${CONQUO_LOGO_DARK_URL}"
                width="216"
                height="55"
                alt="Conquo"
                style="display:block;width:216px;height:auto;margin:0 auto;border:0;"
              />
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom:16px;">
              <div style="display:inline-block;background:#D2B3FF;color:#1A1A1A;font-weight:700;font-size:11px;letter-spacing:0.1em;padding:5px 16px;border-radius:999px;">
                RECUPERAR CONTRASEÑA
              </div>
            </td>
          </tr>
          <tr>
            <td align="center" style="font-size:22px;font-weight:700;line-height:30px;color:#1A1A1A;padding-bottom:10px;">
              Elegí tu nueva contraseña
            </td>
          </tr>
          <tr>
            <td align="center" style="font-size:14px;line-height:22px;color:#5C5C5C;padding-bottom:26px;">
              Recibimos tu solicitud para restablecer el acceso a tu espacio en Conquo. Tocá el botón de abajo para crear una nueva clave segura:
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom:24px;">
              <a
                href="${safeUrl}"
                target="_blank"
                style="display:inline-block;background:#D1FF74;color:#1A1A1A;font-size:15px;font-weight:700;text-decoration:none;padding:15px 32px;border-radius:999px;border:2px solid #1A1A1A;"
              >
                Crear nueva contraseña &rarr;
              </a>
            </td>
          </tr>
          <tr>
            <td align="center" style="border-top:1px solid #EFEFEF;padding-top:16px;font-size:11.5px;line-height:17px;color:#9A9A9A;">
              Si no solicitaste cambiar tu contraseña, ignorá este correo: tu cuenta sigue protegida.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { html, text };
}

function buildWelcomeEmailHtml(params: {
  firstName: string;
  email: string;
  authMethod?: 'email' | 'google';
}): { subject: string; html: string; text: string } {
  const rawName = params.firstName.trim() || 'Hola';
  const safeName = escapeHtml(rawName);
  const safeEmail = escapeHtml(params.email);
  const loginHint =
    params.authMethod === 'google'
      ? 'Podés ingresar en 1 toque con tu cuenta de Google.'
      : 'Podés ingresar siempre con tu email y contraseña.';

  const subject = `¡Te damos la bienvenida a Conquo, ${rawName}! ✨ Tu espacio ya está activo`;

  const text = [
    `¡Qué alegría tenerte acá, ${rawName}!`,
    ``,
    `Acabás de abrir tu espacio en Conquo — tu sistema de acción consciente.`,
    ``,
    `Tus primeros 3 minutos en Conquo:`,
    `1. Elegí tu área (Relaciones, Bienestar, Finanzas) o creá tus propias categorías con +.`,
    `2. Conversá 5 pasos con Conqui IA para transformar tu meta en un desafío de 4 semanas.`,
    `3. Registrá tus hábitos diarios (+50 XP), dictá Notas Flash por voz (+30 XP) y subí de Despertar a Maestro.`,
    ``,
    `Entrá ahora a tu cuenta: ${CONQUO_APP_URL}/?screen=login`,
    `(${loginHint})`,
    ``,
    `Con cariño,`,
    `El equipo de Conquo & Conqui IA`,
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>¡Te damos la bienvenida a Conquo!</title>
</head>
<body style="margin:0;padding:0;background-color:#F2E9FF;font-family:'Poppins',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1A1A1A;-webkit-font-smoothing:antialiased;">
  <!-- Preheader oculto para vista previa en bandeja de entrada -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
    Tu espacio de acción consciente ya está listo, ${safeName}. Diseñá hoy tu primer desafío de 4 semanas junto a Conqui IA ✨&#847; &#847; &#847;
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F2E9FF;padding:32px 14px;">
    <tr>
      <td align="center">
        <!-- CONTENEDOR PRINCIPAL -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#FFFFFF;border-radius:32px;border:2px solid #1A1A1A;overflow:hidden;box-shadow:0 14px 0 #1A1A1A;">

          <!-- 0. CABECERA BLANCA OFICIAL — Imagotipo Primario a Color sobre Blanco (Manual Pág. 15) -->
          <tr>
            <td align="center" style="background-color:#FFFFFF;padding:24px 28px 20px;border-bottom:2px solid #1A1A1A;">
              <img
                src="${CONQUO_LOGO_DARK_URL}"
                width="216"
                height="55"
                alt="Conquo"
                style="display:block;width:216px;height:auto;margin:0 auto;border:0;"
              />
            </td>
          </tr>

          <!-- 1. HERO CORE BLACK + LIME LIFT + LAVENDER FLOW (Manual Págs. 6, 7 y 20) -->
          <tr>
            <td align="center" style="background-color:#1A1A1A;padding:38px 28px 36px;border-bottom:2px solid #1A1A1A;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" style="padding-bottom:16px;">
                    <span style="display:inline-block;background-color:#D1FF74;color:#1A1A1A;font-size:11px;font-weight:800;letter-spacing:1.2px;padding:6px 16px;border-radius:999px;">
                      ✦ SALÍ DEL PILOTO AUTOMÁTICO · NIVEL 1 DESPERTAR
                    </span>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="font-size:30px;font-weight:800;line-height:38px;color:#FFFFFF;padding-bottom:12px;">
                    ¡Qué alegría tenerte acá, <span style="color:#D1FF74;">${safeName}</span>!
                  </td>
                </tr>
                <tr>
                  <td align="center" style="font-size:15px;line-height:24px;color:#F2F2F2;max-width:440px;padding-bottom:14px;">
                    <strong>Conquo hace foco. Escucha. Acompaña. Impulsa.</strong> A partir de hoy, tus metas dejan de ser deseos sueltos y se transforman en acción consciente diaria.
                  </td>
                </tr>
                <tr>
                  <td align="center" style="font-size:12.5px;font-weight:700;letter-spacing:0.6px;color:#D2B3FF;padding-bottom:26px;">
                    WIN THE DAY, EVERY DAY &nbsp;·&nbsp; SISTEMA SOBRE MOTIVACIÓN
                  </td>
                </tr>
                <tr>
                  <td align="center">
                    <a
                      href="${CONQUO_APP_URL}/?screen=login"
                      target="_blank"
                      style="display:inline-block;background-color:#D1FF74;color:#1A1A1A;font-size:15px;font-weight:800;text-decoration:none;padding:16px 34px;border-radius:999px;border:2px solid #D1FF74;"
                    >
                      Entrar a mi espacio Conquo &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 2. CINTA LIME LIFT + CORE BLACK (WCAG VÁLIDO Pág. 20) -->
          <tr>
            <td align="center" style="background-color:#D1FF74;padding:11px 18px;border-bottom:2px solid #1A1A1A;font-size:11px;font-weight:800;letter-spacing:0.8px;color:#1A1A1A;">
              RELACIONES &nbsp;✦&nbsp; BIENESTAR &nbsp;✦&nbsp; FINANZAS &nbsp;✦&nbsp; + TUS CATEGORÍAS
            </td>
          </tr>

          <!-- 3. TUS PRIMEROS 3 MINUTOS EN CONQUO -->
          <tr>
            <td style="padding:34px 26px 18px;background-color:#FFFFFF;">
              <div style="text-align:center;margin-bottom:24px;">
                <span style="display:inline-block;background-color:#D2B3FF;color:#1A1A1A;font-size:11px;font-weight:800;letter-spacing:1px;padding:5px 14px;border-radius:999px;margin-bottom:8px;">
                  TU HOJA DE RUTA
                </span>
                <h2 style="margin:6px 0 0;font-size:22px;font-weight:800;line-height:30px;color:#1A1A1A;">
                  Cómo aprovechar Conquo desde hoy
                </h2>
              </div>

              <!-- Paso 1 -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FAF6FF;border:1.5px solid #D2B3FF;border-radius:20px;padding:16px;margin-bottom:12px;">
                <tr>
                  <td width="44" valign="top">
                    <div style="width:34px;height:34px;line-height:34px;text-align:center;border-radius:50%;background-color:#D2B3FF;color:#1A1A1A;font-weight:800;font-size:14px;">
                      1
                    </div>
                  </td>
                  <td valign="top">
                    <div style="font-size:15px;font-weight:800;color:#1A1A1A;margin-bottom:4px;">
                      Elegí un área o creá las tuyas con <span style="background-color:#1A1A1A;color:#D1FF74;padding:1px 7px;border-radius:999px;font-size:12px;">+</span>
                    </div>
                    <div style="font-size:13.5px;line-height:20px;color:#4E4466;">
                      Empezá por <strong>Relaciones</strong>, <strong>Bienestar</strong> o <strong>Finanzas</strong>, o sumá categorías propias como <em>Carrera</em>, <em>Estudios</em> o <em>Proyectos</em> con los 9 colores oficiales de Conquo.
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Paso 2 -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F8FFE8;border:1.5px solid #D1FF74;border-radius:20px;padding:16px;margin-bottom:12px;">
                <tr>
                  <td width="44" valign="top">
                    <div style="width:34px;height:34px;line-height:34px;text-align:center;border-radius:50%;background-color:#1A1A1A;color:#D1FF74;font-weight:800;font-size:14px;">
                      2
                    </div>
                  </td>
                  <td valign="top">
                    <div style="font-size:15px;font-weight:800;color:#1A1A1A;margin-bottom:4px;">
                      Diseñá tu plan en 5 pasos junto a Conqui IA
                    </div>
                    <div style="font-size:13.5px;line-height:20px;color:#3E4A24;">
                      Nuestro coach especialista aterriza tu objetivo en un <strong>desafío sostenible de 4 semanas</strong>, adaptable para editar o pausar por fechas sin culpa.
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Paso 3 -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FFF4F2;border:1.5px solid #FF7973;border-radius:20px;padding:16px;margin-bottom:8px;">
                <tr>
                  <td width="44" valign="top">
                    <div style="width:34px;height:34px;line-height:34px;text-align:center;border-radius:50%;background-color:#FF7973;color:#1A1A1A;font-weight:800;font-size:14px;">
                      3
                    </div>
                  </td>
                  <td valign="top">
                    <div style="font-size:15px;font-weight:800;color:#1A1A1A;margin-bottom:4px;">
                      Soltá tu mente en Mi Diario y subí de nivel
                    </div>
                    <div style="font-size:13.5px;line-height:20px;color:#5C3A36;">
                      Sumá <strong>+50 XP</strong> por hábito cumplido, dictá <strong>Notas Flash por voz</strong> (+30 XP) y avanzá por los 4 niveles: <em>Despertar &rarr; Constructor &rarr; Arquitecto &rarr; Maestro</em>.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 4. MENSAJE DE CONQUI IA + TIP DE APP MÓVIL -->
          <tr>
            <td style="padding:8px 26px 32px;background-color:#FFFFFF;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#1A1A1A;border-radius:22px;padding:22px;">
                <tr>
                  <td>
                    <div style="font-size:11.5px;font-weight:800;letter-spacing:1px;color:#D1FF74;margin-bottom:6px;">
                      💬 MENSAJE DE CONQUI IA
                    </div>
                    <div style="font-size:14px;line-height:22px;color:#FFFFFF;font-style:italic;margin-bottom:14px;">
                      &ldquo;No necesitás cambiar toda tu vida en un solo lunes: alcanza con elegir una prioridad hoy y sostener un pequeño bloque consciente esta semana. Te espero adentro para armarlo juntos.&rdquo;
                    </div>
                    <div style="border-top:1px solid rgba(210,179,255,0.22);padding-top:12px;font-size:12.5px;line-height:19px;color:#D2B3FF;">
                      📲 <strong>Tip móvil:</strong> abrí <a href="${CONQUO_APP_URL}" style="color:#D1FF74;font-weight:700;text-decoration:underline;">conquo.app</a> desde tu iPhone o Android y tocá <strong>«Instalar en tu celular»</strong> para usarla a pantalla completa como app nativa.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 5. PIE DE CORREO CORE BLACK + NEGATIVO BLANCO OFICIAL (Manual Págs. 15 y 37) -->
          <tr>
            <td align="center" style="background-color:#1A1A1A;border-top:1px solid #333333;padding:26px 26px;font-size:12px;line-height:19px;color:#F2F2F2;">
              <div style="margin-bottom:14px;">
                <img
                  src="${CONQUO_LOGO_LIGHT_URL}"
                  width="136"
                  height="35"
                  alt="Conquo"
                  style="display:block;width:136px;height:auto;margin:0 auto;border:0;"
                />
              </div>
              <div style="margin-bottom:6px;color:#D2B3FF;">
                Cuenta registrada con <strong style="color:#FFFFFF;">${safeEmail}</strong> · ${escapeHtml(loginHint)}
              </div>
              <div style="color:#BDBDBD;">
                <a href="${CONQUO_APP_URL}" style="color:#D1FF74;font-weight:700;text-decoration:none;">www.conquo.app</a>
                &nbsp;·&nbsp; Conquo — Sistema de acción consciente
              </div>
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

async function sendWelcomeEmailOnce(params: {
  // deno-lint-ignore no-explicit-any
  db: any;
  userId: string;
  email: string;
  firstName: string;
  authMethod: 'email' | 'google';
}): Promise<boolean> {
  try {
    const { data: userRow } = await params.db
      .from('users')
      .select('id, preferences')
      .eq('id', params.userId)
      .maybeSingle();

    const prevPrefs = ((userRow?.preferences as Record<string, unknown>) || {}) as Record<
      string,
      unknown
    >;

    // Idempotency guard: never send welcome email twice to the same user
    if (prevPrefs.welcome_email_sent_at) {
      return false;
    }

    const sentIso = new Date().toISOString();
    const isAutomatedLocalTest = params.email.endsWith('@finaply-test.local');

    if (!isAutomatedLocalTest) {
      const { subject, html, text } = buildWelcomeEmailHtml({
        firstName: params.firstName,
        email: params.email,
        authMethod: params.authMethod,
      });

      const sendRes = await sendBrevoTransactionalEmail({
        toEmail: params.email,
        toName: params.firstName,
        subject,
        html,
        text,
      });

      if (!sendRes.ok) {
        return false;
      }
    }

    await params.db
      .from('users')
      .update({
        preferences: {
          ...prevPrefs,
          welcome_email_sent_at: sentIso,
        },
      })
      .eq('id', params.userId);

    return true;
  } catch (err) {
    console.warn('[conquo-auth-otp] Welcome email non-blocking warning:', err);
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return Response.json(
      { error: 'Método no permitido' },
      { status: 405, headers: CORS_HEADERS }
    );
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

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || '');

    // =========================================================================
    // 0. EXCHANGE VERIFIED GOOGLE OAUTH BRIDGE TOKEN -> NATIVE SESSION LINK
    // =========================================================================
    if (action === 'exchange_google_bridge') {
      const bridgeAccessToken = String(body.bridgeAccessToken || '').trim();
      if (!bridgeAccessToken) {
        return Response.json(
          { error: 'Token de Google ausente.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const prodUrl = (
        Deno.env.get('CONQUO_PROD_SUPABASE_URL') ||
        'https://nzgytmmuevkusjceehbn.supabase.co'
      ).replace(/\/$/, '');
      const prodAnonKey = (Deno.env.get('CONQUO_PROD_ANON_KEY') || '').trim();

      if (!prodAnonKey) {
        return Response.json(
          { error: 'Puente OAuth de Google no configurado.' },
          { status: 500, headers: CORS_HEADERS }
        );
      }

      // Cryptographically verify the Google-authenticated session token against prod GoTrue
      const verifyRes = await fetch(`${prodUrl}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${bridgeAccessToken}`,
          apikey: prodAnonKey,
        },
      });

      if (!verifyRes.ok) {
        return Response.json(
          { error: 'No se pudo verificar la sesión de Google.' },
          { status: 401, headers: CORS_HEADERS }
        );
      }

      const googleUser = (await verifyRes.json()) as {
        email?: string;
        email_confirmed_at?: string | null;
        app_metadata?: { provider?: string; providers?: string[] };
        identities?: { provider?: string }[];
        user_metadata?: Record<string, unknown>;
      };

      const gEmail = String(googleUser.email || '').trim().toLowerCase();
      const isVerifiedIdentity =
        Boolean(googleUser.email_confirmed_at) ||
        googleUser.app_metadata?.provider === 'google' ||
        googleUser.app_metadata?.providers?.includes('google') ||
        googleUser.identities?.some(i => i.provider === 'google');

      if (!EMAIL_REGEX.test(gEmail) || !isVerifiedIdentity) {
        return Response.json(
          { error: 'La cuenta de Google no devolvió un correo verificado.' },
          { status: 401, headers: CORS_HEADERS }
        );
      }

      const meta = googleUser.user_metadata || {};
      const fullName = String(meta.full_name || meta.name || '').trim();
      const parts = fullName ? fullName.split(/\s+/) : [];
      const givenName = String(meta.given_name || meta.first_name || parts[0] || '').trim();
      const familyName = String(
        meta.family_name || meta.last_name || parts.slice(1).join(' ') || ''
      ).trim();
      const pictureUrl = String(meta.avatar_url || meta.picture || '').trim() || null;

      // Ensure verified user exists in local auth.users without overwriting any password
      const { data: createdLocal, error: createLocalErr } = await admin.auth.admin.createUser({
        email: gEmail,
        email_confirm: true,
        user_metadata: {
          first_name: givenName,
          last_name: familyName,
          given_name: givenName,
          family_name: familyName,
          full_name: fullName,
          avatar_url: pictureUrl,
          google_verified: true,
        },
      });

      if (createLocalErr && !createdLocal?.user) {
        // User already exists in local auth.users -> enrich Google metadata safely
        const { data: listed } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
        const found = listed?.users?.find(u => u.email?.toLowerCase() === gEmail);
        if (found) {
          const prevMeta = (found.user_metadata || {}) as Record<string, unknown>;
          await admin.auth.admin.updateUserById(found.id, {
            email_confirm: true,
            user_metadata: {
              ...prevMeta,
              first_name: prevMeta.first_name || givenName,
              last_name: prevMeta.last_name || familyName,
              given_name: givenName || prevMeta.given_name,
              family_name: familyName || prevMeta.family_name,
              avatar_url: prevMeta.avatar_url || pictureUrl,
              google_verified: true,
            },
          });
        }
      }

      // Mint a single-use native Supabase session token_hash for the client
      const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
        type: 'magiclink',
        email: gEmail,
      });

      const tokenHash = linkData?.properties?.hashed_token;
      if (linkErr || !tokenHash) {
        return Response.json(
          { error: 'No se pudo iniciar la sesión con tu cuenta de Gmail.' },
          { status: 500, headers: CORS_HEADERS }
        );
      }

      return Response.json(
        {
          ok: true,
          email: gEmail,
          tokenHash,
          googleProfile: {
            email: gEmail,
            firstName: givenName,
            lastName: familyName,
            avatarUrl: pictureUrl,
          },
        },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    // =========================================================================
    // 0b. SEND WELCOME EMAIL FOR AUTHENTICATED GOOGLE SIGNUP (IDEMPOTENT)
    // =========================================================================
    if (action === 'send_welcome_email') {
      const authHeader = req.headers.get('Authorization') || '';
      const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
      if (!jwt) {
        return Response.json(
          { error: 'Sesión no autorizada.' },
          { status: 401, headers: CORS_HEADERS }
        );
      }

      const {
        data: { user: authedUser },
        error: jwtErr,
      } = await admin.auth.getUser(jwt);

      if (jwtErr || !authedUser) {
        return Response.json(
          { error: 'Token de usuario inválido.' },
          { status: 401, headers: CORS_HEADERS }
        );
      }

      const { data: conquoUser } = await db
        .from('users')
        .select('id, email, first_name')
        .eq('auth_id', authedUser.id)
        .maybeSingle();

      if (!conquoUser) {
        return Response.json(
          { error: 'Perfil Conquo no encontrado.' },
          { status: 404, headers: CORS_HEADERS }
        );
      }

      const authMethod = body.authMethod === 'google' ? 'google' : 'email';
      const sent = await sendWelcomeEmailOnce({
        db,
        userId: conquoUser.id,
        email: conquoUser.email,
        firstName: conquoUser.first_name || 'Hola',
        authMethod,
      });

      return Response.json(
        { ok: true, sent },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const email = String(body.email || '').trim().toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
      return Response.json(
        { error: 'Ingresá una dirección de email válida.' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    // =========================================================================
    // 1. SEND 6-DIGIT SECURITY CODE VIA EMAIL
    // =========================================================================
    if (action === 'send_code') {
      // Check if Conquo account already exists for this email
      const { data: existingConquoUser } = await db
        .from('users')
        .select('id')
        .ilike('email', email)
        .maybeSingle();

      if (existingConquoUser) {
        return Response.json(
          {
            error:
              'Este email ya tiene una cuenta creada. Iniciá sesión con tu email y contraseña.',
            code: 'ACCOUNT_EXISTS',
          },
          { status: 409, headers: CORS_HEADERS }
        );
      }

      // Rate-limit: max 4 codes per email within 5 minutes
      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const { count: recentCount } = await db
        .from('email_verifications')
        .select('id', { count: 'exact', head: true })
        .eq('email', email)
        .gte('created_at', fiveMinAgo);

      if ((recentCount || 0) >= 4) {
        return Response.json(
          {
            error:
              'Enviamos varios códigos recientemente. Esperá unos minutos antes de volver a intentar.',
          },
          { status: 429, headers: CORS_HEADERS }
        );
      }

      // Invalidate any prior active OTPs for this email
      const nowIso = new Date().toISOString();
      await db
        .from('email_verifications')
        .update({ consumed_at: nowIso })
        .eq('email', email)
        .is('consumed_at', null);

      const code = generateSixDigitCode();
      const salt = generateHexToken(16);
      const digest = await sha256Hex(`otp:${email}:${salt}:${code}`);
      const codeHash = `${salt}:${digest}`;
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      const { error: insertErr } = await db.from('email_verifications').insert({
        email,
        code_hash: codeHash,
        expires_at: expiresAt,
      });

      if (insertErr) {
        console.error('[conquo-auth-otp] DB insert error:', insertErr);
        return Response.json(
          { error: 'No se pudo generar el código de verificación.' },
          { status: 500, headers: CORS_HEADERS }
        );
      }

      // Skip external SMTP call only for non-routable local E2E test addresses
      const isAutomatedLocalTest = email.endsWith('@finaply-test.local');
      if (!isAutomatedLocalTest) {
        const { html, text } = buildVerificationEmailHtml(code);
        const sendRes = await sendBrevoTransactionalEmail({
          toEmail: email,
          subject: `${code} es tu código de seguridad de Conquo`,
          html,
          text,
        });

        if (!sendRes.ok) {
          return Response.json(
            {
              error:
                sendRes.status === 500
                  ? 'Servicio de envío de correo no configurado.'
                  : 'No pudimos enviar el correo en este momento. Intentá nuevamente.',
            },
            { status: sendRes.status === 500 ? 500 : 502, headers: CORS_HEADERS }
          );
        }
      }

      return Response.json(
        { ok: true, expiresInSeconds: 600 },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    // =========================================================================
    // 2. VERIFY 6-DIGIT CODE -> ISSUE SINGLE-USE SIGNUP TOKEN
    // =========================================================================
    if (action === 'verify_code') {
      const code = String(body.code || '').replace(/\s+/g, '');
      if (!/^\d{6}$/.test(code)) {
        return Response.json(
          { error: 'Ingresá los 6 dígitos numéricos del código.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const { data: record } = await db
        .from('email_verifications')
        .select('id, code_hash, attempts, expires_at')
        .eq('email', email)
        .is('consumed_at', null)
        .is('verified_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!record) {
        return Response.json(
          { error: 'No encontramos un código activo. Solicitá uno nuevo.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (new Date(record.expires_at).getTime() < Date.now()) {
        await db
          .from('email_verifications')
          .update({ consumed_at: new Date().toISOString() })
          .eq('id', record.id);
        return Response.json(
          { error: 'El código venció. Pedí uno nuevo para continuar.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (record.attempts >= MAX_OTP_ATTEMPTS) {
        await db
          .from('email_verifications')
          .update({ consumed_at: new Date().toISOString() })
          .eq('id', record.id);
        return Response.json(
          { error: 'Superaste el máximo de intentos. Solicitá un nuevo código.' },
          { status: 429, headers: CORS_HEADERS }
        );
      }

      const [storedSalt, storedDigest] = String(record.code_hash || '').split(':');
      const expectedDigest = storedDigest
        ? await sha256Hex(`otp:${email}:${storedSalt}:${code}`)
        : await sha256Hex(`otp:${email}:${code}:${serviceRoleKey}`);
      const targetDigest = storedDigest || record.code_hash;

      if (expectedDigest !== targetDigest) {
        const nextAttempts = record.attempts + 1;
        const exhausted = nextAttempts >= MAX_OTP_ATTEMPTS;
        await db
          .from('email_verifications')
          .update({
            attempts: nextAttempts,
            ...(exhausted ? { consumed_at: new Date().toISOString() } : {}),
          })
          .eq('id', record.id);

        const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
        return Response.json(
          {
            error: exhausted
              ? 'Demasiados intentos fallidos. Solicitá un nuevo código.'
              : `Código incorrecto. Te ${remaining === 1 ? 'queda 1 intento' : `quedan ${remaining} intentos`}.`,
          },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const signupToken = generateHexToken(32);
      const tokenHash = await sha256Hex(`tok:${email}:${signupToken}`);
      const now = Date.now();

      const { error: updErr } = await db
        .from('email_verifications')
        .update({
          verification_token_hash: tokenHash,
          verified_at: new Date(now).toISOString(),
          expires_at: new Date(now + 15 * 60 * 1000).toISOString(),
        })
        .eq('id', record.id);

      if (updErr) {
        return Response.json(
          { error: 'No se pudo confirmar la verificación.' },
          { status: 500, headers: CORS_HEADERS }
        );
      }

      return Response.json(
        { ok: true, signupToken },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    // =========================================================================
    // 3. COMPLETE SIGNUP -> CREATE VERIFIED USER WITH EMAIL + PASSWORD
    // =========================================================================
    if (action === 'complete_signup') {
      const signupToken = String(body.signupToken || '').trim();
      const firstName = String(body.firstName || '').trim();
      const lastName = String(body.lastName || '').trim();
      const password = String(body.password || '');
      const rawAvatar = body.avatarUrl ? String(body.avatarUrl) : null;

      if (!signupToken) {
        return Response.json(
          { error: 'Tu sesión de verificación expiró. Volvé a verificar tu email.' },
          { status: 401, headers: CORS_HEADERS }
        );
      }
      if (!firstName || !lastName) {
        return Response.json(
          { error: 'Completá tu nombre y apellido.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }
      if (
        password.length < 8 ||
        !/[A-Z]/.test(password) ||
        !/[a-z]/.test(password) ||
        !/[0-9]/.test(password)
      ) {
        return Response.json(
          {
            error:
              'La contraseña debe tener al menos 8 caracteres, mayúsculas, minúsculas y números.',
          },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const expectedTokenHash = await sha256Hex(`tok:${email}:${signupToken}`);

      const { data: verifiedRow } = await db
        .from('email_verifications')
        .select('id, expires_at')
        .eq('email', email)
        .eq('verification_token_hash', expectedTokenHash)
        .not('verified_at', 'is', null)
        .is('consumed_at', null)
        .order('verified_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!verifiedRow || new Date(verifiedRow.expires_at).getTime() < Date.now()) {
        return Response.json(
          { error: 'La verificación venció. Por seguridad, solicitá un nuevo código.' },
          { status: 401, headers: CORS_HEADERS }
        );
      }

      // Consume token immediately so it can never be replayed
      const nowIso = new Date().toISOString();
      await db
        .from('email_verifications')
        .update({ consumed_at: nowIso })
        .eq('id', verifiedRow.id);

      // Provision or link verified auth.users account with password
      let authUserId: string | null = null;
      const { data: createdAuth, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          first_name: firstName,
          last_name: lastName,
        },
      });

      if (!createErr && createdAuth?.user) {
        authUserId = createdAuth.user.id;
      } else {
        // Check if email already exists in shared Finaply auth.users (ownership just proven via OTP!)
        const { data: finaplyProfile } = await admin
          .from('user_profile')
          .select('user_id')
          .ilike('email', email)
          .maybeSingle();

        let existingAuthId = finaplyProfile?.user_id as string | undefined;
        if (!existingAuthId) {
          const { data: listed } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
          existingAuthId = listed?.users?.find(u => u.email?.toLowerCase() === email)?.id;
        }

        if (!existingAuthId) {
          return Response.json(
            { error: createErr?.message || 'No se pudo crear el usuario.' },
            { status: 400, headers: CORS_HEADERS }
          );
        }

        const { error: updAuthErr } = await admin.auth.admin.updateUserById(existingAuthId, {
          password,
          email_confirm: true,
          user_metadata: {
            first_name: firstName,
            last_name: lastName,
          },
        });
        if (updAuthErr) {
          return Response.json(
            { error: updAuthErr.message || 'No se pudo configurar la contraseña.' },
            { status: 400, headers: CORS_HEADERS }
          );
        }
        authUserId = existingAuthId;
      }

      // Upload base64 data URL avatar to conquo-avatars bucket if provided
      let finalAvatarUrl: string | null = rawAvatar;
      if (rawAvatar && rawAvatar.startsWith('data:image/')) {
        try {
          const commaIdx = rawAvatar.indexOf(',');
          const meta = rawAvatar.slice(0, commaIdx);
          const b64 = rawAvatar.slice(commaIdx + 1);
          const mime = meta.match(/data:(image\/[a-zA-Z0-9+.-]+);/)?.[1] || 'image/jpeg';
          const binary = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
          const filePath = `${authUserId}/avatar-${Date.now()}.jpg`;
          const { error: upErr } = await admin.storage
            .from('conquo-avatars')
            .upload(filePath, binary, { contentType: mime, upsert: true });
          if (!upErr) {
            const { data: pub } = admin.storage.from('conquo-avatars').getPublicUrl(filePath);
            finalAvatarUrl = pub.publicUrl;
          }
        } catch (storageErr) {
          console.warn('[conquo-auth-otp] Avatar upload fallback:', storageErr);
        }
      }

      // Provision isolated conquo_obj.users + conquo_obj.user_gamification
      const { data: profile, error: profErr } = await db
        .from('users')
        .upsert(
          {
            auth_id: authUserId,
            email,
            first_name: firstName,
            last_name: lastName,
            avatar_url: finalAvatarUrl,
            email_verified_at: nowIso,
            terms_accepted_at: nowIso,
            onboarding_completed_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: 'auth_id' }
        )
        .select('id, auth_id, email, first_name, last_name, avatar_url')
        .single();

      if (profErr || !profile) {
        console.error('[conquo-auth-otp] conquo_obj.users upsert error:', profErr);
        return Response.json(
          { error: 'No se pudo guardar el perfil de usuario.' },
          { status: 500, headers: CORS_HEADERS }
        );
      }

      await db
        .from('user_gamification')
        .upsert({ user_id: profile.id }, { onConflict: 'user_id', ignoreDuplicates: true });

      const welcomeEmailSent = await sendWelcomeEmailOnce({
        db,
        userId: profile.id,
        email: profile.email,
        firstName: profile.first_name || firstName,
        authMethod: 'email',
      });

      return Response.json(
        { ok: true, email: profile.email, welcomeEmailSent },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    // =========================================================================
    // ACTION: send_password_reset (Branded Conquo password recovery via Brevo)
    // =========================================================================
    if (action === 'send_password_reset') {
      const email = String(body.email || '')
        .trim()
        .toLowerCase();
      if (!EMAIL_REGEX.test(email)) {
        return Response.json(
          { error: 'Ingresá una dirección de email válida.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const rawRedirect = String(body.redirectTo || '').trim();
      const redirectTo =
        rawRedirect.startsWith('http://localhost:') ||
        rawRedirect.startsWith('https://conquo.app') ||
        rawRedirect.startsWith('https://www.conquo.app')
          ? rawRedirect
          : `${CONQUO_APP_URL}/?screen=reset-password`;

      const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
        type: 'recovery',
        email,
        options: { redirectTo },
      });

      // Return 200 even if email is not registered (prevents account enumeration)
      if (linkErr || !linkData?.properties?.action_link) {
        return Response.json({ ok: true }, { status: 200, headers: CORS_HEADERS });
      }

      const isAutomatedLocalTest = email.endsWith('@finaply-test.local');
      if (!isAutomatedLocalTest) {
        const { html, text } = buildPasswordRecoveryEmailHtml(linkData.properties.action_link);
        const sendRes = await sendBrevoTransactionalEmail({
          toEmail: email,
          subject: 'Recuperá tu contraseña en Conquo',
          html,
          text,
        });
        if (!sendRes.ok) {
          return Response.json(
            { error: 'No pudimos enviar el correo de recuperación. Intentá nuevamente.' },
            { status: 502, headers: CORS_HEADERS }
          );
        }
      }

      return Response.json({ ok: true }, { status: 200, headers: CORS_HEADERS });
    }

    return Response.json(
      { error: 'Acción inválida' },
      { status: 400, headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error('[conquo-auth-otp] Unhandled error:', err);
    return Response.json(
      { error: 'Error inesperado en el servidor de autenticación.' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
});
