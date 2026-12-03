import { createClient } from '@supabase/supabase-js';

const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
const nodeEnv =
  typeof globalThis !== 'undefined' && 'process' in globalThis
    ? ((globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
        ?.env ?? {})
    : {};

export const SUPABASE_URL = (
  metaEnv?.VITE_SUPABASE_URL ||
  metaEnv?.NEXT_PUBLIC_SUPABASE_URL ||
  nodeEnv.VITE_SUPABASE_URL ||
  nodeEnv.NEXT_PUBLIC_SUPABASE_URL ||
  'http://localhost:54321'
)
  .trim()
  .replace(/\/$/, '');

export const SUPABASE_ANON_KEY = (
  metaEnv?.VITE_SUPABASE_ANON_KEY ||
  metaEnv?.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  nodeEnv.VITE_SUPABASE_ANON_KEY ||
  nodeEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'anon-placeholder'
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
