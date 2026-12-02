import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle, Microphone, SpeakerHigh, Stop, WarningCircle } from 'phosphor-react-native';
import { AccessibleOnboardingEngine, type OnboardingState } from '@finsight/accessibility-core';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { isSupabaseConfigured, supabase } from '../../src/lib/supabase.ts';
import { sttProvider, ttsProvider } from '../../src/lib/bankingClient.ts';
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

  const { sdk, palette, preferences, isSpeechCaptureAvailable, speechCapability } = useFinSight();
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
  const [voicePhase, setVoicePhase] = useState<'idle' | 'listening' | 'transcribing'>('idle');
  const [submitting, setSubmitting] = useState(false);

  const captureGeneration = useRef(0);
  const captureActive = useRef(false);
  const autoContinueActive = useRef(false);
  const followUpTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeScreenRef = useRef(true);

  const stopCapture = useCallback(async () => {
    captureGeneration.current += 1;
    autoContinueActive.current = false;
    clearTimeout(followUpTimer.current);
    if (!captureActive.current) {
      setVoicePhase('idle');
      return;
    }
    captureActive.current = false;
    setVoicePhase('idle');
    await sttProvider.abort();
  }, []);

  useFocusEffect(
    useCallback(() => {
      activeScreenRef.current = AppState.currentState === null || AppState.currentState === 'active';
      if (voiceGuidedRequested) {
        void sdk.coordinator.announce({ text: engine.getState().lastPrompt, priority: 'polite' });
      }
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') activeScreenRef.current = true;
        else {
          activeScreenRef.current = false;
          void stopCapture();
        }
      });
      return () => {
        activeScreenRef.current = false;
        subscription.remove();
        void stopCapture();
      };
    }, [engine, sdk, stopCapture, voiceGuidedRequested]),
  );

  // Security guard: immediately halt any capture if entering masked password step
  useEffect(() => {
    if (onboarding.step === 'create_password') {
      void stopCapture();
    }
  }, [onboarding.step, stopCapture]);

  useScreenContext({
    screenId: 'register',
    title: 'Guided Account Registration',
    summary: onboarding.lastPrompt,
    availableActions:
      onboarding.step === 'create_password'
        ? ['Enter masked password', 'Create account']
        : ['Speak answer', 'Type answer', 'Hear current step', 'Go back'],
    nextStepHint: onboarding.lastPrompt,
    validationError: onboarding.errorMessage ?? passwordError,
    requiresAuth: onboarding.step === 'create_password',
  });

  const speakPromptAndMaybeContinue = async (next: OnboardingState, allowAutoContinue: boolean) => {
    await sdk.coordinator.announce({ text: next.lastPrompt, priority: 'interrupt' });
    if (!allowAutoContinue || !preferences.autoContinueListening || !activeScreenRef.current) return;
    if (!NON_SENSITIVE_VOICE_STEPS.has(next.step) || next.wantsSignIn) return;
    if (ttsProvider.waitForIdle) {
      await ttsProvider.waitForIdle(12_000);
    }
    if (!activeScreenRef.current || !autoContinueActive.current) return;
    followUpTimer.current = setTimeout(() => {
      if (activeScreenRef.current && autoContinueActive.current && NON_SENSITIVE_VOICE_STEPS.has(engine.getState().step)) {
        void startOnboardingVoiceTurn();
      }
    }, 180);
  };

  const applyOnboardingTransition = async (val: string, fromVoice: boolean) => {
    const next = fromVoice ? engine.submitVoiceAnswer(val) : engine.submitSpokenOrTypedStep(val);
    setOnboarding(next);
    setStepInput('');
    if (next.wantsSignIn) {
      await stopCapture();
      void sdk.coordinator.announce({ text: next.lastPrompt, priority: 'interrupt' });
      router.replace('/auth/login');
      return;
    }
    await speakPromptAndMaybeContinue(next, fromVoice);
  };

  const startOnboardingVoiceTurn = async () => {
    if (!NON_SENSITIVE_VOICE_STEPS.has(engine.getState().step) || !activeScreenRef.current) return;
    if (captureActive.current) {
      if (voicePhase === 'listening') {
        await sttProvider.stopListening();
      } else {
        await stopCapture();
      }
      return;
    }

    setMicNote('');
    if (!isSpeechCaptureAvailable) {
      setMicNote('Voice capture is unavailable here. Please use the text box below.');
      return;
    }

    try {
      const generation = ++captureGeneration.current;
      captureActive.current = true;
      autoContinueActive.current = true;
      void sdk.coordinator.triggerHaptic('listening_start');

      const granted = await sttProvider.requestPermission();
      if (captureGeneration.current !== generation) return;
      if (!granted) {
        captureActive.current = false;
        autoContinueActive.current = false;
        setVoicePhase('idle');
        setMicNote('Microphone permission denied. Type your answer below.');
        return;
      }

      setVoicePhase('listening');
      await sttProvider.startListening(
        preferences.preferredLanguage,
        {
          onPartialResult: (partial) => {
            if (captureGeneration.current === generation) setStepInput(partial);
          },
          onTranscribing: () => {
            if (captureGeneration.current === generation) setVoicePhase('transcribing');
          },
          onFinalResult: (finalTranscript) => {
            if (captureGeneration.current !== generation) return;
            captureActive.current = false;
            setVoicePhase('idle');
            const trimmed = finalTranscript.trim();
            if (!trimmed || trimmed === '[REDACTED_SENSITIVE]') {
              const warning =
                trimmed === '[REDACTED_SENSITIVE]'
                  ? 'Security note: sensitive digits or passwords cannot be spoken. Please speak your name or email only.'
                  : 'Nothing heard clearly. Tap Speak answer or type below.';
              setMicNote(warning);
              autoContinueActive.current = false;
              return;
            }
            void applyOnboardingTransition(trimmed, true);
          },
          onError: (msg) => {
            if (captureGeneration.current !== generation) return;
            captureActive.current = false;
            autoContinueActive.current = false;
            setVoicePhase('idle');
            setMicNote(msg);
          },
        },
        { purpose: 'onboarding', playCue: preferences.listeningSoundsEnabled },
      );
    } catch (err) {
      captureActive.current = false;
      autoContinueActive.current = false;
      setVoicePhase('idle');
      setMicNote(err instanceof Error ? err.message : 'Microphone unavailable. Type your answer below.');
    }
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
          text: 'Check your email inbox for verification. Returning to verify screen.',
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

  return (
    <ScreenShell
      showAssistantBar={onboarding.step !== 'create_password'}
      title="Create your account"
      subtitle="Step-by-step accessible registration. Passwords and PINs never use the microphone."
    >
      {/* Spoken Guidance Card */}
      <View
        style={[styles.guideBox, { backgroundColor: palette.soft, borderColor: palette.line }]}
        accessibilityLiveRegion="polite"
      >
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
          <AccessibleButton
            label={
              voicePhase === 'listening'
                ? 'Finish speaking'
                : voicePhase === 'transcribing'
                  ? 'Transcribing…'
                  : 'Speak choice ("Create an account" or "Sign in")'
            }
            variant={voicePhase === 'listening' ? 'accent' : 'primary'}
            disabled={voicePhase === 'transcribing'}
            leftIcon={
              voicePhase === 'listening' ? (
                <Stop size={18} color={palette.onAccent} weight="fill" />
              ) : (
                <Microphone size={18} color={palette.onBrand} weight="fill" />
              )
            }
            onPress={startOnboardingVoiceTurn}
          />
          <AccessibleButton
            label="Create an account"
            variant="secondary"
            onPress={() => void applyOnboardingTransition('create an account', false)}
          />
          <AccessibleButton
            label="Sign in instead"
            variant="secondary"
            onPress={() => void applyOnboardingTransition('sign in', false)}
          />
        </View>
      ) : null}

      {onboarding.step === 'collect_name' || onboarding.step === 'collect_email' ? (
        <View style={styles.stepArea}>
          <Text style={[styles.label, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>
            {onboarding.step === 'collect_name'
              ? 'Full name (used to label your account)'
              : 'Email address (for recovery & sign-in)'}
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

          <AccessibleButton
            label={
              voicePhase === 'listening'
                ? 'Finish speaking & send'
                : voicePhase === 'transcribing'
                  ? 'Transcribing speech…'
                  : speechCapability.mode === 'audio_recording'
                    ? 'Speak answer (Expo Go Mic)'
                    : 'Speak answer'
            }
            variant={voicePhase === 'listening' ? 'accent' : 'primary'}
            disabled={voicePhase === 'transcribing'}
            leftIcon={
              voicePhase === 'listening' ? (
                <Stop size={18} color={palette.onAccent} weight="fill" />
              ) : (
                <Microphone size={18} color={palette.onBrand} weight="fill" />
              )
            }
            onPress={startOnboardingVoiceTurn}
          />
          <AccessibleButton
            label="Continue"
            variant="secondary"
            onPress={() => void applyOnboardingTransition(stepInput, false)}
          />
          {onboarding.step === 'collect_email' ? (
            <AccessibleButton
              label="Go back to name"
              variant="ghost"
              onPress={() => void applyOnboardingTransition('go back', false)}
            />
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
              onPress={() => void applyOnboardingTransition('yes', true)}
            />
            <AccessibleButton
              label="No, change it"
              variant="secondary"
              onPress={() => void applyOnboardingTransition('no', true)}
            />
            <AccessibleButton
              label={
                voicePhase === 'listening'
                  ? 'Finish speaking'
                  : voicePhase === 'transcribing'
                    ? 'Transcribing…'
                    : 'Speak "Yes" or repeat answer'
              }
              variant={voicePhase === 'listening' ? 'accent' : 'secondary'}
              disabled={voicePhase === 'transcribing'}
              onPress={startOnboardingVoiceTurn}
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
            <AccessibleButton label="Confirm details" onPress={() => void applyOnboardingTransition('confirm', false)} />
            <AccessibleButton label="Change name" variant="secondary" onPress={() => void applyOnboardingTransition('change name', false)} />
            <AccessibleButton label="Change email" variant="secondary" onPress={() => void applyOnboardingTransition('change email', false)} />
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
          <AccessibleButton label="Go back to email" variant="ghost" onPress={() => void applyOnboardingTransition('go back', false)} />
        </View>
      ) : null}

      {onboarding.errorMessage || passwordError || micNote ? (
        <View accessibilityLiveRegion="assertive" style={[styles.errBox, { backgroundColor: palette.errorBg }]}>
          <WarningCircle size={18} color={palette.errorText} />
          <Text style={{ color: palette.errorText, flex: 1 }}>
            {onboarding.errorMessage || passwordError || micNote}
          </Text>
        </View>
      ) : null}

      <AccessibleButton
        label="Already have an account? Sign in"
        variant="ghost"
        onPress={() => router.replace('/auth/login')}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  guideBox: { padding: 16, borderRadius: 12, borderWidth: 1, gap: 10 },
  stepArea: { gap: 10 },
  label: { fontSize: 14 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 54 },
  reviewCard: { padding: 16, borderRadius: 12, gap: 4 },
  privacyNote: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10 },
  errBox: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 10, alignItems: 'center' },
});
