import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Microphone, SpeakerHigh } from 'phosphor-react-native';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';
import type { TTSVoiceInfo, TTSVoiceSummary } from '@finsight/voice-engine';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function VoiceSettingsScreen() {
  const router = useRouter();
  const { sdk, palette, preferences, updatePreferences } = useFinSight();
  const [voices, setVoices] = useState<TTSVoiceInfo[]>([]);
  const [voiceSummary, setVoiceSummary] = useState<TTSVoiceSummary | null>(null);
  const [showAllVoices, setShowAllVoices] = useState(false);

  const loadVoiceData = useCallback(async () => {
    const [list, summary] = await Promise.all([
      sdk.getAvailableTTSVoices(),
      sdk.getActiveTTSSummary(),
    ]);
    setVoices(list);
    setVoiceSummary(summary);
  }, [sdk]);

  useEffect(() => {
    void loadVoiceData();
  }, [loadVoiceData, preferences.preferredVoiceId]);

  useScreenContext({
    screenId: 'voice_settings',
    title: 'Language & Voice Settings',
    summary:
      'Choose Nigerian English or Nigerian Pidgin, automatic language detection, device TTS voice, speech speed, spoken guidance, follow-up listening, listening sounds, and haptics.',
    availableActions: [
      'Select language',
      'Toggle auto language detection',
      'Choose installed voice',
      'Change speech speed',
      'Preview assistant voice',
    ],
  });

  const englishVoices = voices.filter((v) => v.language.toLowerCase().startsWith('en'));
  const displayedVoices = showAllVoices ? englishVoices : englishVoices.slice(0, 6);

  return (
    <ScreenShell title="Language & voice" subtitle="Preferences save automatically across sessions.">
      <View style={[styles.card, { backgroundColor: palette.soft, borderColor: palette.line }]}>
        <Microphone size={28} color={palette.brand} />
        <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiBold }}>
          Voice synthesis status
        </Text>
        <Text style={{ color: palette.ink, fontSize: 13, lineHeight: 19, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          Active voice: {voiceSummary?.selectedVoiceName ?? 'System default'} ({voiceSummary?.selectedVoiceLocale ?? 'en-NG'})
        </Text>
        <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19, fontFamily: TYPOGRAPHY.uiRegular }}>
          {voiceSummary?.recommendation ?? 'Checking installed Android/device speech voices…'}
        </Text>
      </View>

      <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
        Preferred conversational language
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
              aria-checked={active}
              accessibilityState={{ checked: active }}
              accessibilityLabel={label}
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
        Yoruba, Hausa, and Igbo remain reserved for future verified voice packs and are not enabled yet until both STT and TTS quality pass end-to-end verification.
      </Text>

      <View style={[styles.switchRow, { borderBottomColor: palette.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Longer speaking pauses</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>
            Allow up to five seconds between phrases. Some Android speech services stop earlier.
          </Text>
        </View>
        <Switch accessibilityLabel="Longer speaking pauses" value={!!preferences.longerSpeechPauses}
          onValueChange={longerSpeechPauses => updatePreferences({ longerSpeechPauses })} />
      </View>

      <View style={[styles.switchRow, { borderBottomColor: palette.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Spoken payment alerts</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>
            Hear new payments on Home while the app is open. Allow spoken financial details to include the amount and sender.
          </Text>
        </View>
        <Switch accessibilityLabel="Spoken payment alerts" value={!!preferences.spokenPaymentAlerts}
          onValueChange={spokenPaymentAlerts => updatePreferences({ spokenPaymentAlerts })} />
      </View>

      <View style={[styles.switchRow, { borderBottomColor: palette.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Automatic language detection</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>
            Switch automatically when you speak clear Nigerian Pidgin or English
          </Text>
        </View>
        <Switch
          value={preferences.autoDetectLanguage}
          onValueChange={(v) => updatePreferences({ autoDetectLanguage: v })}
          accessibilityLabel="Automatic language detection"
        />
      </View>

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
              accessible
              accessibilityRole="radio"
              aria-checked={active}
              accessibilityState={{ checked: active }}
              accessibilityLabel={`Speech speed ${String(label)}`}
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
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Spoken guidance</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Read screen steps aloud automatically when navigating</Text>
        </View>
        <Switch
          value={preferences.spokenGuidanceEnabled}
          onValueChange={(v) => updatePreferences({ spokenGuidanceEnabled: v })}
          accessibilityLabel="Spoken guidance"
        />
      </View>

      <View style={[styles.switchRow, { borderBottomColor: palette.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Automatic follow-up listening</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Keep voice conversation flowing cleanly after FinSight replies</Text>
        </View>
        <Switch
          value={preferences.autoContinueListening}
          onValueChange={(v) => updatePreferences({ autoContinueListening: v })}
          accessibilityLabel="Automatic follow-up listening"
        />
      </View>

      <View style={[styles.switchRow, { borderBottomColor: palette.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Listening sounds</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Play gentle audio chime when microphone recording starts</Text>
        </View>
        <Switch
          value={preferences.listeningSoundsEnabled}
          onValueChange={(v) => updatePreferences({ listeningSoundsEnabled: v })}
          accessibilityLabel="Listening sounds"
        />
      </View>

      <View style={[styles.switchRow, { borderBottomColor: palette.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Haptic feedback</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Vibrate gently on mic start, confirmations, and errors</Text>
        </View>
        <Switch
          value={preferences.hapticsEnabled}
          onValueChange={(v) => updatePreferences({ hapticsEnabled: v })}
          accessibilityLabel="Haptic feedback"
        />
      </View>

      <View style={[styles.switchRow, { borderBottomColor: palette.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Speak private financial info aloud</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Allow financial details aloud for this session only</Text>
        </View>
        <Switch
          value={preferences.speakSensitiveInfo}
          onValueChange={(v) => updatePreferences({ speakSensitiveInfo: v })}
          accessibilityLabel="Speak private financial info aloud"
        />
      </View>

      <View style={[styles.switchRow, { borderBottomColor: palette.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Headphone-preferred privacy reminder</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Show a reminder in Ask FinSight. Your phone controls audio routing.</Text>
        </View>
        <Switch
          value={preferences.headphoneOnlyAudio}
          onValueChange={(v) => updatePreferences({ headphoneOnlyAudio: v })}
          accessibilityLabel="Headphone-preferred privacy reminder"
        />
      </View>

      {displayedVoices.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
            Device voices ({englishVoices.length} English installed)
          </Text>
          {displayedVoices.map((v) => {
            const selected = (preferences.preferredVoiceId ?? voiceSummary?.selectedVoiceId) === v.identifier;
            return (
              <Pressable
                key={v.identifier}
                onPress={() => updatePreferences({ preferredVoiceId: v.identifier })}
                accessible
                accessibilityRole="radio"
                aria-checked={selected}
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`${v.name}, locale ${v.language}`}
                style={[
                  styles.voiceItem,
                  {
                    borderColor: selected ? palette.brand : palette.line,
                    backgroundColor: selected ? palette.soft : 'transparent',
                  },
                ]}
              >
                <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold, fontSize: 14 }}>
                  {v.name} ({v.language})
                </Text>
                <Text style={{ color: palette.muted, fontSize: 12 }}>
                  {selected ? 'Selected' : 'Tap to use this voice'}
                </Text>
              </Pressable>
            );
          })}
          {englishVoices.length > 6 ? (
            <AccessibleButton
              label={showAllVoices ? 'Show fewer voices' : `Show all ${englishVoices.length} installed voices`}
              variant="ghost"
              onPress={() => setShowAllVoices((s) => !s)}
            />
          ) : null}
        </View>
      ) : null}

      <AccessibleButton
        label="Preview selected voice"
        variant="secondary"
        leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
        onPress={() => {
          const sampleText =
            preferences.preferredLanguage === 'pcm-NG'
              ? 'Welcome to FinSight. Make I check your ₦128,450.00 balance or send MTN airtime from GTBank and OPay.'
              : 'Welcome to FinSight. Your ₦128,450.00 balance is ready for MTN airtime, GTBank, and OPay transfers.';
          void sdk.coordinator.announce({
            text: sampleText,
            priority: 'interrupt',
            containsSensitiveInfo: false,
          });
        }}
      />
      <AccessibleButton label="Open FinSight assistant" onPress={() => router.push('/assistant')} />
      <AccessibleButton
        label="Open Voice Diagnostics"
        variant="secondary"
        onPress={() => router.push('/voice-diagnostics' as never)}
        accessibilityHint="Test microphone permission, speech recognition, cloud fallback, and spoken output"
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 12, borderWidth: 1, gap: 6 },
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
    gap: 10,
  },
  voiceItem: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: TOUCH_TARGETS.minControlHeight,
    justifyContent: 'center',
  },
});
