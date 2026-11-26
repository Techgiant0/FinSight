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
  sttProvider,
  ttsProvider,
} from '../src/lib/bankingClient.ts';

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

