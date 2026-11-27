import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Keyboard as KeyboardIcon, Microphone, SpeakerHigh, Stop, X } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { formatNaira } from '@finsight/shared-types';
import { bankingSimulator } from '../src/lib/bankingClient.ts';
import { useAppStore } from '../src/store/useAppStore.ts';

export default function AssistantScreen() {
  const router = useRouter();
  const { sdk, palette, preferences, voiceState, lastTurn, sendUtterance } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const [textMode, setTextMode] = useState(false);
  const [inputText, setInputText] = useState('');
  const [partialTranscript, setPartialTranscript] = useState('');
  const [micWarning, setMicWarning] = useState('');

  const setTransferPreview = useAppStore((s) => s.setTransferPreview);
  const setAmountInput = useAppStore((s) => s.setAmountInput);
  const setAccountNumber = useAppStore((s) => s.setAccountNumber);
  const setResolvedRecipient = useAppStore((s) => s.setResolvedRecipient);

  useScreenContext({
    screenId: 'assistant',
    title: 'FinSight Voice Assistant',
    summary: 'Speak or type any Nigerian English or Pidgin financial request.',
    availableActions: ['Push to talk', 'Type instead', 'Stop speaking', 'Review transfer'],
  });

  const handleRunCommand = async (cmd: string) => {
    setMicWarning('');
    const result = await sendUtterance(cmd, true);
    if (result.preview) {
      setAccountNumber(result.preview.recipientAccountNumber);
      setAmountInput(String(result.preview.amountKobo / 100));
      setResolvedRecipient({
        accountNumber: result.preview.recipientAccountNumber,
        bankCode: result.preview.recipientBankCode,
        bankName: result.preview.recipientBankName,
        accountName: result.preview.recipientName,
        isKnownBeneficiary: true,
      });
      // Set preview AFTER updating account/amount so draft setters do not clear it
      setTransferPreview(result.preview);
    }
  };

  const handlePushToTalk = async () => {
    setMicWarning('');
    setPartialTranscript('');
    try {
      await sdk.startVoiceListening(
        (partial) => setPartialTranscript(partial),
        async (res) => {
          setPartialTranscript('');
          if (res.preview) {
            setTransferPreview(res.preview);
          }
        },
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone recognition unavailable here. Use the text input or quick voice samples below.';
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

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]}>
      <View style={styles.toolbar}>
        <Pressable
          onPress={async () => {
            await sdk.stopSpeaking();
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
              {lastTurn?.isFallback ? 'Scripted Fallback Active' : 'AI assistant · Demo'}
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
          Voice state: {voiceState.replace('_', ' ')} · Push-to-talk only (no background recording)
        </Text>

        <Image
          source={require('../assets/images/finsight-wave.png')}
          style={styles.wave}
          resizeMode="cover"
          accessible={false}
        />

        {/* Live response & clarification region */}
        <View style={styles.conversationBox} accessibilityLiveRegion="polite">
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
              <Text style={[styles.replyText, { color: palette.ink, fontSize: sizes.body + 3, fontFamily: TYPOGRAPHY.uiMedium }]}>
                {lastTurn.replyText}
              </Text>
            </>
          ) : (
            <Text style={[styles.replyText, { color: palette.muted, fontSize: sizes.body, fontFamily: TYPOGRAPHY.uiRegular }]}>
              Try asking in Nigerian English or Pidgin — e.g. “How much remain for my account?” or “Send five K to David”.
            </Text>
          )}
        </View>

        {micWarning ? (
          <View style={[styles.noticeBox, { backgroundColor: palette.warningBg }]}>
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
        {lastTurn?.preview ? (
          <View style={[styles.previewCard, { backgroundColor: palette.soft }]}>
            <Text style={[styles.previewName, { color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }]}>
              {lastTurn.preview.recipientName}
            </Text>
            <Text style={{ color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }}>
              {lastTurn.preview.recipientBankName} · {lastTurn.preview.recipientAccountNumber}
            </Text>
            <Text style={[styles.previewAmount, { color: palette.ink, fontFamily: TYPOGRAPHY.numericBold }]}>
              {formatNaira(lastTurn.preview.amountKobo)} (+ ₦10.00 fee)
            </Text>
            <View style={styles.previewActions}>
              <AccessibleButton
                label="Review transfer"
                onPress={() => router.push('/transfer/review')}
              />
              <AccessibleButton
                label="Edit details"
                variant="secondary"
                onPress={async () => {
                  await bankingSimulator.invalidateConfirmation(lastTurn.preview!.confirmationSessionId);
                  router.push('/transfer/banks');
                }}
              />
            </View>
          </View>
        ) : null}

        {/* Quick suggestions (also great for instant live demo / offline fallback) */}
        {!lastTurn?.preview && !textMode ? (
          <View style={styles.suggestions}>
            {[
              'How much remain for my account?',
              'Send five K to David',
              'How much I don spend this week?',
              'What can I do here?',
            ].map((sample) => (
              <Pressable
                key={sample}
                onPress={() => handleRunCommand(sample)}
                accessible
                accessibilityRole="button"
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
              placeholder="Type your request (e.g. Send 2500 to Amina)"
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
          {voiceState === 'listening' ? (
            <AccessibleButton
              label="Stop listening"
              variant="accent"
              leftIcon={<Stop size={20} color={palette.onAccent} weight="fill" />}
              onPress={() => sdk.stopVoiceListening()}
            />
          ) : (
            <AccessibleButton
              label="Push to talk"
              leftIcon={<Microphone size={20} color={palette.onBrand} weight="fill" />}
              onPress={handlePushToTalk}
            />
          )}

          <View style={styles.rowBtns}>
            <View style={styles.half}>
              <AccessibleButton
                label={textMode ? 'Voice mode' : 'Type instead'}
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
                onPress={() => handleRunCommand('Repeat that')}
              />
            </View>
          </View>

          <Text style={[styles.hint, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
            AI can misunderstand. Always review transfer details before entering your PIN.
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
    gap: 12,
  },
  h1: { letterSpacing: -1.1, lineHeight: 34 },
  sub: { fontSize: 13 },
  wave: { width: '100%', height: 110, borderRadius: 12 },
  conversationBox: { gap: 4, paddingVertical: 4 },
  speakerLabel: { fontSize: 12 },
  transcript: { fontSize: 17 },
  replyText: { lineHeight: 26 },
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

