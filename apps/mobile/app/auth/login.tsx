import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useCallback, useRef, useState } from 'react';
import { Keyboard, Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle, Fingerprint, Microphone, Stop, WarningCircle } from 'phosphor-react-native';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { ACTIVE_LISTENING_STATES } from '@finsight/voice-engine';
import { isSupabaseConfigured, supabase } from '../../src/lib/supabase.ts';
import { ttsProvider } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(4, 'Enter your password.'),
});

type LoginForm = z.infer<typeof loginSchema>;

import { normalizeEmail, wantsExistingAccount } from '@finsight/accessibility-core';

export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ voice?: string }>();
  const { sdk, palette, preferences, voiceState, voiceAmplitude, isSpeechCaptureAvailable } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const enterDemoAccount = useAppStore((s) => s.enterDemoAccount);
  const signInUser = useAppStore((s) => s.signInUser);

  const passwordFocus = useRef(false);
  const autoStarted = useRef(false);
  const [bioMsg, setBioMsg] = useState('');
  const [voiceNote, setVoiceNote] = useState('');
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const isListening = ACTIVE_LISTENING_STATES.has(voiceState);
  const isBusy = voiceState === 'transcribing' || voiceState === 'processing' || voiceState === 'initializing' ||
    voiceState === 'connecting' || voiceState === 'requesting_permission';

  useScreenContext({
    screenId: 'login',
    title: 'Welcome back',
    summary: isPasswordFocused
      ? 'Masked password field focused. Microphone capture is paused.'
      : 'Speak your email address or say Create an account, Forgot password, or Explore demo.',
    availableActions: isPasswordFocused
      ? ['Enter password securely', 'Sign in']
      : ['Speak email or command', 'Sign in', 'Use biometrics', 'Forgot password', 'Explore demo'],
    validationError: bioMsg || voiceNote,
    requiresAuth: isPasswordFocused,
  });

  const handleVoiceSignInGuidance = useCallback(async () => {
    if (passwordFocus.current) return;
    Keyboard.dismiss();
    sdk.registerScreenContext({
      screenId: 'login',
      title: 'Welcome back',
      summary: 'Speak your email address or a sign-in navigation option.',
      availableActions: ['Speak email address', 'Create account', 'Explore demo', 'Forgot password'],
      requiresAuth: false,
    });

    if (isListening) {
      await sdk.stopVoiceListening();
      return;
    }

    setVoiceNote('');
    setPermissionDenied(false);

    if (!isSpeechCaptureAvailable) {
      setVoiceNote('Microphone capture is unavailable here. Enter your email and password below.');
      return;
    }

    try {
      await sdk.captureSpeechInput({
        source: 'login_voice_assist',
        purpose: 'onboarding',
        onError: (err) => {
          setPermissionDenied(err.code === 'SPEECH_PERMISSION_DENIED');
          setVoiceNote(err.userMessage);
          void sdk.coordinator.announce({ text: err.userMessage, priority: 'interrupt' });
        },
        onTranscript: async (transcript) => {
          const text = transcript.trim();
          const low = text.toLowerCase();
          if (/\b(create (?:an? )?account|sign ?up|register|new account|open an account)\b/i.test(low)) {
            await sdk.coordinator.announce({ text: 'Opening guided account creation.', priority: 'interrupt' });
            router.replace('/auth/register?voice=1');
            return;
          }
          if (/\b(forgot password|reset password)\b/i.test(low)) {
            await sdk.coordinator.announce({ text: 'Opening password recovery.', priority: 'interrupt' });
            router.push('/auth/forgot-password');
            return;
          }
          if (/\b(demo|explore demo|demo account)\b/i.test(low)) {
            await sdk.coordinator.announce({ text: 'Opening the preconfigured demo account.', priority: 'interrupt' });
            enterDemoAccount('demo');
            router.replace('/(tabs)');
            return;
          }
          const email = normalizeEmail(text, true);
          if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setValue('email', email, { shouldValidate: true });
            const msg = `Set email to ${email}. Now tap the masked password box and type your password securely — microphone is paused for passwords.`;
            setVoiceNote(msg);
            await sdk.coordinator.announce({ text: msg, priority: 'interrupt' });
            return;
          }
          if (wantsExistingAccount(low)) {
            const msg = 'You’re on Sign in. Tap the microphone to say your email, or type it below. Always type your password.';
            setVoiceNote(msg);
            await sdk.coordinator.announce({ text: msg, priority: 'interrupt' });
            return;
          }
          const helpMsg = `Say your email address, or say "Create account", "Forgot password", or "Explore demo".`;
          setVoiceNote(helpMsg);
          await sdk.coordinator.announce({ text: helpMsg, priority: 'interrupt' });
        },
      });
    } catch (err) {
      setVoiceNote(err instanceof Error ? err.message : 'Unable to start voice sign-in assistance.');
    }
  }, [enterDemoAccount, isListening, isSpeechCaptureAvailable, router, sdk, setValue]);

  const startGuide = useRef(handleVoiceSignInGuidance);
  startGuide.current = handleVoiceSignInGuidance;
  useFocusEffect(useCallback(() => {
    let active = true;
    if (params.voice === '1' && !autoStarted.current && !passwordFocus.current && isSpeechCaptureAvailable) {
      autoStarted.current = true;
      void (async () => {
        await sdk.coordinator.announce({
          text: 'Say your email address. You will type your password privately.',
          priority: 'interrupt',
        });
        await ttsProvider.waitForIdle?.(10_000);
        if (active && !passwordFocus.current) await startGuide.current();
      })();
    }
    return () => {
      active = false;
      void sdk.suspendVoiceInteraction();
    };
  }, [isSpeechCaptureAvailable, params.voice, sdk]));

  const handleBiometricLogin = async () => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) {
        setBioMsg('Biometric authentication is not available or not enrolled on this device. Use your password or demo access.');
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Sign in to FinSight Demo',
        cancelLabel: 'Use password',
      });
      if (res.success) {
        enterDemoAccount('demo');
        router.replace('/(tabs)');
      } else {
        setBioMsg('Biometric verification did not complete. Use your password or demo access.');
      }
    } catch {
      setBioMsg('Biometric verification is unavailable on this device. Use your password or demo access.');
    }
  };

  return (
    <ScreenShell showAssistantBar={false} title="Welcome back" subtitle="Use your registered email and password.">
      {/* Voice-assisted Sign-in Guidance (allows email & navigation; never captures passwords) */}
      <View
        style={[
          styles.voiceCard,
          {
            backgroundColor: isListening ? palette.brand : palette.soft,
            borderColor: isListening ? palette.accent : palette.line,
          },
        ]}
        accessibilityLiveRegion="polite"
      >
        <Text style={{ color: isListening ? palette.onBrand : palette.ink, fontSize: sizes.label, fontFamily: TYPOGRAPHY.uiBold }}>
          {isPasswordFocused
            ? 'Microphone paused during password entry'
            : isListening
              ? 'Listening… say your email address or "Create account"'
              : voiceState === 'requesting_permission'
                ? 'Confirm microphone permission…'
                : voiceState === 'transcribing'
                  ? 'Transcribing speech…'
                  : 'Voice-assisted sign-in (email & navigation only)'}
        </Text>

        {isListening ? (
          <View style={styles.meterTrack}>
            <View
              style={{
                height: 6,
                borderRadius: 3,
                width: `${Math.max(10, Math.round(voiceAmplitude * 100))}%`,
                backgroundColor: palette.accent,
              }}
            />
          </View>
        ) : null}

        {!isPasswordFocused ? (
          <AccessibleButton
            label={isListening ? 'Finish speaking' : isBusy ? 'Preparing mic…' : 'Speak email or option'}
            variant={isListening ? 'accent' : 'primary'}
            disabled={isBusy}
            leftIcon={
              isListening ? (
                <Stop size={18} color={palette.onAccent} weight="fill" />
              ) : (
                <Microphone size={18} color={palette.onBrand} weight="fill" />
              )
            }
            onPress={() => void handleVoiceSignInGuidance()}
          />
        ) : (
          <View style={styles.privacyRow}>
            <CheckCircle size={16} color={palette.brand} weight="fill" />
            <Text style={{ color: palette.muted, fontSize: 12, flex: 1 }}>
              Passwords are always entered manually on the masked keypad.
            </Text>
          </View>
        )}
      </View>

      {voiceNote ? (
        <View accessibilityLiveRegion="assertive" style={[styles.noticeCard, { backgroundColor: palette.soft, borderColor: palette.line }]}>
          <WarningCircle size={18} color={palette.ink} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: palette.ink, fontSize: 13 }}>{voiceNote}</Text>
            {permissionDenied ? (
              <View style={{ gap: 8 }}>
                <AccessibleButton label="Retry microphone" onPress={() => void handleVoiceSignInGuidance()} />
                <AccessibleButton label="Open Android Settings" variant="secondary" onPress={() => void Linking.openSettings()} />
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>Email address</Text>
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, value } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              onFocus={() => { autoStarted.current = true; void sdk.suspendVoiceInteraction(); }}
              keyboardType="email-address"
              autoCapitalize="none"
              accessibilityLabel="Email address"
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            />
          )}
        />
        {errors.email ? <Text accessibilityLiveRegion="assertive" style={{ color: palette.errorText }}>{errors.email.message}</Text> : null}
      </View>

      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>Password</Text>
        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, value } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              onFocus={() => {
                passwordFocus.current = true;
                autoStarted.current = true;
                setIsPasswordFocused(true);
                void sdk.suspendVoiceInteraction();
              }}
              onBlur={() => { passwordFocus.current = false; setIsPasswordFocused(false); }}
              secureTextEntry
              placeholder="Enter password"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Password. Microphone pauses automatically here."
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            />
          )}
        />
        {errors.password ? <Text accessibilityLiveRegion="assertive" style={{ color: palette.errorText }}>{errors.password.message}</Text> : null}
      </View>

      {bioMsg ? <Text accessibilityLiveRegion="polite" style={{ color: palette.errorText }}>{bioMsg}</Text> : null}

      <AccessibleButton
        label={signingIn ? 'Signing in…' : 'Sign in'}
        disabled={signingIn}
        onPress={handleSubmit(async (d) => {
          await sdk.suspendVoiceInteraction();
          setBioMsg('');
          if (isSupabaseConfigured() && supabase) {
            setSigningIn(true);
            try {
              const { data, error } = await supabase.auth.signInWithPassword({
                email: d.email.trim().toLowerCase(),
                password: d.password,
              });
              if (error?.code === 'email_not_confirmed') {
                router.push({ pathname: '/auth/verify', params: { email: d.email.trim().toLowerCase() } });
                return;
              }
              if (error || !data.user) {
                setBioMsg(error?.message ?? 'Invalid email or password.');
                return;
              }
              const name = String(data.user.user_metadata?.full_name ?? data.user.email?.split('@')[0] ?? 'FinSight User');
              signInUser(name, data.user.email ?? d.email, true, data.user.id);
              router.replace('/(tabs)');
              return;
            } catch (err) {
              setBioMsg(err instanceof Error ? err.message : 'Unable to reach Supabase authentication.');
              return;
            } finally {
              setSigningIn(false);
            }
          }
          setBioMsg('Sign-in is unavailable in this offline build. Choose Explore demo.');
        })}
      />
      <AccessibleButton
        label="Unlock offline demo with biometrics"
        variant="secondary"
        leftIcon={<Fingerprint size={20} color={palette.ink} />}
        onPress={handleBiometricLogin}
      />
      <AccessibleButton
        label="Forgot password"
        variant="ghost"
        onPress={() => router.push('/auth/forgot-password')}
      />
      <AccessibleButton
        label="Continue with Demo Account (₦128,450.00)"
        variant="accent"
        onPress={() => {
          enterDemoAccount('demo');
          router.replace('/(tabs)');
        }}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  voiceCard: { padding: 14, borderRadius: 12, borderWidth: 1.5, gap: 10 },
  meterTrack: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noticeCard: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 10, borderWidth: 1 },
  field: { gap: 6 },
  label: { fontSize: 14 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 52, fontSize: 16 },
});
