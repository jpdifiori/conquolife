/* ==========================================================================
   Auth Service — Real Supabase Auth + Google (Gmail) Account Creation & OAuth
   + 6-Digit Email OTP Verification + Centralized Remembered Email Storage
   ========================================================================== */

import type { User } from '@supabase/supabase-js';
import {
  supabase,
  conquoDb,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  INITIAL_BOOT_HASH,
  INITIAL_BOOT_SEARCH,
} from '../lib/supabase';
import {
  resolveUserTimeZone,
  type ConquoUser,
  type SubscriptionPlanId,
  type UserPreferences,
} from '../types/conquo';

const USER_COLUMNS =
  'id, auth_id, email, first_name, last_name, avatar_url, gender, birth_date, city, country, subscription_plan, account_status, pause_duration, pause_reason, pause_start, paused_until, onboarding_completed_at, preferences';

const REMEMBER_EMAIL_KEY = 'conquo_remembered_email';
const REMEMBER_PREF_KEY = 'conquo_remember_email_enabled';
const PENDING_OAUTH_FLOW_KEY = 'conquo_pending_oauth_flow';
const PROD_GOOGLE_OAUTH_ORIGIN = 'https://nzgytmmuevkusjceehbn.supabase.co';

let oauthBootConsumed = false;
let oauthCallbackInProgress = false;
let cachedOAuthStartedAt = 0;
let cachedOAuthCallbackPromise: Promise<ConsumedGoogleOAuthResult> | null = null;

export function isHandlingGoogleOAuthCallback(): boolean {
  return oauthCallbackInProgress;
}

export interface GoogleProfileSeed {
  email: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
}

/* --------------------------------------------------------------------------
   Centralized "Recordar mi email" Helpers (single source of truth)
   -------------------------------------------------------------------------- */

export function getRememberedEmail(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (localStorage.getItem(REMEMBER_EMAIL_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function isRememberEmailEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const pref = localStorage.getItem(REMEMBER_PREF_KEY);
    if (pref === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveRememberedEmail(email: string, remember: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(REMEMBER_PREF_KEY, remember ? 'true' : 'false');
    if (remember && email.trim()) {
      localStorage.setItem(REMEMBER_EMAIL_KEY, email.trim().toLowerCase());
    } else {
      localStorage.removeItem(REMEMBER_EMAIL_KEY);
    }
  } catch {
    // Storage unavailable (private mode)
  }
}

export function clearRememberedEmail(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(REMEMBER_EMAIL_KEY);
    localStorage.setItem(REMEMBER_PREF_KEY, 'false');
  } catch {
    // Storage unavailable
  }
}

/* --------------------------------------------------------------------------
   Centralized Edge Function Caller (`conquo-auth-otp`)
   -------------------------------------------------------------------------- */

async function callAuthOtpFunction(
  payload: Record<string, unknown>,
  accessToken?: string
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/conquo-auth-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken || SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: response.ok && Boolean(data.ok), status: response.status, data };
  } catch {
    return {
      ok: false,
      status: 0,
      data: { error: 'Error de conexión. Verificá tu internet e intentá nuevamente.' },
    };
  }
}

/* --------------------------------------------------------------------------
   Centralized Google Metadata Extractor & Profile Lookup
   -------------------------------------------------------------------------- */

export function extractGoogleProfileSeed(authUser: User): GoogleProfileSeed {
  const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
  const fullName = String(meta.full_name || meta.name || '').trim();
  const parts = fullName ? fullName.split(/\s+/) : [];
  const firstName = String(meta.given_name || meta.first_name || parts[0] || '').trim();
  const lastName = String(
    meta.family_name || meta.last_name || parts.slice(1).join(' ') || ''
  ).trim();
  const rawAvatar = String(meta.avatar_url || meta.picture || '').trim();

  return {
    email: (authUser.email || '').trim().toLowerCase(),
    firstName,
    lastName,
    avatarUrl: rawAvatar && rawAvatar.startsWith('http') ? rawAvatar : null,
  };
}

/** Checks if a Conquo profile already exists in conquo_obj.users without auto-creating */
export async function findExistingConquoUser(authId: string): Promise<ConquoUser | null> {
  const { data } = await conquoDb()
    .from('users')
    .select(USER_COLUMNS)
    .eq('auth_id', authId)
    .maybeSingle();

  return (data as ConquoUser) || null;
}

