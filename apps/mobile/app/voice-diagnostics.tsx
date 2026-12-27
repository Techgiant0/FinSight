import { useScreenContext } from '../src/lib/useFocusedScreen.ts';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { ScreenShell } from '../src/components/ScreenShell.tsx';
import { probeOnboardingTokenHealth, sttProvider } from '../src/lib/bankingClient.ts';

export default function VoiceDiagnosticsScreen() {
  const { sdk, palette, preferences, voiceState, voiceAmplitude, voiceSnapshot, voiceDiagnostics } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const [statusMessage, setStatusMessage] = useState('');
  const [testingCapture, setTestingCapture] = useState(false);

  useScreenContext({
    screenId: 'voice_diagnostics',
    title: 'Voice Runtime Diagnostics',
    summary: 'Inspect microphone permission, native speech services, audio recording fallback, and cloud transcription.',
    availableActions: ['Probe speech services', 'Test microphone permission', 'Test voice capture', 'Copy diagnostics'],
  });

  useFocusEffect(useCallback(() => {
    setTestingCapture(false);
    setStatusMessage('');
    void sdk.probeSpeechDiagnostics();
    return () => {
      void sdk.suspendVoiceInteraction();
      sttProvider.setForcedMode?.('auto');
    };
  }, [sdk]));

  const handleProbe = async () => {
    setStatusMessage('Probing Android speech services and microphone permission…');
    const snap = await sdk.probeSpeechDiagnostics();
    setStatusMessage(
      `Permission: ${snap.micPermissionStatus}. Native available: ${snap.nativeRecognitionAvailable ? 'Yes' : 'No'}. Active provider: ${snap.selectedSpeechProvider}.`,
    );
  };

  const handleRequestPerm = async () => {
    setStatusMessage('Requesting microphone permission…');
    const granted = await sttProvider.requestPermission();
    await sdk.probeSpeechDiagnostics();
    setStatusMessage(granted ? 'Microphone permission granted.' : 'Microphone permission denied.');
  };

  const handleTestOnboardingToken = async () => {
    setStatusMessage('Requesting pre-auth onboarding STT token…');
    const res = await probeOnboardingTokenHealth();
    sdk.voiceStateMachine.updateRuntimeSnapshot({ onboardingTokenStatus: res.statusText });
    setStatusMessage(`Onboarding token: ${res.statusText}`);
  };

  const handleTestCapture = async (mode: 'auto' | 'audio_recording' | 'native_streaming') => {
    if (testingCapture) {
      await sdk.stopVoiceListening();
      return;
    }
    setTestingCapture(true);
    sttProvider.setForcedMode(mode);
    setStatusMessage(`Starting ${mode} voice capture test. Say a short sentence…`);
    try {
      await sdk.captureSpeechInput({
        source: `diagnostics_${mode}`,
        purpose: 'onboarding',
        onPartial: (partial) => setStatusMessage(`Partial hearing: "${partial}"`),
        onTranscript: async (transcript) => {
          setTestingCapture(false);
          sttProvider.setForcedMode('auto');
          setStatusMessage(`Captured & transcribed: "${transcript}"`);
          await sdk.coordinator.announce({ text: 'Test recording captured.', priority: 'polite' });
        },
        onError: (err) => {
          setTestingCapture(false);
          sttProvider.setForcedMode('auto');
          setStatusMessage(`Capture error: ${err.userMessage}`);
        },
      });
    } catch (err) {
      setTestingCapture(false);
      sttProvider.setForcedMode('auto');
      setStatusMessage(err instanceof Error ? err.message : 'Unable to start voice capture test.');
    }
  };

  const handleTestTTS = async () => {
    setStatusMessage('Testing spoken text-to-speech output…');
    sdk.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'speaking' });
    await sdk.coordinator.announce({
      text: 'FinSight speech test. Microphone capture and voice output are separated cleanly.',
      priority: 'interrupt',
    });
    sdk.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'completed' });
    setStatusMessage('TTS test triggered cleanly.');
  };

  const handleCopyReport = async () => {
    const safeReport = {
      snapshot: voiceSnapshot,
      recentEvents: voiceDiagnostics.slice(0, 12),
    };
    await Clipboard.setStringAsync(JSON.stringify(safeReport, null, 2));
    setStatusMessage('Sanitized voice diagnostics copied to clipboard.');
  };

  const rows: Array<[string, string]> = [
    ['Current screen', voiceSnapshot.currentScreen],
    ['Last activation received', voiceSnapshot.lastActivationAtIso ? `${voiceSnapshot.lastActivationSource} @ ${voiceSnapshot.lastActivationAtIso.slice(11, 19)}` : 'None yet'],
    ['Current voice state', voiceState],
    ['Microphone permission', voiceSnapshot.micPermissionStatus],
    ['Native recognition available', voiceSnapshot.nativeRecognitionAvailable ? 'Yes' : 'No'],
    ['Default recognition service', voiceSnapshot.defaultRecognitionService],
    ['Installed services', voiceSnapshot.nativeRecognitionServices.join(', ') || 'None detected'],
    ['Selected speech provider', voiceSnapshot.selectedSpeechProvider],
    ['Fallback reason', voiceSnapshot.providerFallbackReason ?? 'None'],
    ['Recording start result', voiceSnapshot.recordingStartResult],
    ['Actual recording active', voiceSnapshot.actualRecordingActive ? 'Yes (capturing)' : 'No'],
    ['Audio capture verified', `${voiceSnapshot.nonEmptyAudioVerified ? 'Yes' : 'No'} (${voiceSnapshot.audioFileBytes} bytes, ${voiceSnapshot.activeMeterSamples}/${voiceSnapshot.meterSampleCount} active frames, peak ${voiceSnapshot.peakAmplitudeDb.toFixed(1)} dB)`],
    ['Live microphone amplitude', `${Math.round(voiceAmplitude * 100)}% (${voiceSnapshot.liveAmplitude.toFixed(2)})`],
    ['Recording duration', `${voiceSnapshot.recordingDurationMs} ms`],
    ['Onboarding token status', voiceSnapshot.onboardingTokenStatus],
    ['Transcription request', voiceSnapshot.transcriptionRequestStatus],
    ['Transcription result', voiceSnapshot.transcriptionResultSnippet || 'None'],
    ['Intent recognition', voiceSnapshot.intentRecognitionResult],
    ['Text-to-speech status', `${voiceSnapshot.ttsStatus} (${voiceSnapshot.ttsLocale})`],
    ['Last non-sensitive error', voiceSnapshot.lastError ?? 'None'],
  ];

  return (
    <ScreenShell
      showAssistantBar={false}
      title="Voice diagnostics"
      subtitle="Sanitized hardware and runtime telemetry for standalone Android verification. Sensitive credentials and raw audio are never logged."
    >
      {statusMessage ? (
        <View accessibilityLiveRegion="polite" style={[styles.banner, { backgroundColor: palette.soft, borderColor: palette.brand }]}>
          <Text style={{ color: palette.ink, fontSize: sizes.body - 1, fontFamily: TYPOGRAPHY.uiSemiBold }}>
            {statusMessage}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <AccessibleButton label="Refresh hardware probe" onPress={() => void handleProbe()} />
        <AccessibleButton label="Request microphone permission" variant="secondary" onPress={() => void handleRequestPerm()} />
        <AccessibleButton label="Test pre-auth onboarding token" variant="secondary" onPress={() => void handleTestOnboardingToken()} />
        <AccessibleButton
          label={testingCapture ? 'Stop & transcribe test recording' : 'Test automatic voice capture (Auto -> Fallback)'}
          variant={testingCapture ? 'accent' : 'primary'}
          onPress={() => void handleTestCapture('auto')}
        />
        <AccessibleButton
          label={testingCapture ? 'Finish audio recording test' : 'Test cloud audio fallback directly'}
          variant="secondary"
          onPress={() => void handleTestCapture('audio_recording')}
        />
        <AccessibleButton label="Test spoken TTS output" variant="secondary" onPress={() => void handleTestTTS()} />
        <AccessibleButton label="Copy sanitized JSON report" variant="ghost" onPress={() => void handleCopyReport()} />
      </View>

      <View style={[styles.tableCard, { borderColor: palette.line, backgroundColor: palette.soft }]}>
        {rows.map(([label, value]) => (
          <View key={label} style={[styles.row, { borderBottomColor: palette.line }]}>
            <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>{label}</Text>
            <Text style={{ color: palette.ink, fontSize: 14, fontFamily: TYPOGRAPHY.numericRegular }}>{value}</Text>
          </View>
        ))}
      </View>

      {voiceDiagnostics.length > 0 ? (
        <View style={[styles.tableCard, { borderColor: palette.line }]}>
          <Text style={{ color: palette.ink, fontSize: 14, fontFamily: TYPOGRAPHY.uiBold, marginBottom: 6 }}>
            Recent state transitions
          </Text>
          {voiceDiagnostics.slice(0, 12).map((d, idx) => (
            <Text key={`${d.timestampIso}-${idx}`} style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.numericRegular }}>
              {d.timestampIso.slice(11, 23)} [{d.state}] {d.event} {d.detail ? `- ${d.detail}` : ''}
            </Text>
          ))}
        </View>
      ) : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  banner: { borderWidth: 1.5, borderRadius: 12, padding: 14 },
  actions: { gap: 10 },
  tableCard: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  row: { borderBottomWidth: 1, paddingVertical: 8, gap: 2 },
});
