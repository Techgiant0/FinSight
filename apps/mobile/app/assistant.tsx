import React, { useCallback, useRef, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import type { AssistantTurnResult } from '@finsight/accessibility-core';
import { Keyboard as KeyboardIcon, Microphone, SpeakerHigh, Stop, X } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { formatNaira, koboToNairaString } from '@finsight/shared-types';
import { bankingSimulator, ttsProvider } from '../src/lib/bankingClient.ts';
import { useAppStore } from '../src/store/useAppStore.ts';

export default function AssistantScreen() {
  const router = useRouter();
  const {
    sdk,
    palette,
    preferences,
    voiceState,
    lastTurn: lastTypedTurn,
    pendingReview,
    clearPendingReview,
    isScreenReaderActive,
    isNativeSpeechAvailable,
    updatePreferences,
    sendUtterance,
  } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const [textMode, setTextMode] = useState(!isNativeSpeechAvailable);
  const [inputText, setInputText] = useState('');
  const [partialTranscript, setPartialTranscript] = useState('');
  const [micWarning, setMicWarning] = useState('');
  const [voiceTurn, setVoiceTurn] = useState<{ sdk: typeof sdk; result: AssistantTurnResult } | null>(null);
  const lastTurn = voiceTurn?.sdk === sdk ? voiceTurn.result : lastTypedTurn;
  const currentPreview = lastTurn?.preview?.confirmationSessionId === pendingReview?.confirmationSessionId
    ? pendingReview
    : null;
  const activeRef = useRef(false);
  const cancelledRef = useRef(false);
  const followUpTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopFollowUp = useCallback(() => {
    cancelledRef.current = true;
    clearTimeout(followUpTimer.current);
  }, []);

  useFocusEffect(useCallback(() => {
    activeRef.current = AppState.currentState === null || AppState.currentState === "active";
    const suspend = () => {
      activeRef.current = false;
      stopFollowUp();
      void sdk.suspendVoiceInteraction();
    };
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") activeRef.current = true;
      else suspend();
    });
    return () => {
      subscription.remove();
      suspend();
    };
  }, [sdk, stopFollowUp]));

  const setTransferPreview = useAppStore((s) => s.setTransferPreview);
  const setAmountInput = useAppStore((s) => s.setAmountInput);
  const setAccountNumber = useAppStore((s) => s.setAccountNumber);
  const setResolvedRecipient = useAppStore((s) => s.setResolvedRecipient);

  useScreenContext({
    screenId: 'assistant',
    title: 'FinSight Voice Assistant',
    summary: 'Speak or type any Nigerian English or Pidgin financial request.',
    availableActions: ['Push to talk', 'Type instead', 'Stop speaking', 'Review transfer', 'Cancel'],
    nextStepHint: 'Ask for your balance, send money to a saved or new recipient, or ask about spending.',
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
    const sessionRevision = useAppStore.getState().sessionRevision;
    stopFollowUp();
    await sdk.suspendVoiceInteraction();
    setVoiceTurn(null);
    setMicWarning('');
    const result = await sendUtterance(cmd, true);
    if (result.preview && useAppStore.getState().sessionRevision === sessionRevision) {
      syncPreviewToStore(result.preview);
    }
  };

  const handlePushToTalk = async () => {
    if (!activeRef.current) return;
    stopFollowUp();
    setMicWarning('');
    setPartialTranscript('');
    cancelledRef.current = false;
    if (!isNativeSpeechAvailable) {
      setMicWarning(
        'Live Android microphone recognition requires a custom Dev Build or APK (not available in stock Expo Go). Use the text box or clearly labelled simulated sample phrases below.',
      );
      setTextMode(true);
      return;
    }
    try {
      await sdk.startVoiceListening(
        (partial) => setPartialTranscript(partial),
        async (res) => {
          if (!activeRef.current) return;
          setVoiceTurn({ sdk, result: res });
          setPartialTranscript('');
          if (res.preview) {
            syncPreviewToStore(res.preview);
          }
          if (!res.shouldContinueListening || isScreenReaderActive) return;
          const deadline = Date.now() + 20_000;
          const waitForSpeech = async () => {
            if (cancelledRef.current || !activeRef.current || Date.now() >= deadline) return;
            const speaking = await ttsProvider.isSpeaking();
            if (cancelledRef.current || !activeRef.current) return;
            if (speaking) {
              followUpTimer.current = setTimeout(waitForSpeech, 250);
              return;
            }
            void handlePushToTalk();
          };
          followUpTimer.current = setTimeout(waitForSpeech, 450);
        },
        (error) => {
          if (!activeRef.current) return;
          setPartialTranscript('');
          setMicWarning(error.userMessage);
          setTextMode(true);
        },
      );
    } catch (err) {
      if (!activeRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone recognition unavailable here. Use the text input or simulated sample phrases below.';
      setMicWarning(msg);
      setTextMode(true);
    }
  };

  const headingByState =
    voiceState === 'listening'
      ? 'Listening…'
      : voiceState === 'processing'
        ? 'Processing…'
        : voiceState === 'awaiting_clarification'
          ? 'Please clarify.'
          : voiceState === 'awaiting_confirmation'
            ? 'Let’s review that.'
            : voiceState === 'error'
              ? 'Let’s try another way.'
              : 'Your money.\nYour words.';

  const microphoneControls = (
    <>
    {voiceState === 'listening' ? (
      <AccessibleButton
        label="Stop listening"
        variant="accent"
        leftIcon={<Stop size={20} color={palette.onAccent} weight="fill" />}
        onPress={() => {
          stopFollowUp();
          void sdk.stopVoiceListening();
        }}
      />
    ) : (
      <AccessibleButton
        label={isNativeSpeechAvailable ? 'Start voice conversation' : 'Try live mic (Dev Build required)'}
        leftIcon={<Microphone size={20} color={palette.onBrand} weight="fill" />}
        disabled={voiceState === 'processing'}
        onPress={handlePushToTalk}
      />
    )}
    </>
  );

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

        <View style={styles.badges}>
          <View style={[styles.pill, { backgroundColor: palette.demoBadgeBg }]}>
            <Text style={[styles.pillText, { color: palette.demoBadgeText, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
              {lastTurn?.isFallback
                ? 'Scripted Fallback Active'
                : isNativeSpeechAvailable
                  ? 'Native Voice Ready'
                  : 'Expo Go Text / Sample Mode'}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text
          accessibilityRole="header"
          style={[styles.h1, { color: palette.ink, fontSize: sizes.h1, fontFamily: TYPOGRAPHY.uiBold }]}
        >
          {headingByState}
        </Text>

        <Text style={[styles.sub, { color: palette.muted, fontSize: sizes.sub, fontFamily: TYPOGRAPHY.uiRegular }]}>
          State: {voiceState.replace('_', ' ')} · Push-to-talk (continuous follow-up optional)
        </Text>

        {preferences.interactionMode === 'voice_first' ? microphoneControls : null}

        <View style={[styles.multiTurnRow, { borderColor: palette.line }]}>
          <Text style={{ color: palette.ink, flex: 1, fontSize: 13, fontFamily: TYPOGRAPHY.uiMedium }}>
            Auto-listen on follow-up questions (Dev Build/APK)
          </Text>
          <Switch
            value={preferences.autoContinueListening}
            onValueChange={(v) => updatePreferences({ autoContinueListening: v })}
            accessibilityLabel="Auto-listen for follow-up questions"
          />
        </View>

        {preferences.interactionMode === 'standard' ? (
          <Image
            source={require('../assets/images/finsight-wave.png')}
            style={styles.wave}
            resizeMode="cover"
            accessible={false}
          />
        ) : null}

        {/* Live response & clarification region */}
        <View style={styles.conversationBox} accessibilityLiveRegion={preferences.speakSensitiveInfo && !preferences.assistantSpeechEnabled ? "polite" : "none"}>
          {partialTranscript ? (
            <Text style={[styles.transcript, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>
              “{partialTranscript}”
            </Text>
          ) : null}
          {lastTurn ? (
            <>
              <Text style={[styles.speakerLabel, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
                FinSight · {lastTurn.providerLabel} ({lastTurn.latencyMs}ms)
              </Text>
              <Text style={[styles.replyText, { color: palette.ink, fontSize: sizes.body + 2, fontFamily: TYPOGRAPHY.uiMedium }]}>
                {lastTurn.replyText}
              </Text>
            </>
          ) : (
            <Text style={[styles.replyText, { color: palette.muted, fontSize: sizes.body, fontFamily: TYPOGRAPHY.uiRegular }]}>
              Try Nigerian English or Pidgin — e.g. “How much remain for my account?”, “Abeg send two thousand give David”, or “How much have I saved?”.
            </Text>
          )}
        </View>

        {micWarning ? (
          <View style={[styles.noticeBox, { backgroundColor: palette.warningBg }]} accessibilityLiveRegion="polite">
            <Text style={{ color: palette.warningText, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
              {micWarning}
            </Text>
          </View>
        ) : null}

        {/* Ambiguous Beneficiary Picker */}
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

        {/* Preview Card */}
        {currentPreview ? (
          <View style={[styles.previewCard, { backgroundColor: palette.soft }]}>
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
                onPress={() => router.push('/transfer/review')}
              />
              <AccessibleButton
                label="Change to ₦15,000"
                variant="secondary"
                onPress={() => handleRunCommand('No be five thousand, na fifteen thousand')}
              />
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

        {/* Clearly labelled simulated sample phrases */}
        {!currentPreview ? (
          <View style={styles.suggestions}>
            <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>
              Simulated sample phrases (tap to test without speaking):
            </Text>
            {[
              'How much remain for my account?',
              'Abeg send two thousand give David',
              'Send 5000 to Bola',
              'Wetin be my last transaction?',
              'How much have I saved?',
            ].map((sample) => (
              <Pressable
                key={sample}
                onPress={() => handleRunCommand(sample)}
                accessible
                accessibilityRole="button"
                accessibilityLabel={`Simulated phrase: ${sample}`}
                style={[styles.suggestionRow, { borderBottomColor: palette.line }]}
              >
                <Text style={{ color: palette.ink, fontSize: 15, fontFamily: TYPOGRAPHY.uiMedium }}>
                  “{sample}”
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {textMode ? (
          <View style={styles.textComposer}>
            <TextInput
              value={inputText}
              onChangeText={setInputText}
              placeholder="Type your request (e.g. Kuda 0678912345 or What can I do here?)"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Type request to FinSight"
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

        <View style={styles.bottomActions}>
          {preferences.interactionMode !== 'voice_first' ? microphoneControls : null}

          <View style={styles.rowBtns}>
            <View style={styles.half}>
              <AccessibleButton
                label={textMode ? 'Hide text box' : 'Type instead'}
                variant="secondary"
                leftIcon={<KeyboardIcon size={18} color={palette.ink} />}
                onPress={() => setTextMode(!textMode)}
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

          <AccessibleButton
            label="Cancel / Stop speaking"
            variant="ghost"
            onPress={async () => {
              stopFollowUp();
              clearPendingReview();
              setTransferPreview(null);
              await sdk.cancelCurrentInteraction();
            }}
          />

          <Text style={[styles.hint, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
            AI can misunderstand. Never speak PINs or passwords; review every transfer before authenticating.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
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
  badges: { flexDirection: 'row', gap: 8 },
  pill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  pillText: { fontSize: 11 },
  content: {
    flexGrow: 1,
    paddingHorizontal: SPACING.lg,
    paddingBottom: 20,
    gap: 10,
  },
  h1: { letterSpacing: -1.1, lineHeight: 34 },
  sub: { fontSize: 13 },
  multiTurnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
  },
  wave: { width: '100%', height: 95, borderRadius: 12 },
  conversationBox: { gap: 4, paddingVertical: 4 },
  speakerLabel: { fontSize: 12 },
  transcript: { fontSize: 17 },
  replyText: { lineHeight: 25 },
  noticeBox: { padding: 12, borderRadius: 10 },
  clarifyList: { gap: 8 },
  previewCard: { padding: 16, borderRadius: 12, gap: 6 },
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
  hint: { fontSize: 12, textAlign: 'center' },
});