/** Syncs or creates the user's profile inside conquo_obj.users from auth.users + public.user_profile */
export async function syncConquoUser(authUser: User): Promise<ConquoUser | null> {
  const db = conquoDb();
  const seed = extractGoogleProfileSeed(authUser);

  const existing = await findExistingConquoUser(authUser.id);
  const detectedTz = resolveUserTimeZone(existing?.preferences);
  if (existing) {
    const needsAvatar = !existing.avatar_url && Boolean(seed.avatarUrl);
    const needsTz = !existing.preferences?.timezone && Boolean(detectedTz);
    if (needsAvatar || needsTz) {
      const updated = await updateConquoUserProfile(existing.id, {
        ...(needsAvatar ? { avatar_url: seed.avatarUrl } : {}),
        ...(needsTz
          ? { preferences: { ...(existing.preferences || {}), timezone: detectedTz } }
          : {}),
      });
      if (updated) return updated;
    }
    await db
      .from('user_gamification')
      .upsert({ user_id: existing.id }, { onConflict: 'user_id', ignoreDuplicates: true });
    return existing;
  }

  // Read initial name/preferences from Finaply's shared public.user_profile (read-only)
  let firstName = seed.firstName;
  let lastName = seed.lastName;

  if (!firstName) {
    const { data: finaplyProfile } = await supabase
      .from('user_profile')
      .select('full_name, preferences')
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (finaplyProfile) {
      const prefs = (finaplyProfile.preferences || {}) as Record<string, string>;
      if (prefs.first_name) {
        firstName = prefs.first_name;
        lastName = prefs.last_name || '';
      } else if (finaplyProfile.full_name) {
        const parts = String(finaplyProfile.full_name).trim().split(/\s+/);
        firstName = parts[0] || '';
        lastName = parts.slice(1).join(' ');
      }
    }
  }

  if (!firstName && seed.email) {
    const local = seed.email.split('@')[0];
    firstName = local.charAt(0).toUpperCase() + local.slice(1);
  }

  const { data: created, error } = await db
    .from('users')
    .upsert(
      {
        auth_id: authUser.id,
        email: seed.email,
        first_name: firstName || 'Usuario',
        last_name: lastName || '',
        avatar_url: seed.avatarUrl,
        email_verified_at: authUser.email_confirmed_at || new Date().toISOString(),
        terms_accepted_at: new Date().toISOString(),
        onboarding_completed_at: new Date().toISOString(),
      },
      { onConflict: 'auth_id' }
    )
    .select(USER_COLUMNS)
    .single();

  if (error || !created) {
    console.error('[Conquo Auth] Error sincronizando conquo_obj.users:', error);
    return null;
  }

  await db
    .from('user_gamification')
    .upsert({ user_id: created.id }, { onConflict: 'user_id', ignoreDuplicates: true });

  return created as ConquoUser;
}

/* --------------------------------------------------------------------------
   Google (Gmail) Account Creation & OAuth Flow
   -------------------------------------------------------------------------- */

/** Starts Google OAuth (Gmail account picker) for either Account Creation ('signup') or Sign-In ('login') */
export async function startGoogleAuthFlow(
  flow: 'signup' | 'login' = 'signup'
): Promise<{ success: boolean; error?: string }> {
  if (typeof window === 'undefined') return { success: false };

  try {
    sessionStorage.setItem(PENDING_OAUTH_FLOW_KEY, flow);
  } catch {
    // Ignore private storage restriction
  }

  // When running against conquo_dev (izleitebdsuptwxcykzr), Google Cloud Console whitelists
  // conquo_prod's callback URI; route through the verified prod OAuth authorize endpoint
  // and exchange the Google-verified token back on return.
  const usesDevBridge = SUPABASE_URL.includes('izleitebdsuptwxcykzr.supabase.co');

  if (usesDevBridge) {
    const callbackUrl = `${window.location.origin}/?oauth_flow=${flow}&oauth_bridge=prod`;
    const authUrl = `${PROD_GOOGLE_OAUTH_ORIGIN}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(
      callbackUrl
    )}&prompt=select_account`;
    window.location.assign(authUrl);
    return { success: true };
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/?oauth_flow=${flow}`,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    return { success: false, error: error.message };
  }
  return { success: true };
}

/** Federated OAuth Sign-In / Sign-Up (Google / Apple) */
export async function signInWithProvider(
  provider: 'google' | 'apple',
  flow: 'signup' | 'login' = 'login'
): Promise<{ success: boolean; email?: string; error?: string }> {
  if (provider === 'google') {
    return startGoogleAuthFlow(flow);
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${window.location.origin}/?oauth_flow=${flow}` },
  });
  if (error) {
    return { success: false, error: error.message };
  }
  return { success: true };
}

