import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Switch, Text, View, findNodeHandle } from 'react-native';
import { TYPOGRAPHY, TOUCH_TARGETS, getScaledFontSizes } from '@finsight/design-system';
import type { InteractionMode } from '@finsight/shared-types';
import { useFinSight } from './FinSightProvider.tsx';

export interface FirstLaunchAccessibilityCardProps {
  onModeSelected?: (mode: InteractionMode) => void;
  onStartVoiceGuidedSetup?: () => void;
  onContinueStandard?: () => void;
  onOpenAccessibilitySettings?: () => void;
  onOpenHelp?: () => void;
}

/**
 * Reusable SDK first-launch accessibility card.
 * Detects screen reader status, prioritizes "Start voice-guided setup" when TalkBack is active,
 * and allows choosing mode, language, and accessibility preferences BEFORE registration.
 */
export function FirstLaunchAccessibilityCard({
  onModeSelected,
  onStartVoiceGuidedSetup,
  onContinueStandard,
  onOpenAccessibilitySettings,
  onOpenHelp,
}: FirstLaunchAccessibilityCardProps) {
  const { sdk, palette, preferences, isScreenReaderActive, updatePreferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const voiceSetupRef = useRef<React.ComponentRef<typeof Pressable> | null>(null);
  const focusedOnceRef = useRef(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const introText = sdk.getFirstLaunchIntro(isScreenReaderActive);

  useEffect(() => {
    if (!isScreenReaderActive || focusedOnceRef.current) return;
    focusedOnceRef.current = true;
    const timer = setTimeout(() => {
      try {
        const handle = voiceSetupRef.current ? findNodeHandle(voiceSetupRef.current) : null;
        if (handle) {
          AccessibilityInfo.setAccessibilityFocus(handle);
        }
      } catch {
        // Ignore platform focus failures safely
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [isScreenReaderActive]);

  const selectMode = (mode: InteractionMode) => {
    updatePreferences({
      interactionMode: mode,
      highContrast: mode === 'low_vision',
      fontScale: mode === 'low_vision' ? 1.2 : 1.0,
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
        style={{ color: palette.ink, fontSize: sizes.label, lineHeight: 22, fontFamily: TYPOGRAPHY.uiRegular }}
      >
        {introText}
      </Text>

      {onStartVoiceGuidedSetup ? (
        <Pressable
          ref={voiceSetupRef}
          onPress={() => {
            updatePreferences({
              interactionMode: 'voice_first',
              spokenGuidanceEnabled: true,
              autoContinueListening: true,
              speakSensitiveInfo: true,
              hasCompletedFirstLaunch: true,
            });
            onStartVoiceGuidedSetup();
          }}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Start voice-guided setup"
          accessibilityHint="Opens guided spoken account registration or sign in. Double-tap to begin."
          style={[styles.primaryCta, { backgroundColor: palette.accent }]}
        >
          <Text style={{ color: palette.onAccent, fontFamily: TYPOGRAPHY.uiBold, fontSize: sizes.body }}>
            Start voice-guided setup
          </Text>
        </Pressable>
      ) : null}

      {onContinueStandard ? (
        <Pressable
          onPress={() => {
            updatePreferences({ hasCompletedFirstLaunch: true });
            onContinueStandard();
          }}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Continue with standard setup"
          style={[styles.listenBtn, { borderColor: palette.brand }]}
        >
          <Text style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiBold, fontSize: sizes.label }}>
            Continue with standard setup
          </Text>
        </Pressable>
      ) : null}

      {/* Quick Language Selection before registration */}
      <View style={styles.langSection}>
        <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          Language preference
        </Text>
        <View style={styles.rowBtns}>
          {([
            ['en-NG', 'Nigerian English'],
            ['pcm-NG', 'Nigerian Pidgin'],
          ] as const).map(([code, label]) => {
            const active = preferences.preferredLanguage === code;
            return (
              <Pressable
                key={code}
                onPress={() => updatePreferences({ preferredLanguage: code })}
                accessible
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={label}
                style={[
                  styles.langBtn,
                  {
                    borderColor: active ? palette.brand : palette.line,
                    backgroundColor: active ? palette.brand : palette.paper,
                  },
                ]}
              >
                <Text style={{ color: active ? palette.onBrand : palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold, fontSize: 13 }}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.rowBtns}>
        {onOpenAccessibilitySettings ? (
          <Pressable
            onPress={onOpenAccessibilitySettings}
            accessible
            accessibilityRole="button"
            accessibilityLabel="Accessibility preferences"
            style={[styles.smallBtn, { borderColor: palette.line, backgroundColor: palette.paper }]}
          >
            <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold, fontSize: 13 }}>
              Accessibility preferences
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => {
            const next = !helpOpen;
            setHelpOpen(next);
            const helpMsg =
              'Tap Start voice-guided setup to register step-by-step by voice, Continue with standard setup for forms, or Accessibility preferences to adjust text size, contrast, and voice speed.';
            void sdk.coordinator.announce({ text: helpMsg, priority: 'interrupt' });
            onOpenHelp?.();
          }}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Help"
          style={[styles.smallBtn, { borderColor: palette.line, backgroundColor: palette.paper }]}
        >
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold, fontSize: 13 }}>Help</Text>
        </Pressable>
      </View>

      {helpOpen ? (
        <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19, fontFamily: TYPOGRAPHY.uiRegular }}>
          Tap Start voice-guided setup to create your account step-by-step. You never need to speak passwords or PINs aloud.
        </Text>
      ) : null}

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
  primaryCta: {
    borderRadius: 12,
    minHeight: TOUCH_TARGETS.primaryButtonHeight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  langSection: { gap: 6 },
  rowBtns: { flexDirection: 'row', gap: 8 },
  langBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minControlHeight,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  smallBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minControlHeight,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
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
