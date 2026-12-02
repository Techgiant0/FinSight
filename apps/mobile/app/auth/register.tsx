import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle, Microphone, Pause, Play, SpeakerHigh, Stop, WarningCircle } from 'phosphor-react-native';
import { AccessibleOnboardingEngine, type OnboardingState } from '@finsight/accessibility-core';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { ACTIVE_LISTENING_STATES } from '@finsight/voice-engine';
import { isSupabaseConfigured, supabase } from '../../src/lib/supabase.ts';
import { ttsProvider } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

const NON_SENSITIVE_VOICE_STEPS = new Set([
  'welcome_intro',
  'collect_name',
  'confirm_name',
  'collect_email',
  'confirm_email',
  'review_profile',
]);

export default function GuidedRegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ voice?: string }>();
  const voiceGuidedRequested = params.voice === '1';

  const { sdk, palette, preferences, voiceState, voiceAmplitude, isSpeechCaptureAvailable, speechCapability } =
    useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const signInUser = useAppStore((s) => s.signInUser);

  const engine = useMemo(
    () => new AccessibleOnboardingEngine({ includeWelcomeIntro: voiceGuidedRequested }),
    [voiceGuidedRequested],
  );
  const [onboarding, setOnboarding] = useState<OnboardingState>(() => engine.getState());
  const [stepInput, setStepInput] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [micNote, setMicNote] = useState('');
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [voiceSessionPaused, setVoiceSessionPaused] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const followUpTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeScreenRef = useRef(true);
  const voiceLoopActiveRef = useRef(false);
  const startedAutoIntroRef = useRef(false);
  const startTurnRef = useRef<() => Promise<void>>(async () => {});

  const isSensitiveStep = onboarding.step === 'create_password';
  const isListening = ACTIVE_LISTENING_STATES.has(voiceState);
  const isBusy = voiceState === 'transcribing' || voiceState === 'processing' || voiceState === 'initializing';

  const stopVoiceLoop = useCallback(async () => {
    voiceLoopActiveRef.current = false;
    clearTimeout(followUpTimer.current);
    await sdk.suspendVoiceInteraction();
  }, [sdk]);

  const startOnboardingVoiceTurn = useCallback(async () => {
    const currentStep = engine.getState().step;
    if (!NON_SENSITIVE_VOICE_STEPS.has(currentStep) || !activeScreenRef.current) return;

    Keyboard.dismiss();
    clearTimeout(followUpTimer.current);

    const liveVoiceState = sdk.voiceStateMachine.getState();
    if (liveVoiceState === 'speaking') {
      await sdk.stopSpeaking();
    }

    if (ACTIVE_LISTENING_STATES.has(sdk.voiceStateMachine.getState())) {
      await sdk.stopVoiceListening();
      return;
    }

    setMicNote('');
    setPermissionBlocked(false);
    setVoiceSessionPaused(false);
    voiceLoopActiveRef.current = true;

    const liveCapability = await sdk.getSpeechCapability();
    if (!liveCapability.available) {
      const msg = 'Microphone capture is unavailable on this device. Type your answer below or check Voice Diagnostics.';
      setMicNote(msg);
      void sdk.coordinator.announce({ text: msg, priority: 'interrupt' });
      return;
    }

    try {
      await sdk.captureSpeechInput({
        source: `register:${currentStep}`,
        purpose: 'onboarding',
        onPartial: (partial) => {
          if (activeScreenRef.current) setStepInput(partial);
        },
        onError: (err) => {
          if (!activeScreenRef.current) return;
          voiceLoopActiveRef.current = false;
          setPermissionBlocked(err.code === 'SPEECH_PERMISSION_DENIED');
          setMicNote(err.userMessage);
          void sdk.coordinator.announce({ text: err.userMessage, priority: 'interrupt' });
        },
        onTranscript: async (finalTranscript) => {
          if (!activeScreenRef.current) return;
          const trimmed = finalTranscript.trim();
          if (!trimmed || trimmed === '[REDACTED_SENSITIVE]') {
            const warning =
              trimmed === '[REDACTED_SENSITIVE]'
                ? 'Security note: sensitive digits or passwords cannot be spoken. Speak your name or email only.'
                : 'Nothing heard clearly. Tap Resume voice or type your answer below.';
            setMicNote(warning);
            voiceLoopActiveRef.current = false;
            await sdk.coordinator.announce({ text: warning, priority: 'interrupt' });
            return;
          }

          if (/\b(stop listening|pause voice|pause)\b/i.test(trimmed)) {
            voiceLoopActiveRef.current = false;
            setVoiceSessionPaused(true);
            await sdk.coordinator.announce({ text: 'Voice guidance paused. Tap Resume voice whenever ready.', priority: 'interrupt' });
            return;
          }

          const next = engine.submitVoiceAnswer(trimmed);
          setOnboarding(next);
          setStepInput('');
          if (next.wantsSignIn) {
            await stopVoiceLoop();
            void sdk.coordinator.announce({ text: next.lastPrompt, priority: 'interrupt' });
            router.replace('/auth/login?voice=1');
            return;
          }

          await sdk.coordinator.announce({ text: next.lastPrompt, priority: 'interrupt' });
          if (
            voiceLoopActiveRef.current &&
            preferences.autoContinueListening &&
            activeScreenRef.current &&
            NON_SENSITIVE_VOICE_STEPS.has(next.step)
          ) {
            if (ttsProvider.waitForIdle) {
              await ttsProvider.waitForIdle(12_000);
            }
            if (!activeScreenRef.current || !voiceLoopActiveRef.current) return;
            followUpTimer.current = setTimeout(() => {
              if (activeScreenRef.current && voiceLoopActiveRef.current && NON_SENSITIVE_VOICE_STEPS.has(engine.getState().step)) {
                void startOnboardingVoiceTurn();
              }
            }, 300);
          }
        },
      });
    } catch (err) {
      if (!activeScreenRef.current) return;
      voiceLoopActiveRef.current = false;
      const msg = err instanceof Error ? err.message : 'Unable to start voice capture. Type your answer below.';
      setMicNote(msg);
    }
  }, [engine, isSpeechCaptureAvailable, preferences.autoContinueListening, router, sdk, stopVoiceLoop]);

  startTurnRef.current = startOnboardingVoiceTurn;

  useFocusEffect(
    useCallback(() => {
      activeScreenRef.current = true;
      if (voiceGuidedRequested && !startedAutoIntroRef.current) {
        startedAutoIntroRef.current = true;
        voiceLoopActiveRef.current = true;
        const introPrompt = engine.getState().lastPrompt;
        void (async () => {
          await sdk.coordinator.announce({ text: introPrompt, priority: 'polite' });
          if (ttsProvider.waitForIdle) {
            await ttsProvider.waitForIdle(12_000);
          }
          if (activeScreenRef.current && voiceLoopActiveRef.current && NON_SENSITIVE_VOICE_STEPS.has(engine.getState().step)) {
            await startTurnRef.current();
          }
        })();
      }
      return () => {
        activeScreenRef.current = false;
        void stopVoiceLoop();
      };
    }, [engine, sdk, stopVoiceLoop, voiceGuidedRequested]),
  );

  useEffect(() => {
    if (isSensitiveStep) {
      void stopVoiceLoop();
    }
  }, [isSensitiveStep, stopVoiceLoop]);

  useScreenContext({
    screenId: 'register',
    title: 'Guided Account Registration',
    summary: onboarding.lastPrompt,
    availableActions: isSensitiveStep
      ? ['Enter masked password', 'Create account']
      : ['Speak answer', 'Pause or stop voice', 'Type answer', 'Hear current step', 'Go back'],
    nextStepHint: onboarding.lastPrompt,
    validationError: onboarding.errorMessage ?? passwordError ?? micNote,
    requiresAuth: isSensitiveStep,
  });

  const applyTypedTransition = async (val: string) => {
    Keyboard.dismiss();
    const next = engine.submitSpokenOrTypedStep(val);
    setOnboarding(next);
    setStepInput('');
    if (next.wantsSignIn) {
      await stopVoiceLoop();
      router.replace('/auth/login');
      return;
    }
    void sdk.coordinator.announce({ text: next.lastPrompt, priority: 'interrupt' });
  };

  const handleCreateAccount = async () => {
    if (submitting) return;
    if (password.length < 8) {
      const msg = 'Password must be at least 8 characters.';
      setPasswordError(msg);
      void sdk.coordinator.announce({ text: msg, priority: 'interrupt' });
      return;
    }
    setPasswordError('');
    const fullName = onboarding.fullName || 'Simon Samuel';
    const email = (onboarding.email || 'user@finsight.demo').trim().toLowerCase();

    if (isSupabaseConfigured() && supabase) {
      setSubmitting(true);
      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } },
        });
        if (error) {
          setPasswordError(error.message);
          void sdk.coordinator.announce({ text: error.message, priority: 'interrupt' });
          return;
        }
        if (data.session?.user) {
          signInUser(fullName, email, true);
          void sdk.coordinator.announce({
            text: 'Account created securely. Next, set your 4-digit transaction PIN on the secure keypad.',
            priority: 'interrupt',
          });
          router.replace('/auth/pin-setup');
          return;
        }
        void sdk.coordinator.announce({
          text: 'Check your email inbox for verification. Opening verification screen.',
          priority: 'interrupt',
        });
        router.push({ pathname: '/auth/verify', params: { email } });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to register with Supabase.';
        setPasswordError(msg);
        void sdk.coordinator.announce({ text: msg, priority: 'interrupt' });
        return;
      } finally {
        setSubmitting(false);
      }
    }

    signInUser(fullName, email, false);
    router.push('/auth/verify');
  };

  const isConfirmationStep = onboarding.step === 'confirm_name' || onboarding.step === 'confirm_email';
  const voiceStatusText =
    voiceState === 'requesting_permission'
      ? 'Confirm microphone permission on the prompt…'
      : voiceState === 'initializing'
        ? 'Preparing microphone…'
        : voiceState === 'listening'
          ? 'Listening… speak clearly now'
          : voiceState === 'speech_detected'
            ? 'Hearing your voice…'
            : voiceState === 'transcribing'
              ? 'Transcribing your answer…'
              : voiceState === 'speaking'
                ? 'FinSight is speaking…'
                : voiceSessionPaused
                  ? 'Voice paused. Tap Resume voice anytime.'
                  : speechCapability.mode === 'audio_recording'
                    ? 'Audio recording + cloud voice ready'
                    : 'Voice guidance ready';

  return (
    <ScreenShell
      showAssistantBar={!isSensitiveStep}
      title="Create your account"
      subtitle="Voice-guided registration for non-sensitive details. Passwords never use the microphone."
    >
      {/* Top Accessible Voice Status & Waveform Panel (always visible when non-sensitive) */}
      {!isSensitiveStep ? (
        <View
          style={[
            styles.voicePanel,
            {
              backgroundColor: isListening ? palette.brand : palette.soft,
              borderColor: isListening ? palette.accent : palette.line,
            },
          ]}
          accessibilityLiveRegion="polite"
        >
          <View style={styles.voiceHeaderRow}>
            <Text
              style={{
                color: isListening ? palette.onBrand : palette.ink,
                fontSize: sizes.body,
                fontFamily: TYPOGRAPHY.uiBold,
                flex: 1,
              }}
            >
              {voiceStatusText}
            </Text>
          </View>

          {isListening ? (
            <View style={styles.meterTrack}>
              <View
                style={{
                  height: 8,
                  borderRadius: 4,
                  width: `${Math.max(10, Math.round(voiceAmplitude * 100))}%`,
                  backgroundColor: palette.accent,
                }}
              />
            </View>
          ) : null}

          <View style={styles.voiceControlsRow}>
            <View style={{ flex: 1 }}>
              <AccessibleButton
                label={
                  isListening
                    ? 'Finish speaking'
                    : isBusy
                      ? 'Preparing…'
                      : voiceSessionPaused
                        ? 'Resume voice'
                        : 'Speak answer'
                }
                variant={isListening ? 'accent' : 'primary'}
                disabled={isBusy}
                leftIcon={
                  isListening ? (
                    <Stop size={18} color={palette.onAccent} weight="fill" />
                  ) : voiceSessionPaused ? (
                    <Play size={18} color={palette.onBrand} weight="fill" />
                  ) : (
                    <Microphone size={18} color={palette.onBrand} weight="fill" />
                  )
                }
                onPress={() => void startOnboardingVoiceTurn()}
              />
            </View>
            {isListening || voiceLoopActiveRef.current ? (
              <AccessibleButton
                label="Pause"
                variant="secondary"
                leftIcon={<Pause size={18} color={palette.ink} />}
                onPress={() => {
                  setVoiceSessionPaused(true);
                  void stopVoiceLoop();
                }}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Top Error / Permission Recovery Banner */}
      {onboarding.errorMessage || passwordError || micNote ? (
        <View accessibilityLiveRegion="assertive" style={[styles.errBox, { backgroundColor: palette.errorBg }]}>
          <WarningCircle size={20} color={palette.errorText} />
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={{ color: palette.errorText, fontFamily: TYPOGRAPHY.uiMedium }}>
              {onboarding.errorMessage || passwordError || micNote}
            </Text>
            {permissionBlocked ? (
              <View style={{ gap: 8 }}>
                <AccessibleButton label="Retry permission" onPress={() => void startOnboardingVoiceTurn()} />
                <AccessibleButton label="Open Android Settings" variant="secondary" onPress={() => void Linking.openSettings()} />
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Spoken Guidance Prompt */}
      <View style={[styles.guideBox, { backgroundColor: palette.soft, borderColor: palette.line }]} accessibilityLiveRegion="polite">
        <Text style={{ color: palette.ink, fontSize: sizes.body, fontFamily: TYPOGRAPHY.uiBold }}>
          {onboarding.lastPrompt}
        </Text>
        <AccessibleButton
          label="Hear this step aloud"
          variant="secondary"
          leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
          onPress={() => sdk.coordinator.announce({ text: onboarding.lastPrompt, priority: 'interrupt' })}
        />
      </View>

      {onboarding.step === 'welcome_intro' ? (
        <View style={styles.stepArea}>
          <AccessibleButton label="Create an account" variant="secondary" onPress={() => void applyTypedTransition('create an account')} />
          <AccessibleButton label="Sign in instead" variant="secondary" onPress={() => void applyTypedTransition('sign in')} />
        </View>
      ) : null}

      {onboarding.step === 'collect_name' || onboarding.step === 'collect_email' ? (
        <View style={styles.stepArea}>
          <Text style={[styles.label, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>
            {onboarding.step === 'collect_name' ? 'Full name (used to label your account)' : 'Email address (for recovery & sign-in)'}
          </Text>
          <TextInput
            value={stepInput}
            onChangeText={setStepInput}
            keyboardType={onboarding.step === 'collect_email' ? 'email-address' : 'default'}
            autoCapitalize={onboarding.step === 'collect_email' ? 'none' : 'words'}
            placeholder={onboarding.step === 'collect_name' ? 'e.g. Samuel Okafor' : 'e.g. samuel@example.com'}
            placeholderTextColor={palette.muted}
            accessibilityLabel={onboarding.step === 'collect_name' ? 'Enter your full name' : 'Enter your email address'}
            style={[styles.input, { color: palette.ink, borderColor: palette.line, fontSize: sizes.body }]}
          />
          <AccessibleButton label="Continue" variant="secondary" onPress={() => void applyTypedTransition(stepInput)} />
          {onboarding.step === 'collect_email' ? (
            <AccessibleButton label="Go back to name" variant="ghost" onPress={() => void applyTypedTransition('go back')} />
          ) : null}
        </View>
      ) : null}

      {isConfirmationStep ? (
        <View style={[styles.reviewCard, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.muted, fontSize: 13 }}>
            {onboarding.step === 'confirm_name' ? 'Heard name' : 'Heard email'}
          </Text>
          <Text style={{ color: palette.ink, fontSize: 20, fontFamily: TYPOGRAPHY.uiBold }}>
            {onboarding.step === 'confirm_name' ? onboarding.fullName : onboarding.email}
          </Text>
          <View style={{ gap: 10, marginTop: 12 }}>
            <AccessibleButton
              label="Yes, that is correct"
              onPress={async () => {
                const next = engine.submitVoiceAnswer('yes');
                setOnboarding(next);
                await sdk.coordinator.announce({ text: next.lastPrompt, priority: 'interrupt' });
              }}
            />
            <AccessibleButton
              label="No, change it"
              variant="secondary"
              onPress={async () => {
                const next = engine.submitVoiceAnswer('no');
                setOnboarding(next);
                await sdk.coordinator.announce({ text: next.lastPrompt, priority: 'interrupt' });
              }}
            />
          </View>
        </View>
      ) : null}

      {onboarding.step === 'review_profile' ? (
        <View style={[styles.reviewCard, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Name</Text>
          <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>{onboarding.fullName}</Text>
          <Text style={{ color: palette.muted, fontSize: 13, marginTop: 8 }}>Email</Text>
          <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>{onboarding.email}</Text>

          <View style={{ gap: 10, marginTop: 12 }}>
            <AccessibleButton label="Confirm details" onPress={() => void applyTypedTransition('confirm')} />
            <AccessibleButton label="Change name" variant="secondary" onPress={() => void applyTypedTransition('change name')} />
            <AccessibleButton label="Change email" variant="secondary" onPress={() => void applyTypedTransition('change email')} />
          </View>
        </View>
      ) : null}

      {onboarding.step === 'create_password' ? (
        <View style={styles.stepArea}>
          <View style={[styles.privacyNote, { backgroundColor: palette.soft }]}>
            <CheckCircle size={18} color={palette.brand} weight="fill" />
            <Text style={{ color: palette.ink, flex: 1, fontSize: 13 }}>
              Microphone recording is paused on this step. Enter your password securely using your phone keypad.
            </Text>
          </View>
          <Text style={[styles.label, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>
            Create password (minimum 8 characters)
          </Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="At least 8 characters"
            placeholderTextColor={palette.muted}
            accessibilityLabel="Create password. At least 8 characters."
            style={[styles.input, { color: palette.ink, borderColor: palette.line, fontSize: sizes.body }]}
          />
          <AccessibleButton
            label={submitting ? 'Creating account…' : 'Create account & continue'}
            disabled={submitting}
            onPress={handleCreateAccount}
          />
          <AccessibleButton label="Go back to email" variant="ghost" onPress={() => void applyTypedTransition('go back')} />
        </View>
      ) : null}

      <AccessibleButton
        label="Already have an account? Sign in"
        variant="ghost"
        onPress={() => router.replace('/auth/login')}
      />
      <AccessibleButton
        label="Open Voice Diagnostics"
        variant="ghost"
        onPress={() => router.push('/voice-diagnostics' as never)}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  voicePanel: { padding: 14, borderRadius: 12, borderWidth: 1.5, gap: 10 },
  voiceHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  voiceControlsRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  meterTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  guideBox: { padding: 16, borderRadius: 12, borderWidth: 1, gap: 10 },
  stepArea: { gap: 10 },
  label: { fontSize: 14 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 54 },
  reviewCard: { padding: 16, borderRadius: 12, gap: 4 },
  privacyNote: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10 },
  errBox: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 10, alignItems: 'flex-start' },
});
