import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { AccessibleOnboardingEngine, type OnboardingStep } from '@finsight/accessibility-core';
import {
  ArrowRight,
  Check,
  Eye,
  EyeSlash,
  Keyboard as KeyboardIcon,
  Microphone,
  MicrophoneSlash,
  ShieldCheck,
  SpeakerHigh,
  WarningCircle,
} from 'phosphor-react-native';
import {
  AccessibleButton,
  VoiceOrbVisualizer,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { ACTIVE_LISTENING_STATES, type VoiceState } from '@finsight/voice-engine';
import { TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { isSupabaseConfigured, supabase } from '../../src/lib/supabase.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

type GuidanceMode = 'choose' | 'voice' | 'manual';

const NON_SENSITIVE_VOICE_STEPS = new Set<OnboardingStep>([
  'welcome_intro',
  'collect_name',
  'confirm_name',
  'collect_email',
  'confirm_email',
  'review_profile',
]);

function stepIndexFor(step: OnboardingStep): number {
  switch (step) {
    case 'welcome_intro':
    case 'collect_name':
    case 'confirm_name':
      return 1;
    case 'collect_email':
    case 'confirm_email':
      return 2;
    case 'review_profile':
      return 3;
    default:
      return 4;
  }
}

function stepLabelFor(step: OnboardingStep): string {
  switch (step) {
    case 'welcome_intro':
    case 'collect_name':
      return 'Full name';
    case 'confirm_name':
      return 'Confirm name';
    case 'collect_email':
      return 'Email address';
    case 'confirm_email':
      return 'Confirm email';
    case 'review_profile':
      return 'Review profile';
    default:
      return 'Create password';
  }
}

function statusLabelForVoice(state: VoiceState, paused: boolean): { title: string; hint: string } {
  if (paused || state === 'paused') {
    return { title: 'Voice paused', hint: 'Tap Resume whenever you want to speak, or type below.' };
  }
  switch (state) {
    case 'requesting_permission':
    case 'connecting':
    case 'initializing':
      return { title: 'Starting microphone…', hint: 'Preparing your microphone quietly.' };
    case 'listening':
    case 'awaiting_follow_up':
      return { title: 'Listening…', hint: 'Speak your answer naturally — I will wait until you finish.' };
    case 'speech_detected':
      return { title: 'Hearing your voice…', hint: 'Keep speaking or tap Done when finished.' };
    case 'transcribing':
    case 'processing':
      return { title: 'Processing answer…', hint: 'Understanding what you said.' };
    case 'recovering':
      return { title: 'Reconnecting mic…', hint: 'Retrying capture cleanly for you.' };
    case 'speaking':
      return { title: 'FinSight is speaking…', hint: 'Microphone opens automatically right after I finish.' };
    case 'error':
    case 'unavailable':
      return { title: 'Could not hear clearly', hint: 'Tap Retry voice or switch to typing below.' };
    default:
      return { title: 'Voice guidance active', hint: 'Speak clearly or type anytime without losing progress.' };
  }
}

export default function GuidedRegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ voice?: string }>();
  const voiceGuidedRequested = params.voice === '1';

  const {
    sdk,
    palette,
    preferences,
    voiceState,
    voiceAmplitude,
  } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const signInUser = useAppStore((s) => s.signInUser);

  const engine = useMemo(
    () => new AccessibleOnboardingEngine({ includeWelcomeIntro: voiceGuidedRequested }),
    [voiceGuidedRequested],
  );
  const [guidanceMode, setGuidanceMode] = useState<GuidanceMode>(voiceGuidedRequested ? 'voice' : 'choose');
  const [onboarding, setOnboarding] = useState(() => engine.getState());
  const [stepInput, setStepInput] = useState('');
  const [partialSpeech, setPartialSpeech] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [voiceNote, setVoiceNote] = useState('');
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const activeScreenRef = useRef(true);
  const autoVoiceStartedRef = useRef(false);

  const isSensitiveStep = onboarding.step === 'create_password';
  const isListening = ACTIVE_LISTENING_STATES.has(voiceState);
  const isVoicePaused = voiceState === 'paused' || guidanceMode !== 'voice';

  const stopVoiceSession = useCallback(async () => {
    await sdk.endConversation();
  }, [sdk]);

  const startUnifiedVoiceSession = useCallback(
    async (speakIntroPrompt: boolean) => {
      if (!activeScreenRef.current || !NON_SENSITIVE_VOICE_STEPS.has(engine.getState().step)) {
        return;
      }
      Keyboard.dismiss();
      setVoiceNote('');
      setPartialSpeech('');
      setPermissionBlocked(false);
      setGuidanceMode('voice');

      await sdk.startConversation({
        source: 'register_voice_onboarding',
        purpose: 'onboarding',
        openingPrompt: speakIntroPrompt ? engine.getState().lastPrompt : undefined,
        onPartial: (partial) => {
          if (activeScreenRef.current) {
            setPartialSpeech(partial);
          }
        },
        onRecoveryNote: (note) => {
          if (activeScreenRef.current) {
            setVoiceNote(note);
          }
        },
        onError: (err) => {
          if (!activeScreenRef.current) return;
          setPermissionBlocked(err.code === 'SPEECH_PERMISSION_DENIED');
          setVoiceNote(err.userMessage);
        },
        onCustomTranscript: async (transcript) => {
          if (!activeScreenRef.current) return { continueListening: false };
          setPartialSpeech('');
          const trimmed = transcript.trim();
          if (!trimmed || trimmed === '[REDACTED_SENSITIVE]') {
            const msg =
              trimmed === '[REDACTED_SENSITIVE]'
                ? 'For security, never speak passwords or PINs. Please say your name or email only.'
                : 'Nothing heard clearly. Speak again or tap Switch to typing.';
            setVoiceNote(msg);
            return { replyText: msg, continueListening: true };
          }

          if (/\b(stop listening|pause voice|pause|switch to typing|manual mode)\b/i.test(trimmed)) {
            setVoiceNote('Voice paused. Continue typing below or tap Resume anytime.');
            return {
              replyText: 'Okay, microphone paused. Type below whenever you prefer.',
              continueListening: false,
              pause: true,
            };
          }

          const next = engine.submitVoiceAnswer(trimmed);
          setOnboarding(next);
          setStepInput('');
          setVoiceNote('');

          if (next.wantsSignIn) {
            void sdk.coordinator.announce({ text: next.lastPrompt, priority: 'interrupt' });
            router.replace('/auth/login?voice=1');
            return { continueListening: false };
          }

          const canContinue = NON_SENSITIVE_VOICE_STEPS.has(next.step);
          return {
            replyText: next.lastPrompt,
            continueListening: canContinue,
            pause: !canContinue,
          };
        },
      });
    },
    [engine, router, sdk],
  );

  useFocusEffect(
    useCallback(() => {
      activeScreenRef.current = true;
      if (voiceGuidedRequested && !autoVoiceStartedRef.current) {
        autoVoiceStartedRef.current = true;
        void startUnifiedVoiceSession(true);
      }
      return () => {
        activeScreenRef.current = false;
        void stopVoiceSession();
      };
    }, [startUnifiedVoiceSession, stopVoiceSession, voiceGuidedRequested]),
  );

  // Enforce strict microphone lockdown the instant user enters Password step
  useEffect(() => {
    if (isSensitiveStep) {
      void stopVoiceSession();
    }
  }, [isSensitiveStep, stopVoiceSession]);

  useScreenContext({
    screenId: 'register',
    title: 'Create Account',
    summary: guidanceMode === 'choose'
      ? 'Choose voice-guided registration or manual typing to create your FinSight account.'
      : onboarding.lastPrompt,
    availableActions: isSensitiveStep
      ? ['Enter password securely', 'Create account']
      : guidanceMode === 'choose'
        ? ['Guide me by voice', 'Continue manually', 'Sign in']
        : ['Speak answer', 'Pause or resume voice', 'Type answer', 'Continue'],
    nextStepHint: onboarding.lastPrompt,
    validationError: onboarding.errorMessage || passwordError || voiceNote,
    requiresAuth: isSensitiveStep,
  });

  const handleManualStepSubmit = async (value: string) => {
    Keyboard.dismiss();
    if (guidanceMode === 'voice') await stopVoiceSession();
    if (isSensitiveStep) {
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setPasswordError('');
    }
    const next = engine.submitSpokenOrTypedStep(value);
    setOnboarding(next);
    if (!next.errorMessage) {
      setStepInput(next.step === 'collect_email' ? next.email : next.step === 'collect_name' ? next.fullName : '');
    }
    setVoiceNote('');
    if (next.wantsSignIn) {
      await stopVoiceSession();
      router.replace('/auth/login');
      return;
    }
    if (guidanceMode === 'voice' && NON_SENSITIVE_VOICE_STEPS.has(next.step)) {
      await startUnifiedVoiceSession(true);
    }
  };

  const handleSwitchToTyping = async () => {
    await sdk.endConversation();
    if (engine.getState().step === 'welcome_intro') setOnboarding(engine.submitSpokenOrTypedStep('create'));
    setGuidanceMode('manual');
    setVoiceNote('');
    setPartialSpeech('');
  };

  const handleToggleVoicePause = async () => {
    if (isSensitiveStep) return;
    if (guidanceMode !== 'voice' || !sdk.isConversationActive()) {
      await startUnifiedVoiceSession(true);
      return;
    }
    if (sdk.isConversationMuted() || voiceState === 'paused' || voiceState === 'error' || voiceState === 'unavailable') {
      setVoiceNote('');
      await sdk.unmuteConversation();
    } else {
      await sdk.muteConversation();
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
    if (password !== confirmPassword) {
      setPasswordError('Passwords do not match. Enter the same password in both fields.');
      return;
    }
    setPasswordError('');
    const { fullName, email } = onboarding;
    if (!fullName || !email || !isSensitiveStep) {
      setPasswordError('Review your name and email before creating an account.');
      return;
    }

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
        setPassword('');
        setConfirmPassword('');
        if (data.session?.user) {
          signInUser(fullName, email, true, data.session.user.id);
          void sdk.coordinator.announce({
            text: 'Account created securely. Next, set your 4-digit transaction PIN.',
            priority: 'interrupt',
          });
          router.replace('/auth/pin-setup');
          return;
        }
        void sdk.coordinator.announce({
          text: 'Check your email inbox for verification. Opening verification screen.',
          priority: 'interrupt',
        });
        router.replace({ pathname: '/auth/verify', params: { email } });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to create account right now.';
        setPasswordError(msg);
        void sdk.coordinator.announce({ text: msg, priority: 'interrupt' });
        return;
      } finally {
        setSubmitting(false);
      }
    }

    setPasswordError('Registration is unavailable in this offline build. Go back and choose Explore demo.');
  };

  const stepNum = stepIndexFor(onboarding.step);
  const stepTitle = stepLabelFor(onboarding.step);
  const voiceCopy = statusLabelForVoice(voiceState, isVoicePaused);
  const isConfirmationStep = onboarding.step === 'confirm_name' || onboarding.step === 'confirm_email';

  const headerRight =
    guidanceMode === 'manual' && !isSensitiveStep ? (
      <Pressable
        onPress={() => void startUnifiedVoiceSession(true)}
        accessible
        accessibilityRole="button"
        accessibilityLabel="Guide me by voice"
        style={[styles.voiceHeaderChip, { backgroundColor: palette.soft }]}
      >
        <Microphone size={16} color={palette.brand} weight="fill" />
        <Text style={{ color: palette.brand, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          Guide me by voice
        </Text>
      </Pressable>
    ) : null;

  return (
    <ScreenShell
      showAssistantBar={false}
      title={guidanceMode === 'choose' ? 'Create your account' : stepTitle}
      subtitle={
        guidanceMode === 'choose'
          ? 'Choose how you want to set up your account. You can switch anytime.'
          : undefined
      }
      rightSlot={headerRight}
    >
      {/* Initial onboarding choice screen: clean voice vs manual selection */}
      {guidanceMode === 'choose' ? (
        <View style={styles.choiceStack}>
          <AccessibleButton
            label="Guide me by voice"
            variant="accent"
            leftIcon={<Microphone size={20} color={palette.onAccent} weight="fill" />}
            onPress={() => void startUnifiedVoiceSession(true)}
            accessibilityHint="Hands-free spoken guidance for name and email. Password is typed safely at the end."
          />
          <Text style={[styles.choiceHint, { color: palette.muted, fontSize: sizes.body - 2, fontFamily: TYPOGRAPHY.uiRegular }]}>
            I will speak each question and wait while you answer. Passwords never use the microphone.
          </Text>

          <AccessibleButton
            label="Continue manually"
            variant="secondary"
            leftIcon={<KeyboardIcon size={20} color={palette.ink} weight="bold" />}
            onPress={() => {
              setGuidanceMode('manual');
              setVoiceNote('');
            }}
            accessibilityHint="Fill in your name, email, and password step by step using the keyboard"
          />

          <View style={styles.signInFooter}>
            <AccessibleButton
              label="Already have an account? Sign in"
              variant="ghost"
              onPress={() => router.replace('/auth/login')}
            />
          </View>
        </View>
      ) : (
        <View style={styles.progressiveContainer}>
          {/* Clean 4-segment progress indicator */}
          <View
            accessible
            accessibilityLabel={`Step ${stepNum} of 4: ${stepTitle}`}
            style={styles.progressHeader}
          >
            <View style={styles.progressMetaRow}>
              <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                Step {stepNum} of 4
              </Text>
              <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
                {isSensitiveStep ? 'Secure keypad only' : 'Voice or typing'}
              </Text>
            </View>
            <View style={styles.progressSegments}>
              {[1, 2, 3, 4].map((idx) => (
                <View
                  key={idx}
                  style={[
                    styles.progressSegment,
                    { backgroundColor: idx <= stepNum ? palette.brand : palette.line },
                  ]}
                />
              ))}
            </View>
          </View>

          {/* Single unified Voice Session Strip (only when in voice guidance and non-sensitive step) */}
          {guidanceMode === 'voice' && !isSensitiveStep ? (
            <View style={[styles.voiceStrip, { backgroundColor: palette.soft }]}>
              <View style={styles.voiceTopRow}>
                <View style={styles.voiceTextCol}>
                  <Text
                    accessibilityLiveRegion="polite"
                    style={{ color: palette.ink, fontSize: sizes.sub, fontFamily: TYPOGRAPHY.uiBold }}
                  >
                    {voiceCopy.title}
                  </Text>
                  <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19, fontFamily: TYPOGRAPHY.uiRegular }}>
                    {partialSpeech ? `Hearing: "${partialSpeech}"` : voiceCopy.hint}
                  </Text>
                </View>

                <View style={styles.orbSlot}>
                  <VoiceOrbVisualizer
                    state={voiceState}
                    amplitude={voiceAmplitude}
                    onPress={() => {
                      if (voiceState === 'speaking') {
                        void sdk.interruptConversation();
                      } else {
                        void handleToggleVoicePause();
                      }
                    }}
                    accessibilityLabel={
                      isListening
                        ? 'Pause voice microphone'
                        : voiceState === 'speaking'
                          ? 'Interrupt and speak'
                          : 'Resume voice guidance'
                    }
                  >
                    {isListening ? (
                      <Microphone size={20} color={palette.onBrand} weight="fill" />
                    ) : (
                      <MicrophoneSlash size={20} color={palette.brand} weight="bold" />
                    )}
                  </VoiceOrbVisualizer>
                </View>
              </View>

              <View style={styles.voiceControlsRow}>
                <Pressable
                  onPress={() => void handleToggleVoicePause()}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={isListening ? 'Pause voice guidance' : 'Resume voice guidance'}
                  style={[styles.voicePillBtn, { backgroundColor: palette.brand }]}
                >
                  <Text style={{ color: palette.onBrand, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                    {isListening ? 'Pause' : 'Resume'}
                  </Text>
                </Pressable>

                {isListening ? (
                  <Pressable
                    onPress={() => void sdk.stopVoiceListening()}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel="Finish speaking now"
                    style={[styles.voicePillBtn, { backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line }]}
                  >
                    <Text style={{ color: palette.ink, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                      Done
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => void sdk.coordinator.announce({ text: onboarding.lastPrompt, priority: 'interrupt' })}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel="Repeat question aloud"
                    style={[styles.voicePillBtn, { backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line }]}
                  >
                    <SpeakerHigh size={15} color={palette.ink} />
                    <Text style={{ color: palette.ink, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                      Repeat
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => void handleSwitchToTyping()}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="Switch to typing"
                  style={styles.voiceLinkBtn}
                >
                  <Text style={{ color: palette.brand, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                    Switch to typing
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Validation or voice recovery alert */}
          {onboarding.errorMessage || passwordError || voiceNote ? (
            <View accessibilityLiveRegion="assertive" style={[styles.alertStrip, { backgroundColor: palette.soft }]}>
              <WarningCircle size={18} color={palette.errorText} weight="fill" />
              <Text style={{ color: palette.errorText, flex: 1, fontSize: 13, lineHeight: 19, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                {onboarding.errorMessage || passwordError || voiceNote}
              </Text>
              {permissionBlocked ? (
                <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button" accessibilityLabel="Open settings">
                  <Text style={{ color: palette.brand, fontSize: 13, fontFamily: TYPOGRAPHY.uiBold }}>Settings</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* Prompt text (clean, conversational, zero enclosing box clutter) */}
          {!isSensitiveStep ? (
            <Text style={[styles.promptLead, { color: palette.muted, fontSize: sizes.sub, lineHeight: sizes.sub + 6, fontFamily: TYPOGRAPHY.uiRegular }]}>
              {onboarding.step === 'collect_name'
                ? 'This is the name displayed on your simulated account.'
                : onboarding.step === 'collect_email'
                  ? 'We use this email to verify your account and sign you in.'
                  : onboarding.step === 'welcome_intro'
                    ? 'Say “Create an account” or “Sign in”. You can also type your name.'
                    : onboarding.lastPrompt}
            </Text>
          ) : null}

          {/* Step inputs */}
          {onboarding.step === 'welcome_intro' || onboarding.step === 'collect_name' || onboarding.step === 'collect_email' ? (
            <View style={styles.stepBody}>
              <TextInput
                value={stepInput}
                onFocus={() => {
                  if (guidanceMode === 'voice') void handleSwitchToTyping();
                }}
                onChangeText={setStepInput}
                autoCapitalize={onboarding.step === 'collect_email' ? 'none' : 'words'}
                keyboardType={onboarding.step === 'collect_email' ? 'email-address' : 'default'}
                autoComplete={onboarding.step === 'collect_email' ? 'email' : 'name'}
                textContentType={onboarding.step === 'collect_email' ? 'emailAddress' : 'name'}
                returnKeyType="done"
                onSubmitEditing={() => void handleManualStepSubmit(stepInput)}
                placeholder={
                  onboarding.step === 'collect_email'
                    ? 'you@example.com'
                    : 'Enter your full name'
                }
                placeholderTextColor={palette.muted}
                accessibilityLabel={
                  onboarding.step === 'collect_email' ? 'Email address input' : 'Full name input'
                }
                style={[
                  styles.input,
                  {
                    color: palette.ink,
                    borderColor: palette.line,
                    backgroundColor: palette.paper,
                    fontSize: sizes.body + 1,
                    fontFamily: TYPOGRAPHY.uiRegular,
                  },
                ]}
              />
              <AccessibleButton
                label="Continue"
                onPress={() => void handleManualStepSubmit(stepInput)}
                rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
              />
            </View>
          ) : null}

          {isConfirmationStep ? (
            <View style={styles.stepBody}>
              <View style={[styles.confirmValueWrap, { backgroundColor: palette.soft }]}>
                <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
                  {onboarding.step === 'confirm_name' ? 'We captured your name as' : 'We captured your email as'}
                </Text>
                <Text style={{ color: palette.ink, fontSize: 22, fontFamily: TYPOGRAPHY.uiBold }}>
                  {onboarding.step === 'confirm_name' ? onboarding.fullName : onboarding.email}
                </Text>
              </View>
              <AccessibleButton
                label="Yes, continue"
                leftIcon={<Check size={20} color={palette.onBrand} weight="bold" />}
                onPress={() => void handleManualStepSubmit('yes')}
              />
              <AccessibleButton
                label="Edit answer"
                variant="secondary"
                onPress={() => void handleManualStepSubmit('no')}
              />
            </View>
          ) : null}

          {onboarding.step === 'review_profile' ? (
            <View style={styles.stepBody}>
              <View style={[styles.summaryBlock, { backgroundColor: palette.soft }]}>
                <View style={styles.summaryItem}>
                  <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>Full name</Text>
                  <Text style={{ color: palette.ink, fontSize: 18, fontFamily: TYPOGRAPHY.uiBold }}>{onboarding.fullName}</Text>
                </View>
                <View style={[styles.divider, { backgroundColor: palette.line }]} />
                <View style={styles.summaryItem}>
                  <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>Email address</Text>
                  <Text style={{ color: palette.ink, fontSize: 18, fontFamily: TYPOGRAPHY.uiBold }}>{onboarding.email}</Text>
                </View>
              </View>

              <AccessibleButton
                label="Confirm & set password"
                onPress={() => void handleManualStepSubmit('confirm')}
                rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
              />
              <View style={styles.editLinksRow}>
                <Pressable style={{ minHeight: 48, justifyContent: 'center' }} onPress={() => void handleManualStepSubmit('change name')} accessibilityRole="button" accessibilityLabel="Change name">
                  <Text style={{ color: palette.brand, fontSize: 14, fontFamily: TYPOGRAPHY.uiSemiBold }}>Change name</Text>
                </Pressable>
                <Pressable style={{ minHeight: 48, justifyContent: 'center' }} onPress={() => void handleManualStepSubmit('change email')} accessibilityRole="button" accessibilityLabel="Change email">
                  <Text style={{ color: palette.brand, fontSize: 14, fontFamily: TYPOGRAPHY.uiSemiBold }}>Change email</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {onboarding.step === 'create_password' ? (
            <View style={styles.stepBody}>
              <View style={[styles.securityBanner, { backgroundColor: palette.soft }]}>
                <ShieldCheck size={20} color={palette.brand} weight="fill" />
                <Text style={{ color: palette.ink, flex: 1, fontSize: 13, lineHeight: 19, fontFamily: TYPOGRAPHY.uiRegular }}>
                  Microphone is off on this step. Enter your password securely using your phone keypad.
                </Text>
              </View>

              <View style={styles.passwordWrap}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  placeholder="At least 8 characters"
                  placeholderTextColor={palette.muted}
                  accessibilityLabel="Create password, minimum 8 characters"
                  style={[
                    styles.input,
                    styles.passwordInput,
                    {
                      color: palette.ink,
                      borderColor: palette.line,
                      backgroundColor: palette.paper,
                      fontSize: sizes.body + 1,
                      fontFamily: TYPOGRAPHY.uiRegular,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  style={styles.eyeBtn}
                >
                  {showPassword ? (
                    <EyeSlash size={20} color={palette.muted} />
                  ) : (
                    <Eye size={20} color={palette.muted} />
                  )}
                </Pressable>
              </View>

              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                autoComplete="new-password"
                autoCapitalize="none"
                accessibilityLabel="Confirm password"
                placeholder="Re-enter password"
                placeholderTextColor={palette.muted}
                style={[styles.input, { color: palette.ink, borderColor: palette.line, fontSize: sizes.body }]}
              />
              <AccessibleButton
                label={submitting ? 'Creating account…' : 'Create account'}
                disabled={submitting}
                onPress={handleCreateAccount}
                rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
              />
              <AccessibleButton
                label="Back to email"
                variant="ghost"
                onPress={() => void handleManualStepSubmit('go back')}
              />
            </View>
          ) : null}

          <View style={styles.signInFooter}>
            <AccessibleButton
              label="Already have an account? Sign in"
              variant="ghost"
              onPress={() => {
                void stopVoiceSession();
                router.replace('/auth/login');
              }}
            />
          </View>
        </View>
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  choiceStack: {
    gap: 14,
    paddingTop: 8,
  },
  choiceHint: {
    lineHeight: 20,
    marginBottom: 8,
  },
  progressiveContainer: {
    gap: 18,
  },
  progressHeader: {
    gap: 8,
  },
  progressMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressSegments: {
    flexDirection: 'row',
    gap: 6,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  voiceHeaderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  voiceStrip: {
    borderRadius: 16,
    padding: 16,
    gap: 14,
  },
  voiceTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  voiceTextCol: {
    flex: 1,
    gap: 4,
  },
  orbSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  voicePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
  },
  voiceLinkBtn: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginLeft: 'auto',
  },
  alertStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
  },
  promptLead: {
    marginTop: 2,
  },
  stepBody: {
    gap: 14,
  },
  input: {
    minHeight: TOUCH_TARGETS.minControlHeight + 8,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 16,
  },
  passwordWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 52,
  },
  eyeBtn: {
    position: 'absolute',
    right: 6,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmValueWrap: {
    padding: 18,
    borderRadius: 16,
    gap: 6,
  },
  summaryBlock: {
    padding: 18,
    borderRadius: 16,
    gap: 14,
  },
  summaryItem: {
    gap: 4,
  },
  divider: {
    height: 1,
  },
  editLinksRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 28,
    paddingVertical: 6,
  },
  securityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
  },
  signInFooter: {
    paddingTop: 8,
  },
});
