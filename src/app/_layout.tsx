import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import * as SplashScreen from 'expo-splash-screen';
import * as Linking from 'expo-linking';
import { BackHandler, Text, TouchableOpacity, View, useColorScheme } from 'react-native';

import { useCallback, useEffect, useRef, useState } from 'react';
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
import VendorsScreen from './vendors';
import VendorDetailScreen from './vendors/[slug]';
import VendorLoginScreen from './vendor-login';
import RegisterVendorScreen from './register-vendor';
import VendorPortalScreen from './vendor-portal';
import BiodataMakerScreen from './biodata-maker';
import SupportScreen from './support';
import { getSavedVendorToken } from '../lib/vendor-service';

SplashScreen.preventAutoHideAsync();

function parseDeepLink(url: string | null):
  | { type: 'profile'; id: string }
  | { type: 'bureau'; slug: string }
  | { type: 'vendors' }
  | { type: 'vendor_detail'; slug: string }
  | { type: 'vendor_login' }
  | { type: 'register_vendor' }
  | { type: 'vendor_portal' }
  | { type: 'biodata_maker' }
  | { type: 'support' }
  | null {
  if (!url) return null;
  try {
    const parsed = Linking.parse(url);
    const host = (parsed.hostname || '').toLowerCase();
    const path = (parsed.path || '').replace(/^\/+/, '');
    // Handle both https://manapelli.in/vendors/foo and custom scheme manapelli://vendors/foo
    const rawCombined =
      host && host !== 'manapelli.in' && host !== 'www.manapelli.in'
        ? `${host}/${path}`
        : path;
    const segments = rawCombined.split('/').filter(Boolean);
    if (segments.length === 0) return null;
    if (segments[0] === 'p' && segments[1]) {
      return { type: 'profile', id: segments[1] };
    }
    if (segments[0] === 'b' && segments[1]) {
      return { type: 'bureau', slug: segments[1] };
    }
    if (segments[0] === 'vendors' && segments[1]) {
      return { type: 'vendor_detail', slug: segments[1] };
    }
    if (segments[0] === 'vendors') {
      return { type: 'vendors' };
    }
    if (segments[0] === 'vendor-login') {
      return { type: 'vendor_login' };
    }
    if (segments[0] === 'register-vendor') {
      return { type: 'register_vendor' };
    }
    if (segments[0] === 'vendor') {
      return { type: 'vendor_portal' };
    }
    if (segments[0] === 'biodata-maker') {
      return { type: 'biodata_maker' };
    }
    if (segments[0] === 'support') {
      return { type: 'support' };
    }
    return null;
  } catch {
    return null;
  }
}

