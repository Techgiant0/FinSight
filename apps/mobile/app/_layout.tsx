import { PaymentAnnouncements } from '../src/components/PaymentAnnouncements.tsx';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { refreshAccount, watchAccount } from '../src/lib/accountSync.ts';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AccessibilityPreferences } from '@finsight/shared-types';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from '@expo-google-fonts/dm-sans';
import {
  AtkinsonHyperlegible_400Regular,
  AtkinsonHyperlegible_700Bold,
} from '@expo-google-fonts/atkinson-hyperlegible';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FinSightProvider, useFinSight } from '@finsight/accessibility-react-native';
import {
  bankingSimulator,
  hapticsProvider,
  llmProvider,
  sttProvider,
  ttsProvider,
} from '../src/lib/bankingClient.ts';
import { supabase } from '../src/lib/supabase.ts';
import { useAppStore } from '../src/store/useAppStore.ts';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
    },
  },
});

function ThemedStack() {
  const { palette, preferences } = useFinSight();
  const revision = useAppStore(s => s.sessionRevision);
  const authenticated = useAppStore((state) => state.isAuthenticated);
  return (
    <>
      {authenticated && preferences.spokenPaymentAlerts && <PaymentAnnouncements key={revision} />}
      <StatusBar style={palette.mode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, animation: preferences.reducedMotion ? 'none' : 'default', contentStyle: { backgroundColor: palette.paper } }}>
        <Stack.Protected guard={authenticated}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="assistant" />
          <Stack.Screen name="auth/onboarding" />
          <Stack.Screen name="settings/index" />
          <Stack.Screen name="auth/pin-setup" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="receive" />
          <Stack.Screen name="services/airtime" />
          <Stack.Screen name="services/beneficiaries" />
          <Stack.Screen name="services/budgets" />
          <Stack.Screen name="services/education" />
          <Stack.Screen name="services/electricity" />
          <Stack.Screen name="services/savings" />
          <Stack.Screen name="settings/change-pin" />
          <Stack.Screen name="settings/security" />
          <Stack.Screen name="statements" />
          <Stack.Screen name="transaction-detail" />
          <Stack.Screen name="transfer/amount" />
          <Stack.Screen name="transfer/banks" />
          <Stack.Screen name="transfer/outcome" />
          <Stack.Screen name="transfer/pin" />
          <Stack.Screen name="transfer/recipient" />
          <Stack.Screen name="transfer/review" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

const PREFS_STORAGE_KEY = 'finsight_accessibility_prefs_v1';

export default function RootLayout() {
  const router = useRouter();
  const sessionRevision = useAppStore((state) => state.sessionRevision);
  const cloud = useAppStore(s => s.isAuthenticated && !s.isDemoSession);
  useEffect(() => {
    if (!cloud) return;
    const watcher = watchAccount(() => refreshAccount(queryClient), AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', state => watcher.setActive(state === 'active'));
    return () => {
      watcher.stop();
      subscription.remove();
    };
  }, [cloud, sessionRevision]);

  const [savedPrefs, setSavedPrefs] = useState<Partial<AccessibilityPreferences> | undefined>(undefined);
  const [authReady, setAuthReady] = useState(!supabase);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    AtkinsonHyperlegible_400Regular,
    AtkinsonHyperlegible_700Bold,
  });

  useEffect(() => {
    AsyncStorage.getItem(PREFS_STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          // Spoken financial details require fresh consent on a shared phone.
          setSavedPrefs({ ...JSON.parse(raw), speakSensitiveInfo: false });
        }
      })
      .catch(() => {})
      .finally(() => setPrefsLoaded(true));
  }, []);

  const persistPreferences = useCallback((prefs: AccessibilityPreferences) => {
    void AsyncStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ ...prefs, speakSensitiveInfo: false })).catch(() => {});
  }, []);

  useEffect(() => {
    return useAppStore.subscribe((state, previous) => {
      if (state.sessionRevision !== previous.sessionRevision) queryClient.clear();
    });
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && prefsLoaded && authReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError, prefsLoaded, authReady]);

  useEffect(() => {
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') setAuthReady(true);
      const state = useAppStore.getState();
      if (event === 'PASSWORD_RECOVERY') {
        state.clearSession();
        return;
      }
      if (state.isAuthenticated && state.isDemoSession) return;
      if (session?.user) {
        state.signInUser(
          String(session.user.user_metadata?.full_name ?? session.user.email?.split('@')[0] ?? 'FinSight User'),
          session.user.email ?? '',
          true,
          session.user.id,
        );
      } else if (event === 'SIGNED_OUT') {
        state.clearSession();
      }
    });
    // Avoid hanging the splash if secure storage or session refresh stalls.
    const timeout = setTimeout(() => setAuthReady(true), 8_000);
    return () => {
      clearTimeout(timeout);
      sub.subscription.unsubscribe();
    };
  }, []);

  const sdkConfig = useMemo(
    () => ({
      bankingAdapter: bankingSimulator,
      initialPreferences: savedPrefs,
      ttsProvider,
      sttProvider,
      llmProvider,
      hapticsProvider,
      navigation: {
        navigate: (target: string) => {
          const map: Record<string, string> = {
            home: '/(tabs)',
            transactions: '/(tabs)/activity',
            activity: '/(tabs)/activity',
            insights: '/(tabs)/insights',
            profile: '/(tabs)/profile',
            transfer: '/transfer/banks',
            settings: '/settings',
            accessibility: '/settings/accessibility',
            budgets: '/services/budgets',
            savings: '/services/savings',
            airtime: '/services/airtime',
            bills: '/services/electricity',
            beneficiaries: '/services/beneficiaries',
            receive: '/receive',
            notifications: '/notifications',
            voice_diagnostics: '/voice-diagnostics',
            help: '/settings/help',
          };
          if (Object.hasOwn(map, target)) router.push(map[target] as never);
        },
        goBack: () => {
          if (router.canGoBack()) router.back();
        },
        goHome: () => router.replace('/(tabs)'),
      },
    }),
    [router, savedPrefs],
  );

  if ((!fontsLoaded && !fontError) || !prefsLoaded || !authReady) {
    return null;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <FinSightProvider config={sdkConfig} sessionKey={sessionRevision} onPreferencesChanged={persistPreferences}>
        <ThemedStack />
      </FinSightProvider>
    </QueryClientProvider>
  );
}

