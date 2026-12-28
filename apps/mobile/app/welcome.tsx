import { useScreenContext } from '../src/lib/useFocusedScreen.ts';
import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight, Ear, Microphone, SlidersHorizontal } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { useAppStore } from '../src/store/useAppStore.ts';

export default function WelcomeScreen() {
  const router = useRouter();
  const { palette, preferences, updatePreferences, isScreenReaderActive } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const enterDemoAccount = useAppStore((s) => s.enterDemoAccount);

  const isLowVision = preferences.interactionMode === 'low_vision';
  const { height, fontScale } = useWindowDimensions();
  const guideFirst = isScreenReaderActive || preferences.interactionMode === 'voice_first';
  const showWave = !guideFirst && !isLowVision && !preferences.highContrast && height >= 740 && fontScale <= 1.15;

  useScreenContext({
    screenId: 'welcome',
    title: 'Welcome to FinSight',
    summary:
      'FinSight is a voice-first, TalkBack-ready Nigerian demo banking app. Create an account, sign in, explore the simulated demo, or open accessibility options.',
    availableActions: [
      'Create an account',
      'Guide me by voice',
      'Sign in',
      'Explore demo account',
      'Accessibility options',
    ],
    nextStepHint: isScreenReaderActive
      ? 'Double-tap Guide me by voice for spoken step-by-step registration, or Create an account to choose.'
      : 'Tap Create an account to register, Sign in, or Explore demo account.',
  });

  const handleExploreDemo = () => {
    enterDemoAccount('demo');
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]} edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.brandbar}>
          <Text
            accessibilityRole="header"
            style={[styles.wordmark, { color: palette.brand, fontFamily: TYPOGRAPHY.uiBold }]}
          >
            Finsight
          </Text>

          <Pressable
            onPress={() => router.push('/settings/accessibility')}
            accessible
            accessibilityRole="button"
            accessibilityLabel="Accessibility options"
            accessibilityHint="Choose interaction mode, text size, contrast, or spoken guidance"
            style={[styles.a11yPill, { backgroundColor: palette.soft }]}
          >
            <SlidersHorizontal size={16} color={palette.brand} weight="bold" />
            <Text style={[styles.a11yPillText, { color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
              Accessibility
            </Text>
          </Pressable>
        </View>

        {guideFirst ? (
          <View
            accessible={false}
            style={[
              styles.talkbackIntro,
              {
                backgroundColor: palette.soft,
                borderColor: palette.brand,
                borderWidth: preferences.highContrast ? 2 : 1,
              },
            ]}
          >
            <View style={styles.talkbackRow}>
              <Ear size={20} color={palette.brand} weight="bold" />
              <Text style={[styles.talkbackTitle, { color: palette.ink, fontSize: sizes.sub, fontFamily: TYPOGRAPHY.uiBold }]}>
                Guided setup
              </Text>
            </View>
            <Text style={{ color: palette.muted, fontSize: sizes.body - 1, lineHeight: 21, fontFamily: TYPOGRAPHY.uiRegular }}>
              Use voice or typing. Always type passwords, codes and PINs.
            </Text>
            <AccessibleButton
              label="Guide me by voice"
              variant="accent"
              leftIcon={<Microphone size={20} color={palette.onAccent} weight="fill" />}
              onPress={() => router.push('/auth/register?voice=1' as never)}
              accessibilityHint="Start voice-guided account creation with spoken prompts"
            />
          </View>
        ) : null}

        {showWave ? (
          <Image
            source={require('../assets/images/finsight-wave.png')}
            style={styles.wave}
            resizeMode="cover"
            accessible={false}
          />
        ) : null}

        <View style={styles.heroCopy}>
          <Text
            accessibilityRole="header"
            style={[
              styles.headline,
              {
                color: palette.ink,
                fontSize: isLowVision ? sizes.h1 + 4 : sizes.h1 + 2,
                lineHeight: isLowVision ? sizes.h1 + 12 : sizes.h1 + 8,
                fontFamily: TYPOGRAPHY.uiBold,
              },
            ]}
          >
            {'Banking beyond\nsight.'}
          </Text>

          <Text
            style={[
              styles.sub,
              {
                color: palette.muted,
                fontSize: sizes.sub,
                lineHeight: sizes.sub + 7,
                fontFamily: TYPOGRAPHY.uiRegular,
              },
            ]}
          >
            Practise checking your balance and sending naira. All money is simulated.
          </Text>
        </View>

        <View style={styles.actions}>
          <AccessibleButton
            label="Create an account"
            onPress={() => router.push('/auth/register')}
            rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
            accessibilityHint="Choose voice-guided or manual setup for a new demo account"
          />
          <AccessibleButton
            label="Sign in"
            variant="secondary"
            onPress={() => router.push('/auth/login')}
            accessibilityHint="Sign in to an existing FinSight account"
          />
          <AccessibleButton
            label="Explore demo"
            variant="ghost"
            onPress={handleExploreDemo}
            accessibilityHint="Open the pre-loaded interactive Nigerian banking demo immediately"
          />
        </View>

        <View style={styles.footerPrefs}>
          <Text style={[styles.footerLabel, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
            Spoken language:
          </Text>
          <View style={styles.langSwitch}>
            {([
              ['en-NG', 'English (NG)'],
              ['pcm-NG', 'Pidgin'],
            ] as const).map(([code, label]) => {
              const active = preferences.preferredLanguage === code;
              return (
                <Pressable
                  key={code}
                  onPress={() => updatePreferences({ preferredLanguage: code })}
                  accessible
                  accessibilityRole="radio"
                  aria-checked={active}
                  accessibilityState={{ checked: active }}
                  accessibilityLabel={`Prefer ${label}`}
                  style={[
                    styles.langChip,
                    {
                      backgroundColor: active ? palette.brand : 'transparent',
                      borderColor: active ? palette.brand : palette.line,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? palette.onBrand : palette.muted,
                      fontSize: 13,
                      fontFamily: TYPOGRAPHY.uiSemiBold,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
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
    paddingTop: 14,
    paddingBottom: 28,
    gap: 20,
    justifyContent: 'space-between',
  },
  brandbar: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: TOUCH_TARGETS.minControlHeight,
  },
  wordmark: {
    fontSize: 28,
    letterSpacing: -0.6,
  },
  a11yPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: TOUCH_TARGETS.minControlHeight,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  a11yPillText: {
    fontSize: 13,
  },
  talkbackIntro: {
    padding: 16,
    borderRadius: 16,
    gap: 10,
  },
  talkbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  talkbackTitle: {},
  wave: {
    width: '100%',
    height: 156,
    borderRadius: 20,
  },
  heroCopy: {
    gap: 10,
  },
  headline: {
    letterSpacing: -0.9,
  },
  sub: {},
  actions: {
    gap: 12,
  },
  footerPrefs: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 4,
  },
  footerLabel: {
    fontSize: 13,
  },
  langSwitch: {
    flexDirection: 'row',
    gap: 8,
  },
  langChip: {
    minHeight: TOUCH_TARGETS.minControlHeight,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