export const signInWithGoogle = (flow: 'signup' | 'login' = 'signup') =>
  startGoogleAuthFlow(flow);

export interface ConsumedGoogleOAuthResult {
  handled: boolean;
  flow: 'signup' | 'login' | null;
  authUser: User | null;
  existingProfile: ConquoUser | null;
  googleSeed?: GoogleProfileSeed;
  error?: string;
}

/**
 * Inspects URL query/hash on app boot to process Google (Gmail) OAuth callbacks.
 * - For brand-new Gmail users: returns `existingProfile: null` + `googleSeed` so App routes
 *   them into `AccountDetailsScreen` -> `ProfilePhotoScreen` to finish creating their account.
 * - For returning Gmail users: syncs `conquo_obj.users`, remembers their Gmail, and returns `existingProfile`.
 */
export async function consumeGoogleOAuthCallbackIfPresent(): Promise<ConsumedGoogleOAuthResult> {
  if (typeof window === 'undefined') {
    return { handled: false, flow: null, authUser: null, existingProfile: null };
  }

  // Deduplicate across React 19 <StrictMode> double-invocation (even after URL bar is cleaned)
  if (
    cachedOAuthCallbackPromise &&
    (oauthCallbackInProgress ||
      (!window.location.hash && Date.now() - cachedOAuthStartedAt < 3000))
  ) {
    return cachedOAuthCallbackPromise;
  }

  const rawSearch = window.location.search || (!oauthBootConsumed ? INITIAL_BOOT_SEARCH : '');
  const sourceHash = window.location.hash || (!oauthBootConsumed ? INITIAL_BOOT_HASH : '');
  const searchParams = new URLSearchParams(rawSearch);
  const rawHash = sourceHash.startsWith('#') ? sourceHash.slice(1) : sourceHash;
  const hashParams = new URLSearchParams(rawHash);

  const urlFlow = searchParams.get('oauth_flow') as 'signup' | 'login' | null;
  const isProdBridge = searchParams.get('oauth_bridge') === 'prod';
  let storedFlow: 'signup' | 'login' | null = null;
  try {
    storedFlow = sessionStorage.getItem(PENDING_OAUTH_FLOW_KEY) as 'signup' | 'login' | null;
  } catch {
    // Ignore
  }

  const oauthError =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error');

  if (!urlFlow && !storedFlow && !isProdBridge && !oauthError) {
    return { handled: false, flow: null, authUser: null, existingProfile: null };
  }

  cachedOAuthStartedAt = Date.now();
  oauthCallbackInProgress = true;
  cachedOAuthCallbackPromise = (async (): Promise<ConsumedGoogleOAuthResult> => {
    try {
    const clearOAuthUrlAndStorage = () => {
      oauthBootConsumed = true;
      try {
        sessionStorage.removeItem(PENDING_OAUTH_FLOW_KEY);
      } catch {
        // Ignore
      }
      const cleanSearch = new URLSearchParams(window.location.search);
      cleanSearch.delete('oauth_flow');
      cleanSearch.delete('oauth_bridge');
      cleanSearch.delete('error');
      cleanSearch.delete('error_description');
      cleanSearch.delete('code');
      const qs = cleanSearch.toString();
      const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
      window.history.replaceState({}, document.title, cleanUrl);
    };

    if (oauthError && (urlFlow || storedFlow || isProdBridge)) {
      const resolvedFlow = urlFlow || storedFlow || 'signup';
      clearOAuthUrlAndStorage();
      return {
        handled: true,
        flow: resolvedFlow,
        authUser: null,
        existingProfile: null,
        error: decodeURIComponent(oauthError.replace(/\+/g, ' ')),
      };
    }

    const bridgeAccessToken = hashParams.get('access_token');
    if (isProdBridge && bridgeAccessToken) {
      const resolvedFlow = urlFlow || storedFlow || 'signup';
      clearOAuthUrlAndStorage();

      const { ok, data } = await callAuthOtpFunction({
        action: 'exchange_google_bridge',
        bridgeAccessToken,
      });

      if (!ok || !data.tokenHash) {
        return {
          handled: true,
          flow: resolvedFlow,
          authUser: null,
          existingProfile: null,
          error: String(data.error || 'No se pudo conectar con tu cuenta de Gmail.'),
        };
      }

      const { data: verified, error: verifyErr } = await supabase.auth.verifyOtp({
        token_hash: String(data.tokenHash),
        type: 'magiclink',
      });

      if (verifyErr || !verified.user) {
        return {
          handled: true,
          flow: resolvedFlow,
          authUser: null,
          existingProfile: null,
          error: verifyErr?.message || 'No se pudo abrir la sesión de Gmail.',
        };
      }

      const seed = extractGoogleProfileSeed(verified.user);
      const gp = (data.googleProfile || {}) as Partial<GoogleProfileSeed>;
      const mergedSeed: GoogleProfileSeed = {
        email: gp.email || seed.email,
        firstName: gp.firstName || seed.firstName,
        lastName: gp.lastName || seed.lastName,
        avatarUrl: gp.avatarUrl || seed.avatarUrl,
      };

      const existing = await findExistingConquoUser(verified.user.id);
      if (existing) {
        const synced = await syncConquoUser(verified.user);
        if (mergedSeed.email) saveRememberedEmail(mergedSeed.email, true);
        return {
          handled: true,
          flow: resolvedFlow,
          authUser: verified.user,
          existingProfile: synced || existing,
          googleSeed: mergedSeed,
        };
      }

      return {
        handled: true,
        flow: 'signup',
        authUser: verified.user,
        existingProfile: null,
        googleSeed: mergedSeed,
      };
    }

    if (urlFlow || storedFlow) {
      const resolvedFlow = urlFlow || storedFlow || 'signup';
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        return { handled: false, flow: null, authUser: null, existingProfile: null };
      }

      clearOAuthUrlAndStorage();
      const seed = extractGoogleProfileSeed(session.user);
      const existing = await findExistingConquoUser(session.user.id);

      if (existing) {
        const synced = await syncConquoUser(session.user);
        if (seed.email) saveRememberedEmail(seed.email, true);
        return {
          handled: true,
          flow: resolvedFlow,
          authUser: session.user,
          existingProfile: synced || existing,
          googleSeed: seed,
        };
      }

      return {
        handled: true,
        flow: 'signup',
        authUser: session.user,
        existingProfile: null,
        googleSeed: seed,
      };
    }

      return { handled: false, flow: null, authUser: null, existingProfile: null };
    } finally {
      oauthCallbackInProgress = false;
    }
  })();

  return cachedOAuthCallbackPromise;
}

