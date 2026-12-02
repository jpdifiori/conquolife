const DEFAULT_PROD_SUPABASE_URL = 'https://nzgytmmuevkusjceehbn.supabase.co';

/**
 * Centralized Vercel Cron forwarder to Supabase Edge Function `conquo-email-digests`.
 * Reused by both `/api/cron/daily-digest` and `/api/cron/weekly-digest`.
 */
export async function triggerConquoEmailDigest(mode, req, res) {
  try {
    const baseUrl = (
      process.env.VITE_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      DEFAULT_PROD_SUPABASE_URL
    ).replace(/\/$/, '');

    const secret = (process.env.CONQUO_DIGEST_SECRET || process.env.CRON_SECRET || '').trim();
    const headers = { 'Content-Type': 'application/json' };
    if (secret) {
      headers.Authorization = `Bearer ${secret}`;
    }

    const upstream = await fetch(`${baseUrl}/functions/v1/conquo-email-digests`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode }),
    });

    const payload = await upstream.json().catch(() => ({}));
    return res.status(upstream.status).json(payload);
  } catch (err) {
    console.error(`[conquo-${mode}-digest] Cron forward error:`, err);
    return res.status(500).json({ ok: false, error: 'Cron trigger failed' });
  }
}
