import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';
import type { InteractionMode } from '@finsight/shared-types';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function AccessibilitySettingsScreen() {
  const { sdk, palette, preferences, updatePreferences, toggleTheme } = useFinSight();

  useScreenContext({
    screenId: 'accessibility_settings',
    title: 'Accessibility Preferences',
    summary: 'Configure interaction mode, text size, contrast, motion, haptics, and spoken privacy.',
    availableActions: ['Switch interaction mode', 'Toggle high contrast', 'Adjust text size', 'Toggle spoken privacy'],
  });

  const toggleRow = (label: string, desc: string, value: boolean, onChange: (v: boolean) => void) => (
    <View key={label} style={[styles.row, { borderBottomColor: palette.line }]}>
      <View style={styles.textCol}>
        <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiBold }}>{label}</Text>
        <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>{desc}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );

  return (
    <ScreenShell title="Make FinSight yours" subtitle="All accessibility and privacy controls take effect immediately.">
      <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
        Interaction mode
      </Text>
      <View style={styles.modeRow}>
        {([
          ['standard', 'Standard'],
          ['low_vision', 'Low-vision'],
          ['voice_first', 'Voice-first'],
        ] as Array<[InteractionMode, string]>).map(([mode, title]) => {
          const active = preferences.interactionMode === mode;
          return (
            <Pressable
              key={mode}
              onPress={() => updatePreferences({ interactionMode: mode })}
              accessible
              accessibilityRole="radio"
              aria-checked={active}
              accessibilityState={{ checked: active }}
              style={[
                styles.modeBtn,
                {
                  borderColor: active ? palette.brand : palette.line,
                  backgroundColor: active ? palette.brand : 'transparent',
                },
              ]}
            >
              <Text style={{ color: active ? palette.onBrand : palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold, fontSize: 13 }}>
                {title}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {toggleRow('High-contrast mode', 'Stronger borders and maximum legibility', preferences.highContrast, (v) =>
        updatePreferences({ highContrast: v }),
      )}
      {toggleRow('Larger text', 'Increase interface typography scale', preferences.fontScale > 1.05, (v) =>
        updatePreferences({ fontScale: v ? 1.25 : 1.0 }),
      )}
      {toggleRow('Reduce motion', 'Keep transitions still and predictable', preferences.reducedMotion, (v) =>
        updatePreferences({ reducedMotion: v }),
      )}
      {toggleRow('Haptic feedback', 'Tactile cues for listening, confirmation, and errors', preferences.hapticsEnabled, (v) =>
        updatePreferences({ hapticsEnabled: v }),
      )}
      {toggleRow('Dark mode (Ocean Rhythm)', 'Switch between Ocean Rhythm and Human Rhythm', preferences.themeMode === 'dark', () =>
        toggleTheme(),
      )}
      {toggleRow('Speak sensitive info', 'Allow assistant to read sensitive details unprompted', preferences.speakSensitiveInfo, (v) =>
        updatePreferences({ speakSensitiveInfo: v }),
      )}
      {toggleRow('Assistant speech enabled', 'Disable if you rely solely on Android TalkBack', preferences.assistantSpeechEnabled, (v) =>
        updatePreferences({ assistantSpeechEnabled: v }),
      )}

      <AccessibleButton
        label="Test current speech speed"
        variant="secondary"
        onPress={() =>
          sdk.coordinator.announce({
            text: `Testing your current speech speed at ${Math.round(preferences.speechRate * 100)} percent.`,
            priority: 'interrupt',
          })
        }
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  modeRow: { flexDirection: 'row', gap: 8 },
  modeBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minControlHeight,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    minHeight: TOUCH_TARGETS.minControlHeight + 12,
  },
  textCol: { flex: 1, gap: 3, paddingRight: 12 },
});

