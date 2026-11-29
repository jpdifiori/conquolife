import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const SENDER = { name: 'Conquo', email: 'team@finaply.com' };
const MAX_OTP_ATTEMPTS = 5;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
            <td align="center" style="padding-bottom:16px;">
              <div style="display:inline-block;background:#D1FF74;color:#1A1A1A;font-weight:700;font-size:12px;letter-spacing:0.1em;padding:6px 18px;border-radius:999px;">
                CONQUO · SEGURIDAD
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
        const brevoKey = (Deno.env.get('BREVO_API_KEY') || '')
          .trim()
          .replace(/^["']|["']$/g, '');

        if (!brevoKey) {
          console.error('[conquo-auth-otp] Missing BREVO_API_KEY secret');
          return Response.json(
            { error: 'Servicio de envío de correo no configurado.' },
            { status: 500, headers: CORS_HEADERS }
          );
        }

        const { html, text } = buildVerificationEmailHtml(code);
        const emailRes = await fetch(BREVO_API_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'api-key': brevoKey,
          },
          body: JSON.stringify({
            sender: SENDER,
            to: [{ email }],
            subject: `${code} es tu código de seguridad de Conquo`,
            htmlContent: html,
            textContent: text,
          }),
        });

        if (!emailRes.ok) {
          const errText = await emailRes.text();
          console.error('[conquo-auth-otp] Brevo error:', emailRes.status, errText);
          return Response.json(
            { error: 'No pudimos enviar el correo en este momento. Intentá nuevamente.' },
            { status: 502, headers: CORS_HEADERS }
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

      return Response.json(
        { ok: true, email: profile.email },
        { status: 200, headers: CORS_HEADERS }
      );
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