/**
 * Completes account creation for a user authenticated via Google (Gmail).
 * Optionally attaches a password if the user also wants Email+Clave login,
 * provisions conquo_obj.users + user_gamification, and remembers their Gmail.
 */
export async function completeGoogleAccountCreation(params: {
  firstName: string;
  lastName: string;
  password?: string;
  avatarUrl?: string | null;
}): Promise<{ success: boolean; user?: ConquoUser; error?: string }> {
  const firstName = params.firstName.trim();
  const lastName = params.lastName.trim();
  if (!firstName || !lastName) {
    return { success: false, error: 'Completá tu nombre y apellido' };
  }

  if (params.password && params.password.length > 0) {
    const pwCheck = validatePassword(params.password);
    if (!pwCheck.isValid) {
      return {
        success: false,
        error: 'La contraseña debe tener al menos 8 caracteres, mayúsculas, minúsculas y números',
      };
    }
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  let authUser = session?.user || null;
  if (!authUser) {
    return {
      success: false,
      error: 'Tu sesión de Google expiró. Volvé a conectar tu cuenta de Gmail.',
    };
  }

  const updatePayload: {
    password?: string;
    data: Record<string, unknown>;
  } = {
    data: {
      first_name: firstName,
      last_name: lastName,
      ...(params.avatarUrl ? { avatar_url: params.avatarUrl } : {}),
    },
  };
  if (params.password && params.password.length > 0) {
    updatePayload.password = params.password;
  }

  const { data: updatedAuth, error: updErr } = await supabase.auth.updateUser(updatePayload);
  if (updErr) {
    return { success: false, error: updErr.message };
  }
  if (updatedAuth.user) {
    authUser = updatedAuth.user;
  }

  const email = (authUser.email || '').trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const db = conquoDb();

  const { data: profile, error: profErr } = await db
    .from('users')
    .upsert(
      {
        auth_id: authUser.id,
        email,
        first_name: firstName,
        last_name: lastName,
        avatar_url: params.avatarUrl || null,
        email_verified_at: nowIso,
        terms_accepted_at: nowIso,
        onboarding_completed_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'auth_id' }
    )
    .select(USER_COLUMNS)
    .single();

  if (profErr || !profile) {
    return { success: false, error: profErr?.message || 'No se pudo crear tu perfil en Conquo' };
  }

  await db
    .from('user_gamification')
    .upsert({ user_id: profile.id }, { onConflict: 'user_id', ignoreDuplicates: true });

  if (email) {
    saveRememberedEmail(email, true);
  }

  // Trigger non-blocking welcome email for newly created Google account
  if (session?.access_token) {
    void callAuthOtpFunction(
      { action: 'send_welcome_email', authMethod: 'google' },
      session.access_token
    );
  }

  return { success: true, user: profile as ConquoUser };
}

/* --------------------------------------------------------------------------
   Sign-In (Email + Password) & Password Recovery
   -------------------------------------------------------------------------- */

/** Real login with Email + Password (primary authentication once account is created) */
export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<{ success: boolean; user?: ConquoUser; error?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (error || !data.user) {
    return {
      success: false,
      error:
        error?.message === 'Invalid login credentials'
          ? 'Email o contraseña incorrectos'
          : error?.message || 'No se pudo iniciar sesión',
    };
  }

  const profile = await syncConquoUser(data.user);
  return { success: true, user: profile || undefined };
}

/** Sends branded Conquo password recovery email via conquo-auth-otp (Brevo) */
export async function sendPasswordReset(
  email: string
): Promise<{ success: boolean; error?: string }> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmail(normalized)) {
    return { success: false, error: 'Ingresá tu email arriba para recuperar tu contraseña' };
  }
  const { ok, data } = await callAuthOtpFunction({
    action: 'send_password_reset',
    email: normalized,
    redirectTo: `${window.location.origin}/?screen=reset-password`,
  });
  if (!ok) {
    return {
      success: false,
      error: String(data.error || 'No se pudo enviar el correo de recuperación'),
    };
  }
  return { success: true };
}

