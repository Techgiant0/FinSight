import React from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { SPACING, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { useAppStore } from '../src/store/useAppStore.ts';

export default function WelcomeScreen() {
  const router = useRouter();
  const { palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const enterDemoAccount = useAppStore((s) => s.enterDemoAccount);

  useScreenContext({
    screenId: 'welcome',
    title: 'Welcome to FinSight',
    summary: 'Choose Get started to register, Sign in, or Explore demo account immediately.',
    availableActions: ['Get started', 'Sign in', 'Explore demo'],
  });

  const handleExploreDemo = () => {
    enterDemoAccount('demo');
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.brandbar}>
          <Text
            accessibilityRole="header"
            style={[styles.wordmark, { color: palette.brand, fontFamily: TYPOGRAPHY.uiBold }]}
          >
            FinSight
          </Text>
          <View style={[styles.demoPill, { backgroundColor: palette.demoBadgeBg }]}>
            <Text style={[styles.demoText, { color: palette.demoBadgeText, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
              Interactive demo
            </Text>
          </View>
        </View>

        <Image
          source={require('../assets/images/finsight-wave.png')}
          style={styles.wave}
          resizeMode="cover"
          accessible={false}
        />

        <Text
          accessibilityRole="header"
          style={[
            styles.headline,
            { color: palette.ink, fontSize: sizes.h1 + 2, fontFamily: TYPOGRAPHY.uiBold },
          ]}
        >
          {'Banking that\nmoves with you.'}
        </Text>

        <Text
          style={[
            styles.sub,
            { color: palette.muted, fontSize: sizes.sub, fontFamily: TYPOGRAPHY.uiRegular },
          ]}
        >
          Your balance, your transfers, your voice. Built for blind, low-vision, and sighted people across Nigeria.
        </Text>

        <View style={styles.actions}>
          <AccessibleButton
            label="Get started"
            onPress={() => router.push('/auth/register')}
            rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
            accessibilityHint="Create a new simulated FinSight account and personalise accessibility"
          />
          <AccessibleButton
            label="Sign in"
            variant="secondary"
            onPress={() => router.push('/auth/login')}
            accessibilityHint="Sign in with email, PIN, or biometrics"
          />
          <AccessibleButton
            label="Explore demo (₦128,450.00)"
            variant="accent"
            onPress={handleExploreDemo}
            accessibilityHint="Enter the preconfigured Simon Samuel demo account with no sign up needed"
          />
          <AccessibleButton
            label="Partner SDK demo: NairaTrust Bank"
            variant="ghost"
            onPress={() => router.push('/partner-demo')}
            accessibilityHint="Demonstrates the same FinSight Accessibility SDK running inside a second fictional bank"
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: {
    flexGrow: 1,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    gap: 16,
  },
  brandbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wordmark: {
    fontSize: 27,
    letterSpacing: -1.2,
  },
  demoPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  demoText: { fontSize: 11 },
  wave: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    marginVertical: 4,
  },
  headline: {
    letterSpacing: -1.1,
    lineHeight: 36,
  },
  sub: {
    lineHeight: 24,
  },
  actions: {
    marginTop: 'auto',
    paddingTop: 16,
    gap: 12,
  },
});

