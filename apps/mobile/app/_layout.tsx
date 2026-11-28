import React, { useEffect, useMemo } from 'react';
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
  setCloudBackendActive,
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
  const { palette } = useFinSight();
  return (
    <>
      <StatusBar style={palette.mode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.paper } }} />
    </>
  );
}

export default function RootLayout() {
  const router = useRouter();
  const [fontsLoaded] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    AtkinsonHyperlegible_400Regular,
    AtkinsonHyperlegible_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user) {
        useAppStore
          .getState()
          .signInUser(
            String(user.user_metadata?.full_name ?? user.email?.split('@')[0] ?? 'FinSight User'),
            user.email ?? '',
            true,
          );
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        router.push('/auth/reset-password');
      } else if (session?.user) {
        useAppStore
          .getState()
          .signInUser(
            String(session.user.user_metadata?.full_name ?? session.user.email?.split('@')[0] ?? 'FinSight User'),
            session.user.email ?? '',
            true,
          );
      } else if (event === 'SIGNED_OUT') {
        setCloudBackendActive(false);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [router]);

  const sdkConfig = useMemo(
    () => ({
      bankingAdapter: bankingSimulator,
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
            help: '/settings/help',
          };
          const route = map[target] ?? '/(tabs)';
          router.push(route as never);
        },
        goBack: () => {
          if (router.canGoBack()) router.back();
        },
        goHome: () => router.replace('/(tabs)'),
      },
    }),
    [router],
  );

  if (!fontsLoaded) {
    return null;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <FinSightProvider config={sdkConfig}>
        <ThemedStack />
      </FinSightProvider>
    </QueryClientProvider>
  );
}