/** Updates user password during PASSWORD_RECOVERY or authenticated session */
export async function updateUserPassword(
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  const check = validatePassword(newPassword);
  if (!check.isValid) {
    return {
      success: false,
      error: 'La contraseña debe tener al menos 8 caracteres, mayúsculas, minúsculas y números',
    };
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    return { success: false, error: error.message };
  }
  return { success: true };
}

/* --------------------------------------------------------------------------
   Secure Account Creation with 6-Digit Email Security Code (`conquo-auth-otp`)
   -------------------------------------------------------------------------- */

/** Step 1: Sends a 6-digit security verification code to the user's email */
export async function sendVerificationCode(
  email: string
): Promise<{ success: boolean; error?: string; accountExists?: boolean }> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmail(normalized)) {
    return { success: false, error: 'Ingresá una dirección de email válida' };
  }

  const { ok, status, data } = await callAuthOtpFunction({
    action: 'send_code',
    email: normalized,
  });

  if (!ok) {
    return {
      success: false,
      accountExists: status === 409 || data.code === 'ACCOUNT_EXISTS',
      error: String(data.error || 'No se pudo enviar el código de verificación'),
    };
  }
  return { success: true };
}

/** Step 2: Verifies the 6-digit email code and obtains a single-use signupToken */
export async function verifyCode(
  email: string,
  code: string
): Promise<{ success: boolean; signupToken?: string; error?: string }> {
  const cleaned = code.replace(/\D+/g, '');
  if (cleaned.length !== 6) {
    return { success: false, error: 'Ingresá los 6 dígitos numéricos del código' };
  }

  const { ok, data } = await callAuthOtpFunction({
    action: 'verify_code',
    email: email.trim().toLowerCase(),
    code: cleaned,
  });

  if (!ok || !data.signupToken) {
    return {
      success: false,
      error: String(data.error || 'Código inválido o vencido'),
    };
  }

  return { success: true, signupToken: String(data.signupToken) };
}

