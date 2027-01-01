import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import * as SplashScreen from 'expo-splash-screen';
import * as Linking from 'expo-linking';
import { useColorScheme } from 'react-native';

import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppTabs, { type NavRoute } from '@/components/app-tabs';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import LoginScreen from './login';
import RegisterProfileScreen from './register-profile';
import WelcomeScreen from './welcome';
import RegisterBureauScreen from './register-bureau';
import BureauDashboard from './bureau-dashboard';
import MasterDashboard from './master-dashboard';
import PublicProposalScreen from './p/[id]';
import PublicBureauScreen from './bureau/[slug]';

SplashScreen.preventAutoHideAsync();

function parseDeepLink(url: string | null):
  | { type: 'profile'; id: string }
  | { type: 'bureau'; slug: string }
  | null {
  if (!url) return null;
  try {
    const parsed = Linking.parse(url);
    const path = (parsed.path || '').replace(/^\/+/, '');
    if (!path) return null;
    const segments = path.split('/').filter(Boolean);
    if (segments[0] === 'p' && segments[1]) {
      return { type: 'profile', id: segments[1] };
    }
    if (segments[0] === 'b' && segments[1]) {
      return { type: 'bureau', slug: segments[1] };
    }
    return null;
  } catch {
    return null;
  }
}

function AppContent() {
  const { session, loading, role } = useAuth();
  const [view, setView] = useState<'welcome' | 'login' | 'register_profile' | 'register_bureau'>('welcome');
  const [loginPortalType, setLoginPortalType] = useState<'user' | 'bureau_admin' | 'master_admin'>('user');
  const [preselectedCommunityId, setPreselectedCommunityId] = useState('');
  const [preselectedBureauId, setPreselectedBureauId] = useState('');
  const [pendingDeepLink, setPendingDeepLink] = useState<NavRoute | null>(null);
  const [publicProposalId, setPublicProposalId] = useState<string | null>(null);
  const [publicBureauSlug, setPublicBureauSlug] = useState<string | null>(null);
  const colorScheme = useColorScheme();

  useEffect(() => {
    if (!loading) {
      SplashScreen.hideAsync().catch((err) => {
        console.warn('Failed to hide splash screen:', err);
      });
    }
  }, [loading]);

  // Handle Universal Links & Android App Links (manapelli.in/p/:id, manapelli.in/b/:slug)
  // Rendered directly inside AppContent because this layout does not mount <Slot /> / <Stack />.
  useEffect(() => {
    const handleUrl = (url: string | null) => {
      const target = parseDeepLink(url);
      if (!target) return;
      if (target.type === 'profile') {
        if (session && (!role || role.role === 'user')) {
          setPublicProposalId(null);
          setPublicBureauSlug(null);
          setPendingDeepLink({ screen: 'profile_detail', profileId: target.id });
        } else {
          setPublicBureauSlug(null);
          setPublicProposalId(target.id);
        }
      } else if (target.type === 'bureau') {
        setPublicProposalId(null);
        setPublicBureauSlug(target.slug);
      }
    };

    Linking.getInitialURL()
      .then((url) => handleUrl(url))
      .catch(() => {});

    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => {
      sub.remove();
    };
  }, [session, role?.role]);

  if (loading) {
    return null;
  }

  // Deep-linked public screens work cleanly regardless of login state
  if (publicProposalId) {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <PublicProposalScreen
          proposalId={publicProposalId}
          onBack={() => setPublicProposalId(null)}
          onSignIn={() => {
            setPublicProposalId(null);
            setLoginPortalType('user');
            setView('login');
          }}
          onViewFullProfile={(pid) => {
            setPublicProposalId(null);
            if (session && (!role || role.role === 'user')) {
              setPendingDeepLink({ screen: 'profile_detail', profileId: pid });
            } else {
              setLoginPortalType('user');
              setView('login');
            }
          }}
        />
      </ThemeProvider>
    );
  }

  if (publicBureauSlug) {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <PublicBureauScreen
          bureauSlug={publicBureauSlug}
          onBack={() => setPublicBureauSlug(null)}
          onRegister={(bureau) => {
            setPublicBureauSlug(null);
            setPreselectedCommunityId('');
            setPreselectedBureauId(bureau.id || '');
            setView('register_profile');
          }}
        />
      </ThemeProvider>
    );
  }

  // Define screen layout content based on authentication state and user role
  const renderContent = () => {
    if (!session) {
      switch (view) {
        case 'login':
          return (
            <LoginScreen
              portalType={loginPortalType}
              onShowWelcome={() => setView('welcome')}
              onChangePortal={(nextPortal) => setLoginPortalType(nextPortal)}
              onShowRegister={() => {
                setPreselectedCommunityId('');
                setPreselectedBureauId('');
                setView('register_profile');
              }}
            />
          );
        case 'register_profile':
          return (
            <RegisterProfileScreen
              onShowLogin={() => setView('login')}
              onShowWelcome={() => setView('welcome')}
              initialCommunityId={preselectedCommunityId}
              initialBureauId={preselectedBureauId}
            />
          );
        case 'register_bureau':
          return <RegisterBureauScreen onShowWelcome={() => setView('welcome')} />;
        default:
          return (
            <WelcomeScreen
              onShowMemberLogin={() => {
                setLoginPortalType('user');
                setView('login');
              }}
              onShowBureauLogin={() => {
                setLoginPortalType('bureau_admin');
                setView('login');
              }}
              onShowMasterLogin={() => {
                setLoginPortalType('master_admin');
                setView('login');
              }}
              onShowRegisterProfile={() => {
                setPreselectedCommunityId('');
                setPreselectedBureauId('');
                setView('register_profile');
              }}
              onShowRegisterBureau={() => setView('register_bureau')}
              onShowRegisterProfileWithDetails={(commId, burId) => {
                setPreselectedCommunityId(commId);
                setPreselectedBureauId(burId);
                setView('register_profile');
              }}
            />
          );
      }
    }

    // Authenticated role routing
    if (role) {
      switch (role.role) {
        case 'master_admin':
          return <MasterDashboard />;
        case 'bureau_admin':
          return <BureauDashboard />;
        default:
          return (
            <AppTabs
              pendingDeepLink={pendingDeepLink}
              onDeepLinkHandled={() => setPendingDeepLink(null)}
            />
          );
      }
    }

    return (
      <AppTabs
        pendingDeepLink={pendingDeepLink}
        onDeepLinkHandled={() => setPendingDeepLink(null)}
      />
    );
  };

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      {renderContent()}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
