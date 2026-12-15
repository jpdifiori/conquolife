import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = (
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  (import.meta.env.NEXT_PUBLIC_SUPABASE_URL as string | undefined) ||
  ''
)
  .trim()
  .replace(/\/$/, '');

export const SUPABASE_ANON_KEY = (
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  (import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string | undefined) ||
  ''
).trim();

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn(
    '[Conquo] Faltan VITE_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL o ANON_KEY en el entorno'
  );
}

export const INITIAL_BOOT_SEARCH =
  typeof window !== 'undefined' ? window.location.search : '';
export const INITIAL_BOOT_HASH =
  typeof window !== 'undefined' ? window.location.hash : '';

const isOAuthBridgeCallback =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('oauth_bridge') === 'prod';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: !isOAuthBridgeCallback,
    storageKey: 'conquo_obj_auth',
  },
});

/** Dedicated accessor for the isolated conquo_obj schema */
export function conquoDb() {
  return supabase.schema('conquo_obj');
}
