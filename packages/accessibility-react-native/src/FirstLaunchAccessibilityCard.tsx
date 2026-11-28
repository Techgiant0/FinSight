import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { TYPOGRAPHY, TOUCH_TARGETS, getScaledFontSizes } from '@finsight/design-system';
import type { InteractionMode } from '@finsight/shared-types';
import { useFinSight } from './FinSightProvider.tsx';

export interface FirstLaunchAccessibilityCardProps {
  onModeSelected?: (mode: InteractionMode) => void;
}

/**
 * Reusable SDK first-launch accessibility card.
 * Detects screen reader status, explains how to navigate & activate assistance,
 * and lets users choose Standard, Low-vision, or Voice-first BEFORE registration.
 */
export function FirstLaunchAccessibilityCard({ onModeSelected }: FirstLaunchAccessibilityCardProps) {
  const { sdk, palette, preferences, isScreenReaderActive, updatePreferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);

  const introText = sdk.getFirstLaunchIntro(isScreenReaderActive);

  const selectMode = (mode: InteractionMode) => {
    updatePreferences({
      interactionMode: mode,
      highContrast: mode === 'low_vision',
      fontScale: mode === 'low_vision' ? 1.2 : 1.0,
      spokenGuidanceEnabled: mode === 'voice_first',
      autoContinueListening: mode === 'voice_first',
      hasCompletedFirstLaunch: true,
    });
    onModeSelected?.(mode);
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.soft,
          borderColor: palette.line,
          borderWidth: palette.highContrast ? 2 : 1,
        },
      ]}
    >
      <Text
        accessibilityRole="header"
        style={[styles.heading, { color: palette.ink, fontSize: sizes.h2, fontFamily: TYPOGRAPHY.uiBold }]}
      >
        {isScreenReaderActive ? 'Screen reader detected' : 'Choose how FinSight works for you'}
      </Text>

      <Text
        accessibilityLiveRegion="polite"
        style={{ color: palette.ink, fontSize: sizes.label, lineHeight: 21, fontFamily: TYPOGRAPHY.uiRegular }}
      >
        {introText}
      </Text>

      <View style={styles.switchRow}>
        <Text style={{ color: palette.ink, flex: 1, fontFamily: TYPOGRAPHY.uiSemiBold, fontSize: sizes.label }}>
          Spoken guidance (read next steps aloud)
        </Text>
        <Switch
          value={preferences.spokenGuidanceEnabled}
          onValueChange={(v) => {
            updatePreferences({ spokenGuidanceEnabled: v });
            if (v) {
              void sdk.coordinator.announce({ text: introText, priority: 'interrupt' });
            } else {
              void sdk.stopSpeaking();
            }
          }}
          accessibilityLabel="Enable spoken guidance"
        />
      </View>

      <Pressable
        onPress={() => sdk.coordinator.announce({ text: introText, priority: 'interrupt' })}
        accessible
        accessibilityRole="button"
        accessibilityLabel="Play spoken welcome introduction"
        style={[styles.listenBtn, { borderColor: palette.brand }]}
      >
        <Text style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiBold, fontSize: sizes.label }}>
          Hear welcome & navigation guide
        </Text>
      </Pressable>

      <View style={styles.modeGrid}>
        {([
          ['voice_first', 'Voice-first', 'Spoken guidance & conversational flows'],
          ['low_vision', 'Low-vision', 'Large text, high contrast & bold labels'],
          ['standard', 'Standard', 'Visual banking with optional assistant'],
        ] as Array<[InteractionMode, string, string]>).map(([mode, title, desc]) => {
          const active = preferences.interactionMode === mode;
          return (
            <Pressable
              key={mode}
              onPress={() => selectMode(mode)}
              accessible
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${title} mode. ${desc}`}
              style={[
                styles.modeCard,
                {
                  borderColor: active ? palette.brand : palette.line,
                  borderWidth: active ? 2 : 1,
                  backgroundColor: active ? palette.brand : palette.paper,
                },
              ]}
            >
              <Text style={{ color: active ? palette.onBrand : palette.ink, fontFamily: TYPOGRAPHY.uiBold, fontSize: sizes.label }}>
                {title}
              </Text>
              <Text style={{ color: active ? palette.onBrand : palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiRegular }}>
                {desc}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  heading: {},
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TOUCH_TARGETS.minControlHeight,
    gap: 10,
  },
  listenBtn: {
    borderWidth: 1,
    borderRadius: 10,
    minHeight: TOUCH_TARGETS.minControlHeight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  modeGrid: {
    gap: 8,
  },
  modeCard: {
    borderRadius: 10,
    padding: 12,
    minHeight: TOUCH_TARGETS.minControlHeight + 8,
    gap: 2,
  },
});
