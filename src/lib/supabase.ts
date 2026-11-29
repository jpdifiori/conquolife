import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('[Conquo] Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY en .env.local');
}

export const INITIAL_BOOT_SEARCH =
  typeof window !== 'undefined' ? window.location.search : '';
export const INITIAL_BOOT_HASH =
  typeof window !== 'undefined' ? window.location.hash : '';

const isOAuthBridgeCallback =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('oauth_bridge') === 'prod';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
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
