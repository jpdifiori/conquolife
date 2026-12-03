import { useState, useCallback, useEffect, useRef, lazy, Suspense } from 'react';
import { SplashScreen } from './screens/SplashScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { LandingScreen } from './screens/landing/LandingScreen';
import { LoginScreen } from './screens/login/LoginScreen';
import { DesktopAuthShowcase } from './components/DesktopAuthShowcase';
import { identifyClientDevice, isRunningStandalone } from './lib/pwa-install';
import { isMobileOrTouchDevice, useDesktopLayout } from './lib/viewport';
import { supabase } from './lib/supabase';
import { runDirectionalViewTransition, type NavDirection } from './lib/motion';
import {
  consumeGoogleOAuthCallbackIfPresent,
  findExistingConquoUser,
  getRememberedEmail,
  isHandlingGoogleOAuthCallback,
  saveRememberedEmail,
  signOutConquo,
  syncConquoUser,
  updateConquoUserProfile,
} from './services/auth';
import type { ConquoUser } from './types/conquo';
import './App.css';
import './styles/desktop.css';

const OnboardingWizard = lazy(() =>
  import('./screens/OnboardingWizard').then(m => ({ default: m.OnboardingWizard }))
);
const TermsScreen = lazy(() =>
  import('./screens/registration/TermsScreen').then(m => ({ default: m.TermsScreen }))
);
const AuthMethodScreen = lazy(() =>
  import('./screens/registration/AuthMethodScreen').then(m => ({ default: m.AuthMethodScreen }))
);
const EmailScreen = lazy(() =>
  import('./screens/registration/EmailScreen').then(m => ({ default: m.EmailScreen }))
);
const VerifyCodeScreen = lazy(() =>
  import('./screens/registration/VerifyCodeScreen').then(m => ({ default: m.VerifyCodeScreen }))
);
const AccountDetailsScreen = lazy(() =>
  import('./screens/registration/AccountDetailsScreen').then(m => ({
    default: m.AccountDetailsScreen,
  }))
);
const ProfilePhotoScreen = lazy(() =>
  import('./screens/registration/ProfilePhotoScreen').then(m => ({ default: m.ProfilePhotoScreen }))
);
const ResetPasswordScreen = lazy(() =>
  import('./screens/registration/ResetPasswordScreen').then(m => ({
    default: m.ResetPasswordScreen,
  }))
);
const HomeScreen = lazy(() =>
  import('./screens/home/HomeScreen').then(m => ({ default: m.HomeScreen }))
);

export type Screen =
  | 'landing'
  | 'splash'
  | 'welcome'
  | 'wizard'
  | 'terms'
  | 'login'
  | 'login-methods'
  | 'reset-password'
  | 'auth-method'
  | 'email'
  | 'verify-code'
  | 'account-details'
  | 'profile-photo'
  | 'home';

const SCREEN_ORDER: Record<Screen, number> = {
  landing: -1,
  splash: 0,
  welcome: 1,
  wizard: 2,
  terms: 3,
  'login-methods': 4,
  login: 5,
  'reset-password': 6,
  'auth-method': 4,
  email: 5,
  'verify-code': 6,
  'account-details': 7,
  'profile-photo': 8,
  home: 9,
};

const SHEET_SCREENS = new Set<Screen>([
  'terms',
  'login-methods',
  'login',
  'reset-password',
  'auth-method',
  'email',
  'verify-code',
  'account-details',
  'profile-photo',
]);

const DISSOLVE_SCREENS = new Set<Screen>(['splash', 'welcome', 'wizard']);

function resolveScreenDirection(from: Screen, to: Screen): NavDirection {
  if (DISSOLVE_SCREENS.has(from) && DISSOLVE_SCREENS.has(to)) {
    return 'dissolve';
  }
  const forward = SCREEN_ORDER[to] >= SCREEN_ORDER[from];
  if (SHEET_SCREENS.has(from) && SHEET_SCREENS.has(to)) {
    return forward ? 'sheet-forward' : 'sheet-backward';
  }
  return forward ? 'forward' : 'backward';
}

