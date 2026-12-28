import { useScreenContext } from '../src/lib/useFocusedScreen.ts';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import type { AssistantTurnResult } from '@finsight/accessibility-core';
import {
  ArrowsClockwise,
  Keyboard as KeyboardIcon,
  Microphone,
  MicrophoneSlash,
  PhoneDisconnect,
  SpeakerHigh,
  Waveform,
  X,
} from 'phosphor-react-native';
import {
  AccessibleButton,
  VoiceOrbVisualizer,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { formatNaira, koboToNairaString } from '@finsight/shared-types';
import { ACTIVE_LISTENING_STATES, type VoiceDiagnosticEntry, type VoiceState } from '@finsight/voice-engine';
import { NIGERIAN_BANKS } from '@finsight/banking-simulator';
import { bankingSimulator } from '../src/lib/bankingClient.ts';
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

function statusCopyForState(
  state: VoiceState,
  mode: 'native_streaming' | 'audio_recording' | 'unavailable',
  isMuted: boolean,
): {
  heading: string;
  subtitle: string;
} {
  if (isMuted || state === 'paused') {
    return {
      heading: 'Microphone muted.',
      subtitle: 'Tap Unmute microphone whenever you are ready to continue talking.',
    };
  }
  switch (state) {
    case 'awaiting_follow_up':
    case 'connecting':
    case 'initializing':
    case 'requesting_permission':
      return { heading: 'Connecting…', subtitle: 'Getting your microphone ready.' };
    case 'listening':
      return {
        heading: 'Listening…',
        subtitle: 'Speak naturally. You can pause briefly between phrases.',
      };
    case 'speech_detected':
      return { heading: 'Hearing you…', subtitle: 'Keep speaking naturally.' };
    case 'transcribing':
    case 'processing':
      return { heading: 'Thinking…', subtitle: 'Understanding your request safely.' };
    case 'speaking':
      return { heading: 'Speaking…', subtitle: 'Tap the speaker to interrupt and speak.' };
    case 'interrupted':
      return { heading: 'Getting ready…', subtitle: 'Wait for the microphone to start.' };
    case 'recovering':
      return { heading: 'Reconnecting…', subtitle: 'Adjusting microphone quietly for you.' };
    case 'awaiting_clarification':
      return { heading: 'Which one?', subtitle: 'Say your choice or tap one below.' };
    case 'awaiting_confirmation':
      return { heading: 'Ready to review.', subtitle: 'Say "continue" or tap Review transfer.' };
    case 'session_ended':
      return { heading: 'Conversation ended.', subtitle: 'Tap Start conversation whenever you need me.' };
    case 'error':
    case 'unavailable':
      return { heading: 'Couldn’t hear clearly.', subtitle: 'Retry the microphone or type your question.' };
    default:
      return {
        heading: 'Your money.\nYour words.',
        subtitle:
          mode === 'audio_recording'
            ? 'Cloud transcription uses your microphone and an internet connection.'
            : mode === 'native_streaming'
              ? 'Tap Start voice conversation, then wait for Listening.'
              : 'Text conversation ready — microphone unavailable on this device.',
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
    isScreenReaderActive,
    isConversationActive,
    isMuted,
    updatePreferences,
    sendUtterance,
    startConversation,
    muteConversation,
    unmuteConversation,
    interruptConversation,
    endConversation,
  } = useFinSight();

  const sizes = getScaledFontSizes(preferences);
  const [textMode, setTextMode] = useState(!isSpeechCaptureAvailable);
  const [inputText, setInputText] = useState('');
  const [partialTranscript, setPartialTranscript] = useState('');
  const [micWarning, setMicWarning] = useState('');
  const [permissionDenied, setPermissionDenied] = useState(false);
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

  const activeRef = useRef(true);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const isListening = ACTIVE_LISTENING_STATES.has(voiceState);
  const isStarting = ['initializing', 'connecting', 'requesting_permission', 'awaiting_follow_up'].includes(voiceState);
  const isBusy = isStarting || voiceState === 'transcribing' || voiceState === 'processing' || voiceState === 'recovering';
  const isSpeaking = voiceState === 'speaking';

  useEffect(() => {
    if (!isListening) setPartialTranscript('');
    if (isListening || isStarting) setMicWarning('');
  }, [isListening, isStarting]);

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
        items: [...(prev.sdk === sdk ? prev.items : []), ...nextEntries].slice(-24),
      }));
    },
    [sdk],
  );

  useEffect(() => {
    if (!isSpeechCaptureAvailable) setTextMode(true);
  }, [isSpeechCaptureAvailable]);

  useFocusEffect(
    useCallback(() => {
      activeRef.current = true;
      return () => {
        activeRef.current = false;
        void sdk.suspendVoiceInteraction();
      };
    }, [sdk]),
  );

  const setTransferPreview = useAppStore((s) => s.setTransferPreview);
  const setAmountInput = useAppStore((s) => s.setAmountInput);
  const setAccountNumber = useAppStore((s) => s.setAccountNumber);
  const setResolvedRecipient = useAppStore((s) => s.setResolvedRecipient);

  useScreenContext({
    screenId: 'assistant',
    title: 'FinSight Voice Assistant',
    summary: 'Speak naturally in Nigerian English or Pidgin. FinSight listens continuously across turns until you mute or end the conversation.',
    availableActions: [
      'Start conversation',
      'Mute or unmute microphone',
      'End conversation',
      'Switch to text',
      'Repeat last response',
    ],
    nextStepHint: isConversationActive
      ? isMuted
        ? 'Microphone is muted. Tap Unmute microphone or Switch to text.'
        : 'Speak naturally — I will listen, reply, and stay ready for your next question.'
      : 'Select Start voice conversation or type your question.',
  });

  const syncPreviewToStore = (preview: NonNullable<typeof lastTurn>['preview']) => {
    if (!preview) return;
    const bank = NIGERIAN_BANKS.find(b => b.code === preview.recipientBankCode);
    if (bank) useAppStore.getState().setSelectedBank(bank);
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

  // Typed requests NEVER unexpectedly activate the microphone
  const handleRunTypedCommand = async (cmd: string, speak = false) => {
    Keyboard?.dismiss?.();
    const sessionRevision = useAppStore.getState().sessionRevision;
    if (isConversationActive && !isMuted) {
      await muteConversation();
    } else {
      await sdk.stopSpeaking();
    }
    setVoiceTurn(null);
    setMicWarning('');
    setPermissionDenied(false);
    const result = await sendUtterance(cmd, speak);
    if (!activeRef.current || useAppStore.getState().sessionRevision !== sessionRevision) return;
    appendTurnToHistory(cmd, result);
    if (result.preview && useAppStore.getState().sessionRevision === sessionRevision) {
      syncPreviewToStore(result.preview);
    }
  };

  const handleStartVoiceSession = async () => {
    Keyboard?.dismiss?.();
    if (!activeRef.current || isBusy) return;
    setMicWarning('');
    setPermissionDenied(false);
    setPartialTranscript('');
    setTextMode(false);

    if (!isSpeechCaptureAvailable) {
      setMicWarning('Voice capture is unavailable on this device. Type your request or tap a sample phrase below.');
      setTextMode(true);
      return;
    }

    await startConversation({
      source: 'assistant_studio',
      onPartial: (partial) => {
        if (activeRef.current) setPartialTranscript(partial);
      },
      onRecoveryNote: () => {
        if (!activeRef.current) return;
        setPartialTranscript('');
        setMicWarning('');
      },
      onTurn: (res) => {
        if (!activeRef.current) return;
        setMicWarning('');
        setPartialTranscript('');
        setVoiceTurn({ sdk, result: res });
        appendTurnToHistory(res.transcript, res);
        if (res.preview) syncPreviewToStore(res.preview);
      },
      onError: (error) => {
        if (!activeRef.current) return;
        setPartialTranscript('');
        const msg = error.message || 'Microphone paused. Tap Unmute or Type below.';
        const userMsg = (error as { userMessage?: string }).userMessage ?? msg;
        setMicWarning(userMsg);
        if ((error as { code?: string }).code === 'SPEECH_PERMISSION_DENIED') {
          setPermissionDenied(true);
        }
      },
    });
  };

  const handleOrbPress = () => {
    Keyboard?.dismiss?.();
    if (isSpeaking) {
      void interruptConversation();
      return;
    }
    if (isListening) {
      void sdk.stopVoiceListening();
      return;
    }
    if (isConversationActive && isMuted) {
      setMicWarning('');
      setPermissionDenied(false);
      void unmuteConversation();
      return;
    }
    void handleStartVoiceSession();
  };

  const { heading, subtitle } = statusCopyForState(voiceState, speechCapability.mode, isMuted);
  const badgeText = lastTurn?.isFallback
    ? 'Offline Core Active'
    : isMuted
      ? 'Muted'
      : isConversationActive
        ? speechCapability.mode === 'native_streaming'
          ? 'Live Native Voice'
          : 'Live Cloud Voice'
        : speechCapability.mode === 'native_streaming'
          ? Platform.OS === 'android' ? 'Android voice' : 'Device voice'
          : speechCapability.mode === 'audio_recording'
            ? 'Cloud transcription'
            : 'Text Mode';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]}>
      <View style={styles.toolbar}>
        <Pressable
          onPress={async () => {
            await endConversation();
            router.back();
          }}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Close assistant"
          accessibilityHint="Ends the voice session and returns to the previous screen"
          style={styles.closeBtn}
        >
          <X size={21} color={palette.ink} />
          <Text style={[styles.closeText, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>Close</Text>
        </Pressable>

        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.pill,
            {
              backgroundColor: isConversationActive && !isMuted ? palette.brand : palette.demoBadgeBg,
            },
          ]}
        >
          <Text
            style={[
              styles.pillText,
              {
                color: isConversationActive && !isMuted ? palette.onBrand : palette.demoBadgeText,
                fontFamily: TYPOGRAPHY.uiSemiBold,
              },
            ]}
          >
            {badgeText}
          </Text>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (history.length && !isScreenReaderActive) scrollRef.current?.scrollToEnd({ animated: !preferences.reducedMotion });
        }}
      >
        <View style={styles.headerBlock}>
          <Text
            accessibilityRole="header"
            style={[styles.h1, { color: palette.ink, fontSize: sizes.h1, fontFamily: TYPOGRAPHY.uiBold }]}
          >
            {heading}
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.sub, { color: palette.muted, fontSize: sizes.sub, fontFamily: TYPOGRAPHY.uiRegular }]}
          >
            {subtitle}
          </Text>
          {preferences.headphoneOnlyAudio ? (
            <Text style={{ color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }}>
              For privacy, connect headphones before listening to financial details.
            </Text>
          ) : null}
        </View>

        {isSpeaking || isListening ? <VoiceOrbVisualizer
          state={isMuted ? 'paused' : voiceState}
          amplitude={voiceAmplitude}
          onPress={handleOrbPress}
          disabled={isBusy}
          accessibilityLabel={
            isSpeaking
              ? 'Interrupt FinSight and speak'
              : isListening
                ? 'Listening — tap to finish current sentence now'
                : isMuted
                  ? 'Unmute microphone and continue conversation'
                  : 'Start voice conversation'
          }
          accessibilityHint={
            isConversationActive
              ? 'Controls your hands-free voice session'
              : 'Starts continuous voice conversation with spoken and haptic cues'
          }
        >
          {isSpeaking ? (
            <SpeakerHigh size={36} color={palette.onAccent} weight="fill" />
          ) : isMuted ? (
            <MicrophoneSlash size={34} color={palette.muted} weight="fill" />
          ) : voiceState === 'recovering' ? (
            <ArrowsClockwise size={34} color={palette.onBrand} weight="bold" />
          ) : isListening ? (
            <Waveform size={38} color={palette.onBrand} weight="bold" />
          ) : (
            <Microphone size={36} color={palette.onBrand} weight="fill" />
          )}
        </VoiceOrbVisualizer> : null}

        {isListening && isConversationActive && !isMuted && partialTranscript ? (
          <View
            style={[styles.partialCard, { borderColor: palette.accent, backgroundColor: palette.soft }]}
            accessibilityLiveRegion="none"
          >
            <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>
              Hearing you
            </Text>
            <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiMedium }}>
              “{partialTranscript}”
            </Text>
          </View>
        ) : null}

        {micWarning && !isBusy && !isListening && !isSpeaking ? (
          <View
            style={[styles.noticeBox, { backgroundColor: palette.warningBg, borderColor: palette.line }]}
            accessibilityLiveRegion="assertive"
          >
            <Text style={{ color: palette.warningText, fontSize: 13, fontFamily: TYPOGRAPHY.uiMedium }}>
              {micWarning}
            </Text>
            <View style={styles.noticeActions}>
              {permissionDenied ? (
                <AccessibleButton
                  label="Open Android Settings"
                  variant="ghost"
                  onPress={() => void Linking.openSettings()}
                />
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Conversation transcript */}
        {history.length > 0 ? (
          <View style={styles.historyList} accessibilityLabel="Conversation transcript">
            {history.map((item) => (
              <View
                key={item.id}
                accessible
                accessibilityLabel={`${item.role === 'user' ? 'You said' : 'FinSight replied'}: ${item.text}`}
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
              Ask about your balance, check recent activity or prepare a simulated transfer.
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
                onPress={() => void handleRunTypedCommand(ben.name)}
              />
            ))}
          </View>
        ) : null}

        {/* Transfer preview card (never auto-executes; requires explicit review + PIN screen) */}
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
              <AccessibleButton
                label="Review transfer & authenticate"
                onPress={async () => {
                  await endConversation();
                  router.push('/transfer/review');
                }}
              />
              <AccessibleButton
                label="Edit details manually"
                variant="secondary"
                onPress={async () => {
                  await endConversation();
                  await bankingSimulator.invalidateConfirmation(currentPreview.confirmationSessionId);
                  clearPendingReview();
                  router.push('/transfer/banks');
                }}
              />
            </View>
          </View>
        ) : null}

        {/* Accessible text composer (never triggers microphone unexpectedly) */}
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
                await handleRunTypedCommand(msg);
              }}
              returnKeyType="send"
              style={[
                styles.textInput,
                { color: palette.ink, borderColor: palette.line, fontFamily: TYPOGRAPHY.uiRegular },
              ]}
            />
            <AccessibleButton
              label="Send typed message"
              onPress={async () => {
                const msg = inputText.trim();
                if (!msg) return;
                setInputText('');
                await handleRunTypedCommand(msg);
              }}
            />
          </View>
        ) : null}

        {isSpeechCaptureAvailable && !textMode ? (
          <AccessibleButton
            variant="ghost"
            label={preferences.speakSensitiveInfo ? 'Stop speaking financial details' : 'Allow spoken financial details'}
            accessibilityHint="Controls whether the assistant says amounts, balances and recipient details aloud. Use headphones for privacy."
            onPress={() => updatePreferences({ speakSensitiveInfo: !preferences.speakSensitiveInfo })}
          />
        ) : null}

        {/* Conversational dock */}
        <View style={styles.bottomActions}>
          {isConversationActive ? (
            <View style={styles.rowBtns}>
              <View style={styles.half}>
                <AccessibleButton
                  label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  variant={isMuted ? 'primary' : 'secondary'}
                  leftIcon={
                    isMuted ? (
                      <Microphone size={18} color={palette.onBrand} weight="fill" />
                    ) : (
                      <MicrophoneSlash size={18} color={palette.ink} />
                    )
                  }
                  onPress={() => (isMuted ? void unmuteConversation() : void muteConversation())}
                  accessibilityHint={
                    isMuted
                      ? 'Resumes continuous hands-free listening'
                      : 'Temporarily pauses listening while keeping this conversation open'
                  }
                />
              </View>
              <View style={styles.half}>
                <AccessibleButton
                  label="End conversation"
                  variant="accent"
                  leftIcon={<PhoneDisconnect size={18} color={palette.onAccent} weight="fill" />}
                  onPress={() => void endConversation()}
                  accessibilityHint="Stops listening and closes the active voice conversation"
                />
              </View>
            </View>
          ) : isSpeechCaptureAvailable ? (
            <AccessibleButton
              label={
                isBusy
                  ? 'Thinking…'
                  : voiceState === 'session_ended'
                    ? 'Start new conversation'
                    : micWarning ? 'Retry microphone' : 'Start voice conversation'
              }
              leftIcon={<Microphone size={20} color={palette.onBrand} weight="fill" />}
              disabled={isBusy || !isSpeechCaptureAvailable}
              onPress={() => void handleStartVoiceSession()}
              accessibilityHint="Starts a voice conversation. You can change automatic listening in Voice settings."
            />
          ) : null}

          <View style={styles.rowBtns}>
            {isSpeechCaptureAvailable ? <View style={styles.half}>
              <AccessibleButton
                label={textMode ? 'Hide text input' : 'Switch to text'}
                variant="secondary"
                leftIcon={<KeyboardIcon size={18} color={palette.ink} />}
                onPress={async () => {
                  const next = !textMode;
                  setTextMode(next);
                  if (next && isConversationActive && !isMuted) {
                    await muteConversation();
                  }
                }}
              />
            </View> : null}
            <View style={styles.half}>
              <AccessibleButton
                disabled={!lastTurn}
                label="Repeat last"
                variant="secondary"
                leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
                onPress={() => void handleRunTypedCommand('Repeat what you just said', true)}
              />
            </View>
          </View>

          <Text style={[styles.hint, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
            Keep PINs, verification codes and passwords off the microphone.
          </Text>

        {/* Sample phrases when conversation is empty & idle */}
        {!currentPreview && history.length === 0 && !isConversationActive ? (
          <View style={styles.suggestions}>
            <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>
              Or tap a phrase to try without speaking:
            </Text>
            {SAMPLE_PHRASES.slice(0, 3).map((sample) => (
              <Pressable
                key={sample}
                onPress={() => void handleRunTypedCommand(sample)}
                accessible
                accessibilityRole="button"
                accessibilityLabel={`Try phrase: ${sample}`}
                style={[styles.suggestionRow, { borderBottomColor: palette.line }]}
              >
                <Text style={{ color: palette.ink, fontSize: 15, fontFamily: TYPOGRAPHY.uiMedium }}>“{sample}”</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

          {__DEV__ ? (
            <DevVoiceDiagnosticsDrawer
              open={showDiagnostics}
              onToggle={() => setShowDiagnostics((v) => !v)}
              capabilityMode={speechCapability.mode}
              providerId={speechCapability.providerId}
              voiceState={voiceState}
              amplitude={voiceAmplitude}
              turns={voiceSnapshot.sessionTurnCount}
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
  turns,
  diagnostics,
  palette,
}: {
  open: boolean;
  onToggle: () => void;
  capabilityMode: string;
  providerId: string;
  voiceState: VoiceState;
  amplitude: number;
  turns: number;
  diagnostics: VoiceDiagnosticEntry[];
  palette: ReturnType<typeof useFinSight>['palette'];
}) {
  return (
    <View style={[styles.diagBox, { borderColor: palette.line, backgroundColor: palette.soft }]}>
      <Pressable onPress={onToggle} style={styles.diagToggle}>
        <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          {open ? 'Hide voice telemetry (DEV)' : 'Show voice telemetry (DEV)'}
        </Text>
      </Pressable>
      {open ? (
        <View style={styles.diagBody}>
          <Text style={{ color: palette.ink, fontSize: 11, fontFamily: TYPOGRAPHY.numericRegular }}>
            provider={providerId} ({capabilityMode}) · state={voiceState} · turns={turns} · amp={amplitude.toFixed(2)}
          </Text>
          {diagnostics.slice(0, 8).map((d, i) => (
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
    paddingTop: 18,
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
  noticeBox: { padding: 12, borderRadius: 12, borderWidth: 1, gap: 10 },
  noticeActions: { gap: 8 },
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
  bottomActions: { gap: 10 },
  rowBtns: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  hint: { fontSize: 12, textAlign: 'center' },
  diagBox: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  diagToggle: { minHeight: 36, justifyContent: 'center' },
  diagBody: { gap: 3, paddingBottom: 6 },
});