function AppContent() {
  const { session, loading, role, roleLoadError, retryAuthData, signOut } = useAuth();
  const [view, setView] = useState<'welcome' | 'login' | 'register_profile' | 'register_bureau'>('welcome');
  const [loginPortalType, setLoginPortalType] = useState<'user' | 'bureau_admin' | 'master_admin'>('user');
  const [preselectedCommunityId, setPreselectedCommunityId] = useState('');
  const [preselectedBureauId, setPreselectedBureauId] = useState('');
  const [pendingDeepLink, setPendingDeepLink] = useState<NavRoute | null>(null);
  const [publicProposalId, setPublicProposalId] = useState<string | null>(null);
  const [publicBureauSlug, setPublicBureauSlug] = useState<string | null>(null);
  const [publicVendorsOpen, setPublicVendorsOpen] = useState(false);
  const [publicVendorSlug, setPublicVendorSlug] = useState<string | null>(null);
  const [vendorOverlay, setVendorOverlay] = useState<'none' | 'login' | 'register' | 'portal'>('none');
  const [vendorSessionToken, setVendorSessionToken] = useState<string | null>(null);
  const [utilityOverlay, setUtilityOverlay] = useState<'none' | 'biodata' | 'support'>('none');
  const initialUrlHandledRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(null);
  const colorScheme = useColorScheme();

  const clearAllOverlays = useCallback(() => {
    setUtilityOverlay('none');
    setVendorOverlay('none');
    setPublicProposalId(null);
    setPublicBureauSlug(null);
    setPublicVendorsOpen(false);
    setPublicVendorSlug(null);
  }, []);

  const openVendorLoginOrPortal = useCallback(() => {
    getSavedVendorToken()
      .then((tok) => {
        clearAllOverlays();
        if (tok) {
          setVendorSessionToken(tok);
          setVendorOverlay('portal');
        } else {
          setVendorOverlay('login');
        }
      })
      .catch(() => {
        clearAllOverlays();
        setVendorOverlay('login');
      });
  }, [clearAllOverlays]);

  // Reset stale navigation/overlays cleanly on sign-out (and keep pendingDeepLink across sign-in)
  useEffect(() => {
    const uid = session?.user?.id ?? null;
    const prevUid = prevUserIdRef.current;
    prevUserIdRef.current = uid;
    if (prevUid && !uid) {
      clearAllOverlays();
      setVendorSessionToken(null);
      setPendingDeepLink(null);
      setView('welcome');
      setPreselectedCommunityId('');
      setPreselectedBureauId('');
    }
  }, [session?.user?.id, clearAllOverlays]);

  // Android hardware back button handling for overlays and unauthenticated view stack
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (utilityOverlay !== 'none') {
        setUtilityOverlay('none');
        return true;
      }
      if (publicProposalId) {
        setPublicProposalId(null);
        return true;
      }
      if (publicBureauSlug) {
        setPublicBureauSlug(null);
        return true;
      }
      if (publicVendorSlug) {
        setPublicVendorSlug(null);
        setPublicVendorsOpen(true);
        return true;
      }
      if (publicVendorsOpen) {
        setPublicVendorsOpen(false);
        return true;
      }
      if (vendorOverlay === 'login' || vendorOverlay === 'register') {
        setVendorOverlay('none');
        return true;
      }
      if (!session && view !== 'welcome') {
        setView('welcome');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    utilityOverlay,
    publicProposalId,
    publicBureauSlug,
    publicVendorSlug,
    publicVendorsOpen,
    vendorOverlay,
    session,
    view,
  ]);

  useEffect(() => {
    if (!loading) {
      SplashScreen.hideAsync().catch((err) => {
        console.warn('Failed to hide splash screen:', err);
      });
    }
  }, [loading]);

  // Handle Universal Links & Android App Links (manapelli.in/p/:id, manapelli.in/b/:slug)
  // Rendered directly inside AppContent because this layout does not mount <Slot /> / <Stack />.
  const handleUrlRef = useRef<(url: string | null) => void>(() => {});
  handleUrlRef.current = (url: string | null) => {
    const target = parseDeepLink(url);
    if (!target) return;
    if (target.type === 'profile') {
      clearAllOverlays();
      if (session && (!role || role.role === 'user')) {
        setPendingDeepLink({ screen: 'profile_detail', profileId: target.id });
      } else {
        setPublicProposalId(target.id);
      }
    } else if (target.type === 'bureau') {
      clearAllOverlays();
      setPublicBureauSlug(target.slug);
    } else if (target.type === 'vendor_detail') {
      clearAllOverlays();
      if (session && (!role || role.role === 'user')) {
        setPendingDeepLink({ screen: 'vendor_detail', slug: target.slug });
      } else {
        setPublicVendorSlug(target.slug);
      }
    } else if (target.type === 'vendors') {
      clearAllOverlays();
      if (session && (!role || role.role === 'user')) {
        setPendingDeepLink({ screen: 'vendors' });
      } else {
        setPublicVendorsOpen(true);
      }
    } else if (target.type === 'vendor_login' || target.type === 'vendor_portal') {
      openVendorLoginOrPortal();
    } else if (target.type === 'register_vendor') {
      clearAllOverlays();
      setVendorOverlay('register');
    } else if (target.type === 'biodata_maker') {
      clearAllOverlays();
      if (session && (!role || role.role === 'user')) {
        setPendingDeepLink({ screen: 'biodata_maker' });
      } else {
        setUtilityOverlay('biodata');
      }
    } else if (target.type === 'support') {
      clearAllOverlays();
      if (session && (!role || role.role === 'user')) {
        setPendingDeepLink({ screen: 'support' });
      } else {
        setUtilityOverlay('support');
      }
    }
  };

  // Run initial URL routing ONCE after initial auth bootstrap finishes (never re-hijack on logout/login)
  useEffect(() => {
    if (loading || initialUrlHandledRef.current) return;
    initialUrlHandledRef.current = true;
    Linking.getInitialURL()
      .then((url) => handleUrlRef.current(url))
      .catch(() => {});
  }, [loading]);

  // Listen for warm incoming links
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => handleUrlRef.current(url));
    return () => {
      sub.remove();
    };
  }, []);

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
            setPendingDeepLink({ screen: 'profile_detail', profileId: pid });
            if (!(session && (!role || role.role === 'user'))) {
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
            if (!session) {
              setPreselectedCommunityId('');
              setPreselectedBureauId(bureau.id || '');
              setView('register_profile');
            }
          }}
        />
      </ThemeProvider>
    );
  }

  if (utilityOverlay === 'biodata') {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <BiodataMakerScreen onBack={() => setUtilityOverlay('none')} />
      </ThemeProvider>
    );
  }

  if (utilityOverlay === 'support') {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <SupportScreen onBack={() => setUtilityOverlay('none')} />
      </ThemeProvider>
    );
  }

  if (vendorOverlay === 'portal' && vendorSessionToken) {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <VendorPortalScreen
          token={vendorSessionToken}
          onSignedOut={() => {
            setVendorSessionToken(null);
            setVendorOverlay('none');
          }}
        />
      </ThemeProvider>
    );
  }

  if (vendorOverlay === 'login') {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <VendorLoginScreen
          onBack={() => setVendorOverlay('none')}
          onShowRegister={() => setVendorOverlay('register')}
          onSuccess={(tok) => {
            setVendorSessionToken(tok);
            setVendorOverlay('portal');
          }}
        />
      </ThemeProvider>
    );
  }

  if (vendorOverlay === 'register') {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <RegisterVendorScreen
          onBack={() => setVendorOverlay('none')}
          onShowLogin={() => setVendorOverlay('login')}
          onSuccess={(tok) => {
            setVendorSessionToken(tok);
            setVendorOverlay('portal');
          }}
        />
      </ThemeProvider>
    );
  }

  if (publicVendorSlug) {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <VendorDetailScreen
          vendorSlug={publicVendorSlug}
          onBack={() => {
            setPublicVendorSlug(null);
            setPublicVendorsOpen(true);
          }}
        />
      </ThemeProvider>
    );
  }

  if (publicVendorsOpen) {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <VendorsScreen
          onBack={() => setPublicVendorsOpen(false)}
          onSelectVendor={(slug) => {
            setPublicVendorsOpen(false);
            setPublicVendorSlug(slug);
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
              onShowVendors={() => setPublicVendorsOpen(true)}
              onShowVendorLogin={openVendorLoginOrPortal}
              onShowRegisterVendor={() => setVendorOverlay('register')}
              onShowBiodataMaker={() => setUtilityOverlay('biodata')}
              onShowSupport={() => setUtilityOverlay('support')}
            />
          );
      }
    }

    // Authenticated role routing
    if (!role && roleLoadError) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FAF7F2', padding: 24, gap: 14 }}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: '#2D1A1E', textAlign: 'center' }}>
            Unable to load your account role
          </Text>
          <Text style={{ fontSize: 14, color: '#6F6164', textAlign: 'center' }}>
            Please check your internet connection and try again.
          </Text>
          <TouchableOpacity
            onPress={() => retryAuthData()}
            style={{ backgroundColor: '#8B1E3F', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Retry</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => signOut()} style={{ paddingVertical: 8 }}>
            <Text style={{ color: '#8B1E3F', fontWeight: '600' }}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      );
    }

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
