import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';

import HomeScreen from '../app/index';
import MyProfileScreen from '../app/explore';
import ProfileDetailScreen from '../app/profile/[id]';
import FavoritesScreen from '../app/favorites';
import InterestsScreen from '../app/interests';
import ChatsListScreen from '../app/chats';
import ChatDetailScreen from '../app/chat/[id]';
import ProfileViewsScreen from '../app/views';
import VendorsScreen from '../app/vendors';
import VendorDetailScreen from '../app/vendors/[slug]';
import BiodataMakerScreen from '../app/biodata-maker';
import SupportScreen from '../app/support';

export type NavRoute = 
  | { screen: 'home' }
  | { screen: 'favorites' }
  | { screen: 'vendors' }
  | { screen: 'vendor_detail'; slug: string }
  | { screen: 'biodata_maker' }
  | { screen: 'support' }
  | { screen: 'profile' }
  | { screen: 'interests' }
  | { screen: 'chats' }
  | { screen: 'chat_detail'; peerProfileId: string }
  | { screen: 'views' }
  | { screen: 'profile_detail'; profileId: string };

interface AppTabsProps {
  pendingDeepLink?: NavRoute | null;
  onDeepLinkHandled?: () => void;
}

function parseNotificationRoute(data: Record<string, any> | undefined): NavRoute | null {
  if (!data?.screen) return null;
  if (data.screen === 'chat_detail' && typeof data.peerProfileId === 'string') {
    return { screen: 'chat_detail', peerProfileId: data.peerProfileId };
  }
  if (data.screen === 'interests') {
    return { screen: 'interests' };
  }
  if (data.screen === 'profile_detail' && typeof data.profileId === 'string') {
    return { screen: 'profile_detail', profileId: data.profileId };
  }
  if (data.screen === 'chats') {
    return { screen: 'chats' };
  }
  if (data.screen === 'views') {
    return { screen: 'views' };
  }
  return null;
}

// Track handled notification identifiers across AppTabs remounts (e.g. sign out -> sign in)
const handledNotificationIds = new Set<string>();

