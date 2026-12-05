import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { TYPOGRAPHY, TOUCH_TARGETS, getScaledFontSizes } from '@finsight/design-system';
import { ACTIVE_LISTENING_STATES } from '@finsight/voice-engine';
import { useFinSight } from './FinSightProvider.tsx';

export interface PersistentAssistantBarProps {
  onOpenFullAssistant?: () => void;
  onStartAuthForPreview?: () => void;
  compact?: boolean;
}

/**
 * Reusable, host-agnostic persistent assistant bar.
 * Placed AFTER screen content so TalkBack reads Screen Title -> Content -> Assistant Bar.
 * Automatically hides on sensitive authentication/PIN screens (`requiresAuth: true`).
 */
export function PersistentAssistantBar({
  onOpenFullAssistant,
  onStartAuthForPreview,
  compact = false,
}: PersistentAssistantBarProps) {
  const {
    sdk,
    palette,
    preferences,
    voiceState,
    voiceAmplitude,
    lastTurn,
    isSpeechCaptureAvailable,
    screenRequiresAuth,
    sendUtterance,
  } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const [expanded, setExpanded] = useState(preferences.interactionMode === 'voice_first');
  const [typedQuery, setTypedQuery] = useState('');
  const [partialText, setPartialText] = useState('');
  const [micNote, setMicNote] = useState('');
  const mountedRef = useRef(true);
  const ownsMic = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    const stopMic = () => {
      if (!ownsMic.current) return;
      ownsMic.current = false;
      void sdk.suspendVoiceInteraction();
    };
    return () => {
      mountedRef.current = false;
      stopMic();
    };
  }, [sdk]);

  useEffect(() => {
    if (preferences.interactionMode === 'voice_first') {
      setExpanded(true);
    }
  }, [preferences.interactionMode]);

  // Security Section 12 & 15: Never expose voice assistant controls on PIN/password screens
  if (screenRequiresAuth) {
    return null;
  }

  const isCapturing = ACTIVE_LISTENING_STATES.has(voiceState);
  const isTranscribingOrProcessing = voiceState === 'transcribing' || voiceState === 'processing';

  const handleVoicePress = async () => {
    Keyboard?.dismiss?.();
    setMicNote('');
    setPartialText('');

    if (voiceState === 'speaking') {
      await sdk.stopSpeaking();
      return;
    }

    if (ownsMic.current || isCapturing) {
      ownsMic.current = false;
      await sdk.stopVoiceListening();
      return;
    }

    if (onOpenFullAssistant) {
      // Trigger immediate haptic feedback before opening studio
      void sdk.coordinator.triggerHaptic('listening_start');
      onOpenFullAssistant();
      return;
    }

    if (!isSpeechCaptureAvailable) {
      setExpanded(true);
      setMicNote('Voice recognition is currently unavailable. Type your request below or tap Help.');
      return;
    }

    ownsMic.current = true;
    setExpanded(true);
    try {
      await sdk.startVoiceListening(
        (partial) => {
          if (mountedRef.current) setPartialText(partial);
        },
        () => {
          ownsMic.current = false;
          if (mountedRef.current) setPartialText('');
        },
        (err) => {
          ownsMic.current = false;
          if (mountedRef.current) {
            setPartialText('');
            setExpanded(true);
            setMicNote(err.userMessage);
          }
        },
        'persistent_bar',
      );
    } catch (err) {
      ownsMic.current = false;
      if (!mountedRef.current) return;
      setExpanded(true);
      setMicNote(err instanceof Error ? err.message : 'Microphone unavailable. Type your request below.');
    }
  };

  const handleQuickSubmit = async (query: string) => {
    setMicNote('');
    setExpanded(true);
    await sendUtterance(query, true);
  };

  const isLowVision = preferences.interactionMode === 'low_vision';
  const isVoiceFirst = preferences.interactionMode === 'voice_first';

  const primaryLabel =
    voiceState === 'connecting' || voiceState === 'initializing' || voiceState === 'requesting_permission'
      ? 'Connecting mic…'
      : voiceState === 'listening'
        ? "Listening… Tap when done"
        : voiceState === 'speech_detected'
          ? 'Hearing you…'
          : voiceState === 'transcribing'
            ? 'Understanding…'
            : voiceState === 'processing' || voiceState === 'recovering'
              ? 'Thinking…'
              : voiceState === 'speaking'
                ? 'Speaking… Tap to interrupt'
                : voiceState === 'paused'
                  ? 'Muted · Tap to resume'
                  : isVoiceFirst
                    ? 'Talk to FinSight'
                    : isLowVision
                      ? 'Talk / Ask'
                      : 'Talk to FinSight';

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.soft,
          borderTopColor: palette.line,
          borderTopWidth: palette.highContrast ? 2 : 1,
        },
      ]}
      accessibilityLabel="Contextual accessibility assistant bar"
    >
      <View style={styles.topRow}>
        <Pressable
          onPress={handleVoicePress}
          disabled={isTranscribingOrProcessing}
          accessible
          accessibilityRole="button"
          accessibilityLabel={
            isCapturing
              ? 'Stop listening and send speech'
              : isSpeechCaptureAvailable
                ? onOpenFullAssistant
                  ? 'Talk to FinSight voice assistant'
                  : 'Speak to assistant'
                : 'Open voice or text assistant'
          }
          accessibilityHint="Ask where you are, check balance, navigate, or start a transfer"
          style={[
            styles.primaryMicBtn,
            {
              backgroundColor: isCapturing
                ? palette.accent
                : voiceState === 'speaking'
                  ? palette.errorText
                  : palette.brand,
              minHeight: isLowVision || isVoiceFirst ? 56 : TOUCH_TARGETS.minControlHeight,
              opacity: isTranscribingOrProcessing ? 0.7 : 1,
            },
          ]}
        >
          <Text
            style={{
              color: isCapturing ? palette.onAccent : palette.onBrand,
              fontFamily: TYPOGRAPHY.uiBold,
              fontSize: sizes.label,
            }}
          >
            {primaryLabel}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleQuickSubmit('What can I do here?')}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Help on this screen"
          accessibilityHint="Reads available actions on the current screen"
          style={[
            styles.secondaryActionBtn,
            {
              borderColor: palette.line,
              borderWidth: palette.highContrast ? 2 : 1,
              minHeight: isLowVision || isVoiceFirst ? 56 : TOUCH_TARGETS.minControlHeight,
            },
          ]}
        >
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold, fontSize: sizes.caption + 1 }}>
            Help
          </Text>
        </Pressable>

        {!compact && onOpenFullAssistant ? (
          <Pressable
            onPress={onOpenFullAssistant}
            accessible
            accessibilityRole="button"
            accessibilityLabel="Expand full assistant screen"
            style={[
              styles.secondaryActionBtn,
              {
                borderColor: palette.line,
                borderWidth: palette.highContrast ? 2 : 1,
                minHeight: isLowVision || isVoiceFirst ? 56 : TOUCH_TARGETS.minControlHeight,
              },
            ]}
          >
            <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold, fontSize: sizes.caption + 1 }}>
              Voice
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => setExpanded((e) => !e)}
          accessible
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Hide assistant controls' : 'Show text input and quick commands'}
          style={[
            styles.secondaryActionBtn,
            {
              borderColor: palette.line,
              borderWidth: palette.highContrast ? 2 : 1,
              minHeight: isLowVision || isVoiceFirst ? 56 : TOUCH_TARGETS.minControlHeight,
            },
          ]}
        >
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold, fontSize: sizes.caption + 1 }}>
            {expanded ? 'Hide' : 'Type'}
          </Text>
        </Pressable>
      </View>

      {isCapturing ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            height: 6,
            borderRadius: 3,
            backgroundColor: palette.paper,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              height: 6,
              width: `${Math.max(8, Math.round(voiceAmplitude * 100))}%`,
              backgroundColor: palette.accent,
            }}
          />
        </View>
      ) : null}

      {expanded ? (
        <View style={styles.expandedArea}>
          {partialText ? (
            <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }} accessibilityLiveRegion="polite">
              Hearing: “{partialText}”
            </Text>
          ) : null}

          {lastTurn ? (
            <View style={[styles.replyBanner, { backgroundColor: palette.paper, borderColor: palette.line }]} accessibilityLiveRegion="polite">
              <Text style={{ color: palette.ink, fontSize: sizes.label, fontFamily: TYPOGRAPHY.uiMedium }}>
                {lastTurn.replyText}
              </Text>
              {lastTurn.preview && onStartAuthForPreview ? (
                <Pressable
                  onPress={onStartAuthForPreview}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="Authenticate and confirm this transfer"
                  style={[styles.authQuickBtn, { backgroundColor: palette.accent }]}
                >
                  <Text style={{ color: palette.onAccent, fontFamily: TYPOGRAPHY.uiBold }}>
                    Proceed to Secure Review & PIN
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {micNote ? (
            <Text accessibilityLiveRegion="assertive" style={{ color: palette.warningText, fontSize: 12, fontFamily: TYPOGRAPHY.uiRegular }}>
              {micNote}
            </Text>
          ) : null}

          <View style={styles.inputRow}>
            <TextInput
              value={typedQuery}
              onChangeText={setTypedQuery}
              placeholder="Ask e.g. 'Where am I?' or 'Read my balance'"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Type a command for FinSight assistant"
              style={[
                styles.input,
                {
                  color: palette.ink,
                  backgroundColor: palette.paper,
                  borderColor: palette.line,
                  fontSize: sizes.label,
                },
              ]}
            />
            <Pressable
              onPress={async () => {
                const q = typedQuery.trim();
                if (!q) return;
                setTypedQuery('');
                await handleQuickSubmit(q);
              }}
              accessible
              accessibilityRole="button"
              accessibilityLabel="Send command"
              style={[styles.sendBtn, { backgroundColor: palette.brand }]}
            >
              <Text style={{ color: palette.onBrand, fontFamily: TYPOGRAPHY.uiBold }}>Send</Text>
            </Pressable>
          </View>

          <View style={styles.quickChips}>
            {['Where am I?', 'What should I do next?', 'Stop speaking'].map((chip) => (
              <Pressable
                key={chip}
                onPress={() => handleQuickSubmit(chip)}
                accessible
                accessibilityRole="button"
                style={[styles.chip, { borderColor: palette.line, backgroundColor: palette.paper }]}
              >
                <Text style={{ color: palette.ink, fontSize: 12, fontFamily: TYPOGRAPHY.uiMedium }}>{chip}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryMicBtn: {
    flex: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionBtn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedArea: {
    gap: 8,
  },
  replyBanner: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  authQuickBtn: {
    borderRadius: 8,
    minHeight: TOUCH_TARGETS.minControlHeight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: TOUCH_TARGETS.minControlHeight,
  },
  sendBtn: {
    borderRadius: 10,
    paddingHorizontal: 16,
    minHeight: TOUCH_TARGETS.minControlHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
});
