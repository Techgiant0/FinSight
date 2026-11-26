import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Microphone, SpeakerHigh } from 'phosphor-react-native';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function VoiceSettingsScreen() {
  const router = useRouter();
  const { sdk, palette, preferences, updatePreferences } = useFinSight();

  useScreenContext({
    screenId: 'voice_settings',
    title: 'Voice & Language Settings',
    summary: 'Adjust speech rate, choose Nigerian English or Nigerian Pidgin, and preview assistant audio.',
    availableActions: ['Change speech rate', 'Switch language', 'Preview assistant voice'],
  });

  return (
    <ScreenShell title="Your voice assistant" subtitle="Use speech, text, or both. You choose.">
      <View style={[styles.card, { backgroundColor: palette.soft }]}>
        <Microphone size={32} color={palette.brand} />
        <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>
          Clear, calm guidance
        </Text>
        <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, fontFamily: TYPOGRAPHY.uiRegular }}>
          FinSight uses push-to-talk only (never background recording) and asks you to review every transfer before entering your PIN.
        </Text>
      </View>

      <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
        Supported prototype languages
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
              style={[
                styles.langBtn,
                {
                  borderColor: active ? palette.brand : palette.line,
                  backgroundColor: active ? palette.brand : 'transparent',
                },
              ]}
            >
              <Text style={{ color: active ? palette.onBrand : palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiRegular }}>
        Future architecture slots ready for Yoruba, Hausa, and Igbo once native voice datasets are tested.
      </Text>

      <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
        Speech speed ({Math.round(preferences.speechRate * 100)}%)
      </Text>
      <View style={styles.rowBtns}>
        {[
          [0.75, 'Slower'],
          [0.95, 'Normal'],
          [1.2, 'Faster'],
        ].map(([rate, label]) => {
          const active = Math.abs(preferences.speechRate - Number(rate)) < 0.08;
          return (
            <Pressable
              key={String(rate)}
              onPress={() => updatePreferences({ speechRate: Number(rate) })}
              style={[
                styles.langBtn,
                {
                  borderColor: active ? palette.brand : palette.line,
                  backgroundColor: active ? palette.brand : 'transparent',
                },
              ]}
            >
              <Text style={{ color: active ? palette.onBrand : palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                {String(label)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.switchRow, { borderBottomColor: palette.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Headphone-preferred audio</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Reminder to use headphones for private spoken summaries</Text>
        </View>
        <Switch
          value={preferences.headphoneOnlyAudio}
          onValueChange={(v) => updatePreferences({ headphoneOnlyAudio: v })}
        />
      </View>

      <AccessibleButton
        label="Preview assistant voice"
        variant="secondary"
        leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
        onPress={() =>
          sdk.coordinator.announce({
            text: 'Welcome to FinSight. You are in control. I will always ask you to review every transfer before your PIN.',
            priority: 'interrupt',
          })
        }
      />
      <AccessibleButton label="Open FinSight assistant" onPress={() => router.push('/assistant')} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, borderRadius: 12, gap: 8 },
  rowBtns: { flexDirection: 'row', gap: 8 },
  langBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minControlHeight,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
});

