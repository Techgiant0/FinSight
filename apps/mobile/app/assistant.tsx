import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import type { AssistantTurnResult } from '@finsight/accessibility-core';
import {
  Keyboard as KeyboardIcon,
  Microphone,
  SpeakerHigh,
  Stop,
  X,
} from 'phosphor-react-native';
import {
  AccessibleButton,
  VoiceOrbVisualizer,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { formatNaira, koboToNairaString } from '@finsight/shared-types';
import { ACTIVE_LISTENING_STATES, type VoiceDiagnosticEntry, type VoiceState } from '@finsight/voice-engine';
import { bankingSimulator, ttsProvider } from '../src/lib/bankingClient.ts';
import { useAppStore } from '../src/store/useAppStore.ts';

interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
}

const SAMPLE_PHRASES = [
  'How much remain for my account?',
  'Abeg send two thousand give David',
  'Send 5000 to Bola',
  'Wetin be my last transaction?',
  'How much have I saved?',
];

function statusCopyForState(state: VoiceState, mode: 'native_streaming' | 'audio_recording' | 'unavailable'): {
  heading: string;
  subtitle: string;
} {
  switch (state) {
    case 'initializing':
    case 'requesting_permission':
      return { heading: 'Preparing mic…', subtitle: 'Getting microphone and chime ready.' };
    case 'listening':
      return {
        heading: 'Listening…',
        subtitle:
          mode === 'audio_recording'
            ? 'Speak clearly, then tap Finish & send or pause briefly.'
            : 'Speak in Nigerian English or Pidgin.',
      };
    case 'speech_detected':
      return { heading: 'I hear you…', subtitle: 'Keep speaking or tap Finish & send when done.' };
    case 'transcribing':
      return { heading: 'Transcribing…', subtitle: 'Converting your voice cleanly.' };
    case 'processing':
      return { heading: 'Working on it…', subtitle: 'Checking your account safely.' };
    case 'speaking':
      return { heading: 'Speaking…', subtitle: 'Tap Stop speaking to interrupt anytime.' };
    case 'awaiting_follow_up':
      return { heading: 'Listening next…', subtitle: 'Say your reply now.' };
    case 'awaiting_clarification':
      return { heading: 'Please clarify.', subtitle: 'Choose or say which option you meant.' };
    case 'awaiting_confirmation':
      return { heading: 'Let’s review that.', subtitle: 'Confirm details before your PIN screen.' };
    case 'error':
    case 'unavailable':
      return { heading: 'Let’s try another way.', subtitle: 'Tap the microphone again or type your request.' };
    default:
      return {
        heading: 'Your money.\nYour words.',
        subtitle:
          mode === 'audio_recording'
            ? 'Expo Go audio capture + cloud transcription ready.'
            : mode === 'native_streaming'
              ? 'Native Android voice recognition ready.'
              : 'Text mode ready — microphone unavailable here.',
      };
  }
}

