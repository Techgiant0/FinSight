import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { CheckCircle, Microphone, SpeakerHigh, WarningCircle } from 'phosphor-react-native';
import { AccessibleOnboardingEngine } from '@finsight/accessibility-core';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { bankingSimulator, sttProvider } from '../../src/lib/bankingClient.ts';
import { isSupabaseConfigured, supabase } from '../../src/lib/supabase.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function GuidedRegisterScreen() {
  const router = useRouter();
  const { sdk, palette, preferences, isNativeSpeechAvailable } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const signInUser = useAppStore((s) => s.signInUser);

  const engine = useMemo(() => new AccessibleOnboardingEngine(), []);
  const [onboarding, setOnboarding] = useState(() => engine.getState());
  const [stepInput, setStepInput] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [micNote, setMicNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const captureGeneration = useRef(0);
  const captureActive = useRef(false);

  const stopCapture = useCallback(async () => {
    captureGeneration.current++;
    if (!captureActive.current) return;
    captureActive.current = false;
    await sttProvider.abort();
  }, []);

  useFocusEffect(useCallback(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void stopCapture();
    });
    return () => {
      subscription.remove();
      void stopCapture();
    };
  }, [stopCapture]));

  useScreenContext({
    screenId: 'register',
    title: 'Guided Account Registration',
    summary: onboarding.lastPrompt,
    availableActions: ['Speak or type your answer', 'Hear current step', 'Go back', 'Start again'],
    nextStepHint: onboarding.lastPrompt,
    validationError: onboarding.errorMessage ?? passwordError,
  });

  const speakPrompt = (text: string) => {
    void sdk.coordinator.announce({ text, priority: 'interrupt' });
  };

  const handleStepSubmit = (val: string) => {
    void stopCapture();
    const next = engine.submitSpokenOrTypedStep(val);
    setOnboarding(next);
    setStepInput('');
    speakPrompt(next.lastPrompt);
  };

  const handleVoiceForNonSensitiveField = async () => {
    if (captureActive.current) {
      await stopCapture();
      return;
    }
    setMicNote('');
    if (!isNativeSpeechAvailable) {
      setMicNote('Live mic requires an Android Dev Build / APK. Please type your answer below.');
      return;
    }
    try {
      const generation = ++captureGeneration.current;
      captureActive.current = true;
      const granted = await sttProvider.requestPermission();
      if (captureGeneration.current !== generation) return;
      if (!granted) {
        captureActive.current = false;
        setMicNote('Microphone permission denied. Type your answer below.');
        return;
      }
      await sttProvider.startListening(preferences.preferredLanguage, {
        onPartialResult: (partial) => {
          if (captureGeneration.current === generation) setStepInput(partial);
        },
        onFinalResult: (finalTranscript) => {
          if (captureGeneration.current !== generation) return;
          const trimmed = finalTranscript.trim();
          if (trimmed) {
            handleStepSubmit(trimmed);
          } else {
            setMicNote('Nothing heard clearly. Please speak again or type below.');
          }
        },
        onError: (msg) => {
          if (captureGeneration.current !== generation) return;
          captureActive.current = false;
          setMicNote(msg);
        },
      });
    } catch (err) {
      captureActive.current = false;
      setMicNote(err instanceof Error ? err.message : 'Microphone unavailable. Type your answer below.');
    }
  };

  const handleCreateAccount = async () => {
    if (submitting) return;
    if (password.length < 8) {
      const msg = 'Password must be at least 8 characters.';
      setPasswordError(msg);
      speakPrompt(msg);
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
          speakPrompt(error.message);
          return;
        }
        if (data.session?.user) {
          signInUser(fullName, email, true);
          speakPrompt('Account created. Now set your 4-digit transaction PIN.');
          router.replace('/auth/pin-setup');
          return;
        }
        speakPrompt('Account created. Check your email for the 6-digit verification code.');
        router.push({ pathname: '/auth/verify', params: { email, fullName } });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to register with Supabase.';
        setPasswordError(msg);
        speakPrompt(msg);
        return;
      } finally {
        setSubmitting(false);
      }
    }

    signInUser(fullName, email, false);
    router.push({ pathname: '/auth/verify', params: { email, fullName } });
  };

  return (
    <ScreenShell
      showAssistantBar={onboarding.step !== 'create_password'}
      title="Create your account"
      subtitle="Step-by-step accessible registration. Passwords and PINs are never spoken aloud."
    >
      {/* Spoken Guidance Card */}
      <View style={[styles.guideBox, { backgroundColor: palette.soft, borderColor: palette.line }]} accessibilityLiveRegion="polite">
        <Text style={{ color: palette.ink, fontSize: sizes.body, fontFamily: TYPOGRAPHY.uiBold }}>
          {onboarding.lastPrompt}
        </Text>
        <AccessibleButton
          label="Hear this step aloud"
          variant="secondary"
          leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
          onPress={() => speakPrompt(onboarding.lastPrompt)}
        />
      </View>

      {(onboarding.step === 'collect_name' || onboarding.step === 'collect_email') ? (
        <View style={styles.stepArea}>
          <Text style={[styles.label, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>
            {onboarding.step === 'collect_name' ? 'Full name (required for account label)' : 'Email address (for recovery & sign-in)'}
          </Text>
          <TextInput
            value={stepInput}
            onChangeText={setStepInput}
            keyboardType={onboarding.step === 'collect_email' ? 'email-address' : 'default'}
            autoCapitalize={onboarding.step === 'collect_email' ? 'none' : 'words'}
            placeholder={onboarding.step === 'collect_name' ? 'e.g. Simon Samuel' : 'e.g. simon@example.com'}
            placeholderTextColor={palette.muted}
            accessibilityLabel={onboarding.step === 'collect_name' ? 'Enter your full name' : 'Enter your email address'}
            style={[styles.input, { color: palette.ink, borderColor: palette.line, fontSize: sizes.body }]}
          />

          <AccessibleButton label="Continue" onPress={() => handleStepSubmit(stepInput)} />
          <AccessibleButton
            label={isNativeSpeechAvailable ? 'Speak answer' : 'Voice entry (requires Dev Build)'}
            variant="secondary"
            leftIcon={<Microphone size={18} color={palette.ink} />}
            onPress={handleVoiceForNonSensitiveField}
          />
          {onboarding.step === 'collect_email' ? (
            <AccessibleButton
              label="Go back to name"
              variant="ghost"
              onPress={() => handleStepSubmit('go back')}
            />
          ) : null}
        </View>
      ) : null}

      {onboarding.step === 'review_profile' ? (
        <View style={[styles.reviewCard, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Name</Text>
          <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>{onboarding.fullName}</Text>
          <Text style={{ color: palette.muted, fontSize: 13, marginTop: 8 }}>Email</Text>
          <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>{onboarding.email}</Text>

          <View style={{ gap: 10, marginTop: 12 }}>
            <AccessibleButton label="Confirm details" onPress={() => handleStepSubmit('confirm')} />
            <AccessibleButton label="Change name" variant="secondary" onPress={() => handleStepSubmit('change name')} />
            <AccessibleButton label="Change email" variant="secondary" onPress={() => handleStepSubmit('change email')} />
          </View>
        </View>
      ) : null}

      {onboarding.step === 'create_password' ? (
        <View style={styles.stepArea}>
          <View style={[styles.privacyNote, { backgroundColor: palette.soft }]}>
            <CheckCircle size={18} color={palette.brand} weight="fill" />
            <Text style={{ color: palette.ink, flex: 1, fontSize: 13 }}>
              For your security, passwords are entered using this masked field and never spoken aloud.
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
            label={submitting ? 'Creating account…' : 'Create account & verify email'}
            disabled={submitting}
            onPress={handleCreateAccount}
          />
          <AccessibleButton label="Go back to email" variant="ghost" onPress={() => handleStepSubmit('go back')} />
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