/** Step 3: Completes verified registration (provisions email + password account) */
export async function createAccount(data: {
  email: string;
  signupToken: string;
  firstName: string;
  lastName: string;
  password: string;
  avatarUrl?: string;
}): Promise<{ success: boolean; email?: string; error?: string }> {
  const pwCheck = validatePassword(data.password);
  if (!pwCheck.isValid) {
    return {
      success: false,
      error: 'La contraseña debe tener al menos 8 caracteres, mayúsculas, minúsculas y números',
    };
  }

  const normalizedEmail = data.email.trim().toLowerCase();
  const { ok, data: resData } = await callAuthOtpFunction({
    action: 'complete_signup',
    email: normalizedEmail,
    signupToken: data.signupToken,
    firstName: data.firstName.trim(),
    lastName: data.lastName.trim(),
    password: data.password,
    avatarUrl: data.avatarUrl || null,
  });

  if (!ok) {
    return {
      success: false,
      error: String(resData.error || 'No se pudo completar la creación de la cuenta'),
    };
  }

  saveRememberedEmail(normalizedEmail, true);

  return { success: true, email: normalizedEmail };
}

/* --------------------------------------------------------------------------
   Profile Management & Validation Helpers
   -------------------------------------------------------------------------- */

/** Centralized profile updater in conquo_obj.users */
export async function updateConquoUserProfile(
  userId: string,
  updates: {
    first_name?: string;
    last_name?: string;
    avatar_url?: string | null;
    gender?: string | null;
    birth_date?: string | null;
    city?: string | null;
    country?: string | null;
    subscription_plan?: SubscriptionPlanId;
    account_status?: 'active' | 'paused';
    pause_duration?: string | null;
    pause_reason?: string | null;
    pause_start?: string | null;
    paused_until?: string | null;
    preferences?: UserPreferences;
  }
): Promise<ConquoUser | null> {
  const { data, error } = await conquoDb()
    .from('users')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', userId)
    .select(USER_COLUMNS)
    .single();

  if (error || !data) {
    console.error('[Conquo Auth] Error actualizando perfil:', error);
    return null;
  }
  return data as ConquoUser;
}

/**
 * Verifies current password (when provided) and updates to newPassword in Supabase Auth.
 * Reuses validatePassword + updateUserPassword (Figma 2198:175925 "Cambiá tu contraseña.").
 */
export async function changeConquoUserPassword(params: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ success: boolean; error?: string }> {
  const pwCheck = validatePassword(params.newPassword);
  if (!pwCheck.isValid) {
    return {
      success: false,
      error:
        'La nueva contraseña debe tener mínimo 8 caracteres e incluir mayúsculas, minúsculas y números.',
    };
  }

  if (params.currentPassword.trim().length > 0 && params.email.trim()) {
    const { error: signErr } = await supabase.auth.signInWithPassword({
      email: params.email.trim().toLowerCase(),
      password: params.currentPassword,
    });
    if (signErr) {
      return {
        success: false,
        error: 'La contraseña actual ingresada es incorrecta.',
      };
    }
  }

  return updateUserPassword(params.newPassword);
}

/** Updates avatar_url in conquo_obj.users (reuses updateConquoUserProfile) */
export async function updateConquoAvatar(userId: string, avatarUrl: string): Promise<void> {
  await updateConquoUserProfile(userId, { avatar_url: avatarUrl });
}

/** Signs out from Supabase Auth */
export async function signOutConquo(): Promise<void> {
  await supabase.auth.signOut();
}

/** Validates strong password requirements for account creation & password updates */
export function validatePassword(password: string): {
  isValid: boolean;
  hasMinLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
} {
  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  return {
    isValid: hasMinLength && hasUppercase && hasLowercase && hasNumber,
    hasMinLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
  };
}

/** Validates email format */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