export default function AppTabs({ pendingDeepLink, onDeepLinkHandled }: AppTabsProps = {}) {
  const [navStack, setNavStack] = useState<NavRoute[]>([{ screen: 'home' }]);
  const insets = useSafeAreaInsets();

  const currentRoute = navStack[navStack.length - 1];
  const isRootTab = navStack.length === 1;

  // Android hardware back button pops the custom JS navStack
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navStack.length > 1) {
        setNavStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [navStack.length]);

  const pushScreen = (route: NavRoute) => {
    setNavStack((prev) => {
      const top = prev[prev.length - 1];
      if (
        top &&
        top.screen === route.screen &&
        JSON.stringify(top) === JSON.stringify(route)
      ) {
        return prev;
      }
      return [...prev, route];
    });
  };

  // Handle incoming deep link route forwarded from _layout.tsx
  useEffect(() => {
    if (pendingDeepLink) {
      pushScreen(pendingDeepLink);
      onDeepLinkHandled?.();
    }
  }, [pendingDeepLink]);

  // Handle push notification taps (both warm foreground/background & cold launch)
  useEffect(() => {
    const handleResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const reqId = response.notification?.request?.identifier;
      if (reqId) {
        if (handledNotificationIds.has(reqId)) return;
        handledNotificationIds.add(reqId);
      }
      const data = response.notification?.request?.content?.data as Record<string, any> | undefined;
      const target = parseNotificationRoute(data);
      if (target) {
        pushScreen(target);
      }
    };

    Notifications.getLastNotificationResponseAsync()
      .then((res) => handleResponse(res))
      .catch(() => {});

    const responseSub = Notifications.addNotificationResponseReceivedListener(handleResponse);
    const receivedSub = Notifications.addNotificationReceivedListener(() => {
      // Foreground notification presentation is handled by setNotificationHandler in notifications.ts
    });

    return () => {
      responseSub.remove();
      receivedSub.remove();
    };
  }, []);

  const popScreen = () => {
    setNavStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const switchTab = (tab: 'home' | 'favorites' | 'vendors' | 'profile') => {
    setNavStack([{ screen: tab }]);
  };

  const activeTabName =
    isRootTab &&
    (currentRoute.screen === 'favorites' ||
      currentRoute.screen === 'vendors' ||
      currentRoute.screen === 'profile')
      ? currentRoute.screen
      : 'home';

  const renderActiveScreen = () => {
    switch (currentRoute.screen) {
      case 'home':
        return (
          <HomeScreen
            onViewProfile={(id) => pushScreen({ screen: 'profile_detail', profileId: id })}
            onOpenInterests={() => pushScreen({ screen: 'interests' })}
            onOpenChats={() => pushScreen({ screen: 'chats' })}
            onOpenViews={() => pushScreen({ screen: 'views' })}
            onOpenChat={(id) => pushScreen({ screen: 'chat_detail', peerProfileId: id })}
          />
        );
      case 'favorites':
        return (
          <FavoritesScreen
            onViewProfile={(id) => pushScreen({ screen: 'profile_detail', profileId: id })}
          />
        );
      case 'vendors':
        return (
          <VendorsScreen
            onSelectVendor={(slug) => pushScreen({ screen: 'vendor_detail', slug })}
          />
        );
      case 'vendor_detail':
        return (
          <VendorDetailScreen
            vendorSlug={currentRoute.slug}
            onBack={popScreen}
          />
        );
      case 'profile':
        return (
          <MyProfileScreen
            onOpenBiodataMaker={() => pushScreen({ screen: 'biodata_maker' })}
          />
        );
      case 'biodata_maker':
        return <BiodataMakerScreen onBack={popScreen} />;
      case 'support':
        return <SupportScreen onBack={popScreen} />;
      case 'interests':
        return (
          <InterestsScreen
            onBack={popScreen}
            onViewProfile={(id) => pushScreen({ screen: 'profile_detail', profileId: id })}
            onOpenChat={(id) => pushScreen({ screen: 'chat_detail', peerProfileId: id })}
          />
        );
      case 'chats':
        return (
          <ChatsListScreen
            onBack={popScreen}
            onOpenChat={(id) => pushScreen({ screen: 'chat_detail', peerProfileId: id })}
          />
        );
      case 'chat_detail':
        return (
          <ChatDetailScreen
            peerProfileId={currentRoute.peerProfileId}
            onBack={popScreen}
            onViewProfile={(id) => pushScreen({ screen: 'profile_detail', profileId: id })}
          />
        );
      case 'views':
        return (
          <ProfileViewsScreen
            onBack={popScreen}
            onViewProfile={(id) => pushScreen({ screen: 'profile_detail', profileId: id })}
            onOpenChat={(id) => pushScreen({ screen: 'chat_detail', peerProfileId: id })}
          />
        );
      case 'profile_detail':
        return (
          <ProfileDetailScreen
            id={currentRoute.profileId}
            onBack={popScreen}
            onOpenChat={(peerId) => pushScreen({ screen: 'chat_detail', peerProfileId: peerId })}
          />
        );
      default:
        return null;
    }
  };

  return (
    <View style={styles.container}>
      {/* Active Screen Container */}
      <View style={styles.screenContainer}>
        {renderActiveScreen()}
      </View>

      {/* Tab Bar Container - Only rendered when on root tab screens */}
      {isRootTab && (
        <View style={[styles.tabBarContainer, { paddingBottom: Math.max(insets.bottom + 8, 24) }]}>
          <View style={styles.tabBar}>
            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => switchTab('home')}
              activeOpacity={0.8}
            >
              <Text style={styles.tabIcon}>🏠</Text>
              <Text
                style={[styles.tabLabel, activeTabName === 'home' && styles.tabActiveText]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                Matches
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => switchTab('favorites')}
              activeOpacity={0.8}
            >
              <Text style={styles.tabIcon}>
                {activeTabName === 'favorites' ? '💖' : '🤍'}
              </Text>
              <Text
                style={[styles.tabLabel, activeTabName === 'favorites' && styles.tabActiveText]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                Favorites
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => switchTab('vendors')}
              activeOpacity={0.8}
            >
              <Text style={styles.tabIcon}>📸</Text>
              <Text
                style={[styles.tabLabel, activeTabName === 'vendors' && styles.tabActiveText]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                Vendors
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => switchTab('profile')}
              activeOpacity={0.8}
            >
              <Text style={styles.tabIcon}>👤</Text>
              <Text
                style={[styles.tabLabel, activeTabName === 'profile' && styles.tabActiveText]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                My Profile
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF7F2',
  },
  screenContainer: {
    flex: 1,
  },
  tabBarContainer: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EFEAE2',
    paddingTop: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 4,
  },
  tabBar: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    height: '100%',
  },
  tabIcon: {
    fontSize: 18,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#998E90',
    marginTop: 2,
  },
  tabActiveText: {
    color: '#8B1E3F',
    fontWeight: '700',
  },
});