export default function AssistantScreen() {
  const router = useRouter();
  const {
    sdk,
    palette,
    preferences,
    voiceState,
    voiceAmplitude,
    voiceSnapshot,
    voiceDiagnostics,
    lastTurn: lastTypedTurn,
    pendingReview,
    clearPendingReview,
    isSpeechCaptureAvailable,
    speechCapability,
    updatePreferences,
    sendUtterance,
  } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const [textMode, setTextMode] = useState(!isSpeechCaptureAvailable);
  const [inputText, setInputText] = useState('');
  const [partialTranscript, setPartialTranscript] = useState('');
  const [micWarning, setMicWarning] = useState('');
  const [pausedAutoListen, setPausedAutoListen] = useState(false);
  const [voiceTurn, setVoiceTurn] = useState<{ sdk: typeof sdk; result: AssistantTurnResult } | null>(null);
  const [historyState, setHistoryState] = useState<{ sdk: typeof sdk; items: ConversationMessage[] }>({
    sdk,
    items: [],
  });
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const history = historyState.sdk === sdk ? historyState.items : [];
  const lastTurn = voiceTurn?.sdk === sdk ? voiceTurn.result : lastTypedTurn;
  const currentPreview =
    lastTurn?.preview?.confirmationSessionId === pendingReview?.confirmationSessionId ? pendingReview : null;

  const activeRef = useRef(false);
  const cancelledRef = useRef(false);
  const followUpTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const isListening = ACTIVE_LISTENING_STATES.has(voiceState);
  const isBusy = voiceState === 'transcribing' || voiceState === 'processing';
  const isSpeaking = voiceState === 'speaking';

  const appendTurnToHistory = useCallback(
    (userText: string | undefined, res: AssistantTurnResult) => {
      const nextEntries: ConversationMessage[] = [];
      const baseId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (userText && userText.trim()) {
        nextEntries.push({ id: `${baseId}-u`, role: 'user', text: userText.trim() });
      }
      nextEntries.push({
        id: `${baseId}-a`,
        role: 'assistant',
        text: res.replyText,
        meta: `${res.providerLabel} · ${res.latencyMs}ms`,
      });
      setHistoryState((prev) => ({
        sdk,
        items: [...(prev.sdk === sdk ? prev.items : []), ...nextEntries].slice(-20),
      }));
    },
    [sdk],
  );

  const stopFollowUp = useCallback(() => {
    cancelledRef.current = true;
    clearTimeout(followUpTimer.current);
  }, []);

  useEffect(() => {
    if (!isSpeechCaptureAvailable) setTextMode(true);
  }, [isSpeechCaptureAvailable]);

  useFocusEffect(
    useCallback(() => {
      activeRef.current = true;
      return () => {
        activeRef.current = false;
        stopFollowUp();
        void sdk.suspendVoiceInteraction();
      };
    }, [sdk, stopFollowUp]),
  );

  const setTransferPreview = useAppStore((s) => s.setTransferPreview);
  const setAmountInput = useAppStore((s) => s.setAmountInput);
  const setAccountNumber = useAppStore((s) => s.setAccountNumber);
  const setResolvedRecipient = useAppStore((s) => s.setResolvedRecipient);

  useScreenContext({
    screenId: 'assistant',
    title: 'FinSight Voice Assistant',
    summary: 'Speak or type any Nigerian English or Pidgin financial request.',
    availableActions: ['Start voice conversation', 'Finish & send', 'Type instead', 'Stop speaking', 'Repeat response'],
    nextStepHint: 'Tap the voice orb or Start voice conversation to ask for your balance or send money.',
  });

  const syncPreviewToStore = (preview: NonNullable<typeof lastTurn>['preview']) => {
    if (!preview) return;
    setAccountNumber(preview.recipientAccountNumber);
    setAmountInput(koboToNairaString(preview.amountKobo));
    setResolvedRecipient({
      accountNumber: preview.recipientAccountNumber,
      bankCode: preview.recipientBankCode,
      bankName: preview.recipientBankName,
      accountName: preview.recipientName,
      isKnownBeneficiary: true,
    });
    setTransferPreview(preview);
  };

  const handleRunCommand = async (cmd: string) => {
    Keyboard?.dismiss?.();
    const sessionRevision = useAppStore.getState().sessionRevision;
    stopFollowUp();
    await sdk.suspendVoiceInteraction();
    setVoiceTurn(null);
    setMicWarning('');
    const result = await sendUtterance(cmd, true);
    if (!activeRef.current) return;
    appendTurnToHistory(cmd, result);
    if (result.preview && useAppStore.getState().sessionRevision === sessionRevision) {
      syncPreviewToStore(result.preview);
    }
  };

  const handlePushToTalk = async () => {
    Keyboard?.dismiss?.();
    if (!activeRef.current || isBusy) return;
    stopFollowUp();
    setMicWarning('');
    setPartialTranscript('');
    cancelledRef.current = false;
    setPausedAutoListen(false);

    if (!isSpeechCaptureAvailable) {
      setMicWarning('Voice capture is unavailable on this device right now. Type your request or use a sample phrase below.');
      setTextMode(true);
      return;
    }

    try {
      await sdk.startVoiceListening(
        (partial) => setPartialTranscript(partial),
        (res) => {
          if (!activeRef.current) return;
          setVoiceTurn({ sdk, result: res });
          setPartialTranscript('');
          appendTurnToHistory(res.transcript, res);
          if (res.preview) syncPreviewToStore(res.preview);
          if (!res.shouldContinueListening || pausedAutoListen || cancelledRef.current) return;
          followUpTimer.current = setTimeout(() => {
            void (async () => {
              const speakingNow = await ttsProvider.isSpeaking().catch(() => false);
              if (speakingNow) {
                await new Promise((resolve) => setTimeout(resolve, 450));
              }
              if (!cancelledRef.current && activeRef.current && !pausedAutoListen) {
                void handlePushToTalk();
              }
            })();
          }, 350);
        },
        (error) => {
          if (!activeRef.current) return;
          setPartialTranscript('');
          setMicWarning(error.userMessage);
        },
      );
    } catch (err) {
      if (!activeRef.current) return;
      const msg = err instanceof Error ? err.message : 'Microphone unavailable. Type your request below.';
      setMicWarning(msg);
      setTextMode(true);
    }
  };

  const handleFinishRecording = () => {
    Keyboard?.dismiss?.();
    stopFollowUp();
    void sdk.stopVoiceListening();
  };

  const handleStopOrCancel = async () => {
    Keyboard?.dismiss?.();
    stopFollowUp();
    setPausedAutoListen(true);
    setPartialTranscript('');
    setTransferPreview(null);
    clearPendingReview();
    await ttsProvider.stop().catch(() => {});
    await sdk.cancelCurrentInteraction();
  };

  const handleOrbPress = () => {
    Keyboard?.dismiss?.();
    if (isListening) {
      handleFinishRecording();
      return;
    }
    if (isSpeaking) {
      stopFollowUp();
      setPausedAutoListen(true);
      void ttsProvider.stop();
      return;
    }
    void handlePushToTalk();
  };

  const { heading, subtitle } = statusCopyForState(voiceState, speechCapability.mode);
  const badgeText = lastTurn?.isFallback
    ? 'Offline Fallback Active'
    : speechCapability.mode === 'native_streaming'
      ? 'Native Android Voice Ready'
      : speechCapability.mode === 'audio_recording'
        ? 'Expo Go Audio + Cloud STT'
        : 'Text Mode';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]}>
      <View style={styles.toolbar}>
        <Pressable
          onPress={async () => {
            stopFollowUp();
            await sdk.suspendVoiceInteraction();
            router.back();
          }}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Close assistant"
          style={styles.closeBtn}
        >
          <X size={21} color={palette.ink} />
          <Text style={[styles.closeText, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>Close</Text>
        </Pressable>

        <View style={[styles.pill, { backgroundColor: palette.demoBadgeBg }]}>
          <Text style={[styles.pillText, { color: palette.demoBadgeText, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
            {badgeText}
          </Text>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        <View style={styles.headerBlock}>
          <Text
            accessibilityRole="header"
            style={[styles.h1, { color: palette.ink, fontSize: sizes.h1, fontFamily: TYPOGRAPHY.uiBold }]}
          >
            {heading}
          </Text>
          <Text style={[styles.sub, { color: palette.muted, fontSize: sizes.sub, fontFamily: TYPOGRAPHY.uiRegular }]}>
            {subtitle}
          </Text>
        </View>

        <VoiceOrbVisualizer
          state={voiceState}
          amplitude={voiceAmplitude}
          onPress={handleOrbPress}
          disabled={isBusy}
          accessibilityLabel={
            isListening
              ? 'Finish speaking and send voice command'
              : isSpeaking
                ? 'Stop FinSight speaking'
                : 'Tap to talk to FinSight'
          }
          accessibilityHint="Starts or stops microphone capture with spoken and haptic confirmation"
        >
          {isListening ? (
            <Stop size={36} color={palette.onAccent} weight="fill" />
          ) : isSpeaking ? (
            <SpeakerHigh size={36} color={palette.onBrand} weight="fill" />
          ) : (
            <Microphone size={36} color={palette.onBrand} weight="fill" />
          )}
        </VoiceOrbVisualizer>

        {partialTranscript ? (
          <View style={[styles.partialCard, { borderColor: palette.accent, backgroundColor: palette.soft }]} accessibilityLiveRegion="polite">
            <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>Hearing</Text>
            <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiMedium }}>
              “{partialTranscript}”
            </Text>
          </View>
        ) : null}

        {micWarning ? (
          <View style={[styles.noticeBox, { backgroundColor: palette.warningBg }]} accessibilityLiveRegion="polite">
            <Text style={{ color: palette.warningText, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
              {micWarning}
            </Text>
          </View>
        ) : null}

        {/* Multi-turn conversation log */}
        {history.length > 0 ? (
          <View style={styles.historyList}>
            {history.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.bubble,
                  item.role === 'user'
                    ? [styles.userBubble, { backgroundColor: palette.brand }]
                    : [styles.assistantBubble, { backgroundColor: palette.soft, borderColor: palette.line }],
                ]}
              >
                <Text
                  style={{
                    color: item.role === 'user' ? palette.onBrand : palette.muted,
                    fontSize: 11,
                    fontFamily: TYPOGRAPHY.uiSemiBold,
                  }}
                >
                  {item.role === 'user' ? 'You' : item.meta ?? 'FinSight'}
                </Text>
                <Text
                  style={{
                    color: item.role === 'user' ? palette.onBrand : palette.ink,
                    fontSize: sizes.body,
                    lineHeight: sizes.body + 7,
                    fontFamily: TYPOGRAPHY.uiMedium,
                  }}
                >
                  {item.text}
                </Text>
              </View>
            ))}
          </View>
        ) : lastTurn ? (
          <View style={[styles.bubble, styles.assistantBubble, { backgroundColor: palette.soft, borderColor: palette.line }]}>
            <Text style={{ color: palette.muted, fontSize: 11, fontFamily: TYPOGRAPHY.uiSemiBold }}>
              FinSight · {lastTurn.providerLabel} ({lastTurn.latencyMs}ms)
            </Text>
            <Text style={{ color: palette.ink, fontSize: sizes.body + 1, lineHeight: sizes.body + 8, fontFamily: TYPOGRAPHY.uiMedium }}>
              {lastTurn.replyText}
            </Text>
          </View>
        ) : (
          <View style={[styles.bubble, styles.assistantBubble, { backgroundColor: palette.soft, borderColor: palette.line }]}>
            <Text style={{ color: palette.muted, fontSize: sizes.body, lineHeight: sizes.body + 7, fontFamily: TYPOGRAPHY.uiRegular }}>
              Speak or type in Nigerian English or Pidgin — e.g. “How much remain for my account?”, “Abeg send two thousand give David”, or “Open savings”.
            </Text>
          </View>
        )}

        {/* Ambiguous beneficiary picker */}
        {lastTurn?.clarificationOptions && lastTurn.clarificationOptions.length > 0 ? (
          <View style={styles.clarifyList}>
            {lastTurn.clarificationOptions.map((ben) => (
              <AccessibleButton
                key={ben.id}
                label={`${ben.name} (${ben.bankName})`}
                variant="secondary"
                onPress={() => handleRunCommand(ben.name)}
              />
            ))}
          </View>
        ) : null}

        {/* Transfer preview card */}
        {currentPreview ? (
          <View style={[styles.previewCard, { backgroundColor: palette.soft, borderColor: palette.brand }]}>
            <Text style={[styles.previewName, { color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }]}>
              {currentPreview.recipientName}
            </Text>
            <Text style={{ color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }}>
              {currentPreview.recipientBankName} · {currentPreview.recipientAccountNumber}
            </Text>
            <Text style={[styles.previewAmount, { color: palette.ink, fontFamily: TYPOGRAPHY.numericBold }]}>
              {formatNaira(currentPreview.amountKobo)} (+ {formatNaira(currentPreview.feeKobo)} fee)
            </Text>
            <View style={styles.previewActions}>
              <AccessibleButton label="Review transfer & authenticate" onPress={() => router.push('/transfer/review')} />
              <AccessibleButton
                label="Edit details manually"
                variant="secondary"
                onPress={async () => {
                  await bankingSimulator.invalidateConfirmation(currentPreview.confirmationSessionId);
                  clearPendingReview();
                  router.push('/transfer/banks');
                }}
              />
            </View>
          </View>
        ) : null}

        {/* Sample phrases when idle */}
        {!currentPreview && history.length === 0 ? (
          <View style={styles.suggestions}>
            <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>
              Tap a phrase to test without speaking:
            </Text>
            {SAMPLE_PHRASES.map((sample) => (
              <Pressable
                key={sample}
                onPress={() => handleRunCommand(sample)}
                accessible
                accessibilityRole="button"
                accessibilityLabel={`Sample phrase: ${sample}`}
                style={[styles.suggestionRow, { borderBottomColor: palette.line }]}
              >
                <Text style={{ color: palette.ink, fontSize: 15, fontFamily: TYPOGRAPHY.uiMedium }}>“{sample}”</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* Optional text composer */}
        {textMode ? (
          <View style={styles.textComposer}>
            <TextInput
              value={inputText}
              onChangeText={setInputText}
              placeholder="Type your request (e.g. Send 2000 to David)"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Type request to FinSight"
              onSubmitEditing={async () => {
                const msg = inputText.trim();
                if (!msg) return;
                setInputText('');
                await handleRunCommand(msg);
              }}
              returnKeyType="send"
              style={[
                styles.textInput,
                { color: palette.ink, borderColor: palette.line, fontFamily: TYPOGRAPHY.uiRegular },
              ]}
            />
            <AccessibleButton
              label="Send message"
              onPress={async () => {
                const msg = inputText.trim();
                if (!msg) return;
                setInputText('');
                await handleRunCommand(msg);
              }}
            />
          </View>
        ) : null}

        {/* Primary voice & action bar */}
        <View style={styles.bottomActions}>
          {isListening ? (
            <AccessibleButton
              label="Finish & send"
              variant="accent"
              leftIcon={<Stop size={20} color={palette.onAccent} weight="fill" />}
              onPress={handleFinishRecording}
            />
          ) : isSpeaking ? (
            <AccessibleButton
              label="Stop speaking"
              variant="accent"
              leftIcon={<Stop size={20} color={palette.onAccent} weight="fill" />}
              onPress={handleStopOrCancel}
            />
          ) : (
            <AccessibleButton
              label={
                isBusy
                  ? voiceState === 'transcribing'
                    ? 'Transcribing speech…'
                    : 'Processing request…'
                  : 'Start voice conversation'
              }
              leftIcon={<Microphone size={20} color={palette.onBrand} weight="fill" />}
              disabled={isBusy || !isSpeechCaptureAvailable}
              onPress={handlePushToTalk}
            />
          )}

          <View style={styles.rowBtns}>
            <View style={styles.half}>
              <AccessibleButton
                label={textMode ? 'Hide text box' : 'Type instead'}
                variant="secondary"
                leftIcon={<KeyboardIcon size={18} color={palette.ink} />}
                onPress={() => setTextMode((prev) => !prev)}
              />
            </View>
            <View style={styles.half}>
              <AccessibleButton
                label="Repeat"
                variant="secondary"
                leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
                onPress={() => handleRunCommand('Abeg repeat wetin you talk')}
              />
            </View>
          </View>

          <View style={[styles.multiTurnRow, { borderColor: palette.line }]}>
            <Text style={{ color: palette.ink, flex: 1, fontSize: 13, fontFamily: TYPOGRAPHY.uiMedium }}>
              Auto-listen after follow-up questions
            </Text>
            <Switch
              value={preferences.autoContinueListening}
              onValueChange={(v) => {
                setPausedAutoListen(false);
                updatePreferences({ autoContinueListening: v });
              }}
              accessibilityLabel="Auto-listen for follow-up questions"
            />
          </View>

          {preferences.autoContinueListening ? (
            <AccessibleButton
              label={pausedAutoListen ? 'Resume auto-listening' : 'Pause auto-listening'}
              variant="secondary"
              onPress={() => {
                if (pausedAutoListen) {
                  setPausedAutoListen(false);
                  void handlePushToTalk();
                } else {
                  stopFollowUp();
                  setPausedAutoListen(true);
                }
              }}
              accessibilityHint="Temporarily pause or resume hands-free follow-up listening"
            />
          ) : null}

          {isListening || isBusy || currentPreview ? (
            <AccessibleButton label="Cancel" variant="ghost" onPress={handleStopOrCancel} />
          ) : null}

          <AccessibleButton
            label="Open Voice Diagnostics"
            variant="ghost"
            onPress={() => {
              stopFollowUp();
              router.push('/voice-diagnostics' as never);
            }}
            accessibilityHint="Inspect live microphone status, permission state, speech provider, and audio fallback self-tests"
          />

          <Text style={[styles.hint, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
            Never speak PINs or passwords. Review every transfer before authenticating.
          </Text>

          {__DEV__ ? (
            <DevVoiceDiagnosticsDrawer
              open={showDiagnostics}
              onToggle={() => setShowDiagnostics((v) => !v)}
              capabilityMode={speechCapability.mode}
              providerId={speechCapability.providerId}
              voiceState={voiceState}
              amplitude={voiceAmplitude}
              diagnostics={voiceDiagnostics}
              palette={palette}
            />
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DevVoiceDiagnosticsDrawer({
  open,
  onToggle,
  capabilityMode,
  providerId,
  voiceState,
  amplitude,
  diagnostics,
  palette,
}: {
  open: boolean;
  onToggle: () => void;
  capabilityMode: string;
  providerId: string;
  voiceState: VoiceState;
  amplitude: number;
  diagnostics: VoiceDiagnosticEntry[];
  palette: ReturnType<typeof useFinSight>['palette'];
}) {
  return (
    <View style={[styles.diagBox, { borderColor: palette.line, backgroundColor: palette.soft }]}>
      <Pressable onPress={onToggle} style={styles.diagToggle}>
        <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          {open ? 'Hide voice diagnostics (DEV)' : 'Show voice diagnostics (DEV)'}
        </Text>
      </Pressable>
      {open ? (
        <View style={styles.diagBody}>
          <Text style={{ color: palette.ink, fontSize: 11, fontFamily: TYPOGRAPHY.numericRegular }}>
            provider={providerId} ({capabilityMode}) · state={voiceState} · amp={amplitude.toFixed(2)}
          </Text>
          {diagnostics.slice(-8).map((d, i) => (
            <Text key={`${d.timestampIso}-${i}`} style={{ color: palette.muted, fontSize: 11, fontFamily: TYPOGRAPHY.uiRegular }}>
              {d.timestampIso.slice(11, 23)} [{d.state}] {d.event ?? ''} {d.latencyMs !== undefined ? `(${d.latencyMs}ms)` : ''} {d.detail ?? ''}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
  },
  closeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: TOUCH_TARGETS.minControlHeight,
  },
  closeText: { fontSize: 15 },
  pill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  pillText: { fontSize: 11 },
  content: {
    flexGrow: 1,
    paddingHorizontal: SPACING.lg,
    paddingBottom: 24,
    gap: 12,
  },
  headerBlock: { gap: 4 },
  h1: { letterSpacing: -0.9, lineHeight: 34 },
  sub: { fontSize: 13 },
  partialCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    gap: 2,
  },
  noticeBox: { padding: 12, borderRadius: 10 },
  historyList: { gap: 8 },
  bubble: {
    padding: 12,
    borderRadius: 12,
    gap: 4,
  },
  userBubble: { alignSelf: 'flex-end', maxWidth: '88%' },
  assistantBubble: { alignSelf: 'stretch', borderWidth: 1 },
  clarifyList: { gap: 8 },
  previewCard: { padding: 16, borderRadius: 12, borderWidth: 1, gap: 6 },
  previewName: { fontSize: 18 },
  previewAmount: { fontSize: 26, marginVertical: 4 },
  previewActions: { gap: 8, marginTop: 4 },
  suggestions: { gap: 4 },
  suggestionRow: {
    minHeight: TOUCH_TARGETS.minControlHeight,
    justifyContent: 'center',
    borderBottomWidth: 1,
  },
  textComposer: { gap: 10 },
  textInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 52,
    fontSize: 16,
  },
  bottomActions: { marginTop: 'auto', gap: 10 },
  rowBtns: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  multiTurnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
  },
  hint: { fontSize: 12, textAlign: 'center' },
  diagBox: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  diagToggle: { minHeight: 36, justifyContent: 'center' },
  diagBody: { gap: 3, paddingBottom: 6 },
});