interface RegistrationData {
  isGoogleSignup: boolean;
  email: string;
  signupToken: string;
  firstName: string;
  lastName: string;
  password: string;
  avatarUrl: string | null;
}

function getExplicitScreenParam(): Screen | null {
  if (typeof window === 'undefined') return null;
  if (window.location.hash.includes('type=recovery')) {
    return 'reset-password';
  }
  return new URLSearchParams(window.location.search).get('screen') as Screen | null;
}

const MOBILE_SPLASH_MIN_SHOWCASE_MS = 2350;

function hasStoredConquoSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.localStorage.getItem('conquo_obj_auth'));
  } catch {
    return false;
  }
}

function getDefaultEntryScreen(): Screen {
  if (isRunningStandalone()) return 'splash';
  if (isMobileOrTouchDevice() && hasStoredConquoSessionHint()) return 'splash';
  return 'landing';
}

export function App() {
  const [screen, setScreen] = useState<Screen>(
    () => getExplicitScreenParam() || getDefaultEntryScreen()
  );
  const [authReady, setAuthReady] = useState(false);
  const [conquoUser, setConquoUser] = useState<ConquoUser | null>(null);
  const [loginPrefillEmail, setLoginPrefillEmail] = useState<string>('');
  const [justRegisteredMsg, setJustRegisteredMsg] = useState<string>('');
  const [oauthErrorMsg, setOauthErrorMsg] = useState<string>('');
  const inGoogleSignupRef = useRef<boolean>(false);

  const [regData, setRegData] = useState<RegistrationData>({
    isGoogleSignup: false,
    email: '',
    signupToken: '',
    firstName: '',
    lastName: '',
    password: '',
    avatarUrl: null,
  });

  const navigateTo = useCallback(
    (next: Screen) => {
      if (next === screen) return;
      const direction = resolveScreenDirection(screen, next);
      runDirectionalViewTransition(() => {
        setScreen(next);
      }, direction);
    },
    [screen]
  );

  // Restore real Supabase Auth session & handle Google (Gmail) OAuth account creation / login
  useEffect(() => {
    let mounted = true;
    const explicitParam = getExplicitScreenParam();
    const bootStartedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const startedOnSplash = (explicitParam || getDefaultEntryScreen()) === 'splash';
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    (async () => {
      const oauthRes = await consumeGoogleOAuthCallbackIfPresent();
      if (!mounted) return;

      if (oauthRes.handled) {
        if (oauthRes.error) {
          setOauthErrorMsg(oauthRes.error);
          setScreen(oauthRes.flow === 'login' ? 'login' : 'auth-method');
          setAuthReady(true);
          return;
        }

        if (oauthRes.existingProfile) {
          inGoogleSignupRef.current = false;
          setConquoUser(oauthRes.existingProfile);
          setScreen('home');
          setAuthReady(true);
          return;
        }

        if (oauthRes.authUser && oauthRes.googleSeed) {
          inGoogleSignupRef.current = true;
          setRegData({
            isGoogleSignup: true,
            email: oauthRes.googleSeed.email,
            signupToken: '',
            firstName: oauthRes.googleSeed.firstName,
            lastName: oauthRes.googleSeed.lastName,
            password: '',
            avatarUrl: oauthRes.googleSeed.avatarUrl,
          });
          setScreen('account-details');
          setAuthReady(true);
          return;
        }
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!mounted) return;

      if (session?.user) {
        // Check if this is an incomplete Google signup session before auto-provisioning
        const existing = await findExistingConquoUser(session.user.id);
        const isGoogleIdentity =
          session.user.app_metadata?.provider === 'google' ||
          Boolean(session.user.user_metadata?.google_verified);

        if (!existing && isGoogleIdentity && !explicitParam) {
          inGoogleSignupRef.current = true;
          const meta = (session.user.user_metadata || {}) as Record<string, unknown>;
          const fullName = String(meta.full_name || meta.name || '').trim();
          const parts = fullName ? fullName.split(/\s+/) : [];
          setRegData({
            isGoogleSignup: true,
            email: (session.user.email || '').toLowerCase(),
            signupToken: '',
            firstName: String(meta.given_name || meta.first_name || parts[0] || ''),
            lastName: String(
              meta.family_name || meta.last_name || parts.slice(1).join(' ') || ''
            ),
            password: '',
            avatarUrl: String(meta.avatar_url || meta.picture || '') || null,
          });
          setScreen('account-details');
          setAuthReady(true);
          return;
        }

        const [synced] = await Promise.all([
          syncConquoUser(session.user),
          !explicitParam ? import('./screens/home/HomeScreen').catch(() => null) : Promise.resolve(null),
        ]);
        if (mounted && synced) {
          if (startedOnSplash && !explicitParam && !prefersReducedMotion) {
            const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
            const remainingMs = MOBILE_SPLASH_MIN_SHOWCASE_MS - (now - bootStartedAt);
            if (remainingMs > 0) {
              await new Promise<void>(resolve => window.setTimeout(resolve, remainingMs));
            }
          }
          if (!mounted) return;
          setConquoUser(synced);
          if (!explicitParam) {
            setScreen('home');
          }
        }
      }

      if (mounted) setAuthReady(true);
    })();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setScreen('reset-password');
      }
      if (session?.user) {
        if (inGoogleSignupRef.current || isHandlingGoogleOAuthCallback()) return;
        const synced = await syncConquoUser(session.user);
        if (mounted && synced) {
          setConquoUser(synced);
        }
      } else if (mounted) {
        inGoogleSignupRef.current = false;
        setConquoUser(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleLogout = useCallback(async () => {
    inGoogleSignupRef.current = false;
    await signOutConquo();
    setConquoUser(null);
    const remembered = getRememberedEmail();
    navigateTo(remembered ? 'login' : 'login-methods');
  }, [navigateTo]);

  useEffect(() => {
    if (authReady && screen === 'home' && !conquoUser && !getExplicitScreenParam()) {
      setScreen(getRememberedEmail() ? 'login' : 'login-methods');
    }
  }, [authReady, screen, conquoUser]);

  // Identify & record the client device opening the app on authenticated sessions
  useEffect(() => {
    if (!conquoUser?.id) return;
    const dev = identifyClientDevice();
    const prevDev = conquoUser.preferences?.last_device;
    if (
      prevDev &&
      prevDev.kind === dev.kind &&
      prevDev.os === dev.os &&
      prevDev.is_standalone === dev.isStandalone
    ) {
      return;
    }
    const nextPrefs = {
      ...(conquoUser.preferences || {}),
      last_device: {
        kind: dev.kind,
        os: dev.os,
        label: dev.label,
        is_standalone: dev.isStandalone,
        detected_at: new Date().toISOString(),
      },
    };
    void updateConquoUserProfile(conquoUser.id, { preferences: nextPrefs }).then(updated => {
      if (updated) {
        setConquoUser(updated);
      }
    });
  }, [conquoUser?.id, conquoUser?.preferences]);

  const isOAuthBootUrl =
    typeof window !== 'undefined' &&
    (window.location.hash.includes('access_token=') ||
      window.location.search.includes('code=') ||
      window.location.search.includes('oauth_bridge='));

  if (screen === 'landing' && (!isOAuthBootUrl || authReady)) {
    return (
      <LandingScreen
        onRegister={() => navigateTo('terms')}
        onLogin={() => navigateTo('login')}
      />
    );
  }

  return (
    <AppStageShell
      authReady={authReady}
      screen={screen}
      conquoUser={conquoUser}
      regData={regData}
      loginPrefillEmail={loginPrefillEmail}
      justRegisteredMsg={justRegisteredMsg}
      oauthErrorMsg={oauthErrorMsg}
      inGoogleSignupRef={inGoogleSignupRef}
      setConquoUser={setConquoUser}
      setRegData={setRegData}
      setLoginPrefillEmail={setLoginPrefillEmail}
      setJustRegisteredMsg={setJustRegisteredMsg}
      setOauthErrorMsg={setOauthErrorMsg}
      navigateTo={navigateTo}
      handleLogout={handleLogout}
    />
  );
}

interface AppStageShellProps {
  authReady: boolean;
  screen: Screen;
  conquoUser: ConquoUser | null;
  regData: RegistrationData;
  loginPrefillEmail: string;
  justRegisteredMsg: string;
  oauthErrorMsg: string;
  inGoogleSignupRef: React.MutableRefObject<boolean>;
  setConquoUser: React.Dispatch<React.SetStateAction<ConquoUser | null>>;
  setRegData: React.Dispatch<React.SetStateAction<RegistrationData>>;
  setLoginPrefillEmail: React.Dispatch<React.SetStateAction<string>>;
  setJustRegisteredMsg: React.Dispatch<React.SetStateAction<string>>;
  setOauthErrorMsg: React.Dispatch<React.SetStateAction<string>>;
  navigateTo: (to: Screen) => void;
  handleLogout: () => Promise<void>;
}

function AppStageShell({
  authReady,
  screen,
  conquoUser,
  regData,
  loginPrefillEmail,
  justRegisteredMsg,
  oauthErrorMsg,
  inGoogleSignupRef,
  setConquoUser,
  setRegData,
  setLoginPrefillEmail,
  setJustRegisteredMsg,
  setOauthErrorMsg,
  navigateTo,
  handleLogout,
}: AppStageShellProps) {
  const { device, isWideDesktop, isDesktop } = useDesktopLayout();
  const layoutMode = isDesktop ? 'desktop' : 'mobile';

  if (!authReady) {
    return (
      <div
        className="app-container"
        data-layout={layoutMode}
        data-device={device.kind}
        data-os={device.os}
      >
        <div className="app-screen-stage">
          <Suspense fallback={<SplashScreen onNext={() => {}} />}>
            <SplashScreen onNext={() => {}} />
          </Suspense>
        </div>
      </div>
    );
  }

  const rootBackTarget: Screen = isRunningStandalone() ? 'splash' : 'landing';

  const authAndOnboardingScreens = (
    <>
      {/* ---- Onboarding Flow ---- */}
      {screen === 'splash' && (
        <SplashScreen
          onNext={() => navigateTo('welcome')}
          onLogin={() => navigateTo('login')}
        />
      )}

      {screen === 'welcome' && <WelcomeScreen onNext={() => navigateTo('wizard')} />}

      {screen === 'wizard' && <OnboardingWizard onComplete={() => navigateTo('terms')} />}

      {/* ---- Registration & Login Flows ---- */}
      {screen === 'terms' && (
        <TermsScreen
          onAccept={() => navigateTo('auth-method')}
          onLogin={() => navigateTo('login')}
          onBack={() => navigateTo(rootBackTarget)}
        />
      )}

      {(screen === 'login' || screen === 'login-methods') && (
        <LoginScreen
          initialStep={screen === 'login-methods' ? 'methods' : 'email-form'}
          initialEmail={loginPrefillEmail || undefined}
          justRegisteredMessage={justRegisteredMsg || undefined}
          onClearJustRegistered={() => {
            setJustRegisteredMsg('');
            setLoginPrefillEmail('');
          }}
          onLoginSuccess={user => {
            if (user) setConquoUser(user);
            setJustRegisteredMsg('');
            setLoginPrefillEmail('');
            navigateTo('home');
          }}
          onRegister={() => navigateTo('terms')}
          onBack={() => navigateTo(rootBackTarget)}
        />
      )}

      {screen === 'reset-password' && (
        <ResetPasswordScreen
          onComplete={() => navigateTo(conquoUser ? 'home' : 'login')}
          onBack={() => navigateTo('login')}
        />
      )}

      {screen === 'auth-method' && (
        <AuthMethodScreen
          oauthError={oauthErrorMsg || undefined}
          onSelectEmail={() => {
            setOauthErrorMsg('');
            setRegData(prev => ({ ...prev, isGoogleSignup: false }));
            navigateTo('email');
          }}
          onLogin={() => {
            setOauthErrorMsg('');
            navigateTo('login');
          }}
          onBack={() => navigateTo('terms')}
        />
      )}

      {screen === 'email' && (
        <EmailScreen
          initialEmail={regData.email}
          onCodeSent={email => {
            setRegData(prev => ({
              ...prev,
              isGoogleSignup: false,
              email,
              signupToken: '',
            }));
            navigateTo('verify-code');
          }}
          onGoToLogin={prefillEmail => {
            if (prefillEmail) {
              saveRememberedEmail(prefillEmail, true);
              setLoginPrefillEmail(prefillEmail);
            }
            navigateTo('login');
          }}
          onBack={() => navigateTo('auth-method')}
        />
      )}

      {screen === 'verify-code' && (
        <VerifyCodeScreen
          email={regData.email}
          onVerified={signupToken => {
            setRegData(prev => ({ ...prev, signupToken }));
            navigateTo('account-details');
          }}
          onBack={() => navigateTo('email')}
        />
      )}

      {screen === 'account-details' && (
        <AccountDetailsScreen
          isGoogleSignup={regData.isGoogleSignup}
          googleEmail={regData.isGoogleSignup ? regData.email : undefined}
          googleAvatarUrl={regData.isGoogleSignup ? regData.avatarUrl : undefined}
          initialFirstName={regData.firstName}
          initialLastName={regData.lastName}
          onNext={data => {
            setRegData(prev => ({ ...prev, ...data }));
            navigateTo('profile-photo');
          }}
          onBack={async () => {
            if (regData.isGoogleSignup) {
              inGoogleSignupRef.current = false;
              await signOutConquo();
              setRegData({
                isGoogleSignup: false,
                email: '',
                signupToken: '',
                firstName: '',
                lastName: '',
                password: '',
                avatarUrl: null,
              });
              navigateTo('auth-method');
            } else {
              navigateTo('verify-code');
            }
          }}
        />
      )}

      {screen === 'profile-photo' && (
        <ProfilePhotoScreen
          isGoogleSignup={regData.isGoogleSignup}
          initialPhotoUrl={regData.isGoogleSignup ? regData.avatarUrl : null}
          email={regData.email}
          signupToken={regData.signupToken}
          firstName={regData.firstName}
          lastName={regData.lastName}
          password={regData.password}
          onAccountCreated={(verifiedEmail, createdGoogleUser) => {
            const wasGoogle = regData.isGoogleSignup;
            inGoogleSignupRef.current = false;
            setRegData({
              isGoogleSignup: false,
              email: '',
              signupToken: '',
              firstName: '',
              lastName: '',
              password: '',
              avatarUrl: null,
            });

            if (wasGoogle && createdGoogleUser) {
              setConquoUser(createdGoogleUser);
              navigateTo('home');
              return;
            }

            setLoginPrefillEmail(verifiedEmail);
            setJustRegisteredMsg(
              '¡Cuenta verificada y creada! Ingresá tu contraseña para iniciar sesión.'
            );
            navigateTo('login');
          }}
          onBack={() => navigateTo('account-details')}
        />
      )}
    </>
  );

  return (
    <div
      className="app-container"
      data-layout={layoutMode}
      data-device={device.kind}
      data-os={device.os}
    >
      <div className="app-screen-stage">
        <Suspense fallback={<SplashScreen onNext={() => {}} />}>
          {screen !== 'home' &&
            (isDesktop ? (
              <DesktopAuthShowcase onGoLanding={() => navigateTo('landing')}>
                {authAndOnboardingScreens}
              </DesktopAuthShowcase>
            ) : (
              authAndOnboardingScreens
            ))}

          {/* ---- Home (connected to schema conquo_obj) ---- */}
          {screen === 'home' && (
            <HomeScreen
              user={conquoUser}
              userId={conquoUser?.id}
              authId={conquoUser?.auth_id}
              firstName={conquoUser?.first_name || regData.firstName || 'Usuario'}
              lastName={conquoUser?.last_name ?? regData.lastName}
              email={conquoUser?.email || regData.email || ''}
              avatarUrl={conquoUser?.avatar_url || regData.avatarUrl}
              preferences={conquoUser?.preferences}
              isDesktop={isDesktop}
              isWideDesktop={isWideDesktop}
              onUpdateAvatar={newUrl => {
                setConquoUser(prev => (prev ? { ...prev, avatar_url: newUrl } : prev));
                setRegData(prev => ({ ...prev, avatarUrl: newUrl }));
              }}
              onUserUpdated={updated => setConquoUser(updated)}
              onLogout={handleLogout}
            />
          )}
        </Suspense>
      </div>
    </div>
  );
}
