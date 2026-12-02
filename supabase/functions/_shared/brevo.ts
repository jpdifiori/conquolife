export const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
export const BREVO_SENDERS_URL = 'https://api.brevo.com/v3/senders';

export const PREFERRED_CONQUO_SENDER = { name: 'Conquo', email: 'hola@conquo.app' };
export const FALLBACK_CONQUO_SENDER = { name: 'Conquo', email: 'team@finaply.com' };

export const CONQUO_APP_URL = 'https://www.conquo.app';
export const CONQUO_LOGO_DARK_URL = 'https://www.conquo.app/images/conquo-logo-dark.png?v=3';
export const CONQUO_LOGO_LIGHT_URL = 'https://www.conquo.app/images/conquo-logo-light.png?v=3';

let cachedSender: { name: string; email: string } | null = null;
let cachedSenderCheckedAt = 0;
const SENDER_CACHE_TTL_MS = 10 * 60 * 1000;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getBrevoApiKey(): string {
  return (Deno.env.get('BREVO_API_KEY') || '')
    .trim()
    .replace(/^["']|["']$/g, '');
}

/**
 * Automatically selects `Conquo <hola@conquo.app>` as soon as `conquo.app` is verified/active
 * in Brevo, while falling back seamlessly to `Conquo <team@finaply.com>` until DNS propagates.
 */
export async function resolveActiveConquoSender(
  brevoKey: string
): Promise<{ name: string; email: string }> {
  const explicitSender = (Deno.env.get('CONQUO_SENDER_EMAIL') || '').trim().toLowerCase();
  if (explicitSender.includes('@')) {
    return { name: 'Conquo', email: explicitSender };
  }

  const now = Date.now();
  if (cachedSender && now - cachedSenderCheckedAt < SENDER_CACHE_TTL_MS) {
    return cachedSender;
  }

  try {
    const res = await fetch(BREVO_SENDERS_URL, {
      headers: {
        Accept: 'application/json',
        'api-key': brevoKey,
      },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        senders?: { name?: string; email?: string; active?: boolean }[];
      };
      const conquoSender = data.senders?.find(
        s => s.email?.toLowerCase() === PREFERRED_CONQUO_SENDER.email && s.active === true
      );
      cachedSender = conquoSender ? PREFERRED_CONQUO_SENDER : FALLBACK_CONQUO_SENDER;
      cachedSenderCheckedAt = now;
      return cachedSender;
    }
  } catch (err) {
    console.warn('[brevo] Sender lookup warning, using fallback sender:', err);
  }

  return FALLBACK_CONQUO_SENDER;
}

export async function sendBrevoTransactionalEmail(params: {
  toEmail: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; status: number; senderEmail?: string; errorText?: string }> {
  const brevoKey = getBrevoApiKey();

  if (!brevoKey) {
    console.error('[brevo] Missing BREVO_API_KEY secret');
    return { ok: false, status: 500, errorText: 'Missing BREVO_API_KEY' };
  }

  const sender = await resolveActiveConquoSender(brevoKey);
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
      sender,
      to: [recipient],
      subject: params.subject,
      htmlContent: params.html,
      textContent: params.text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('[brevo] Send error:', res.status, errText);
    return { ok: false, status: res.status, senderEmail: sender.email, errorText: errText };
  }

  return { ok: true, status: res.status, senderEmail: sender.email };
}
