import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { isSupabaseConfigured, supabase } from '../../src/lib/supabase.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { email: emailParam } = useLocalSearchParams<{ email?: string }>();
  const { sdk, palette } = useFinSight();
  const signInUser = useAppStore((s) => s.signInUser);
  const cloudConfigured = isSupabaseConfigured();

  const [code, setCode] = useState(cloudConfigured ? '' : '482910');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [action, setAction] = useState<'verify' | 'resend' | null>(null);

  const email = typeof emailParam === 'string' ? emailParam : '';
  const canVerify = cloudConfigured ? Boolean(email) && code.length >= 6 : code === '482910';
  const instructions = cloudConfigured
    ? email
      ? `Enter the numeric verification code sent to ${email}. If your email has a confirmation link instead of a numeric code, tap the link first and then tap Sign in below.`
      : 'Return to sign in to continue verifying your email address.'
    : 'Use the prefilled demo verification code.';

  useScreenContext({
    screenId: 'verify_email',
    title: 'Verify Email',
    summary: instructions,
    availableActions: ['Verify code', 'Resend code', 'Sign in'],
    validationError: error,
    nextStepHint: 'Enter the code from your inbox, then tap Verify and continue.',
    requiresAuth: true,
  });

  const handleVerify = async () => {
    if (action || !canVerify) return;
    setError('');
    setNotice('');
    if (!supabase) {
      router.push('/auth/pin-setup');
      return;
    }
    setAction('verify');
    try {
      let result = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: 'signup',
      });
      if (result.error) {
        // Fallback if token was issued as a generic email OTP
        result = await supabase.auth.verifyOtp({
          email,
          token: code,
          type: 'email',
        });
      }
      const { data, error: verifyErr } = result;
      if (verifyErr || !data.session) {
        const msg = verifyErr?.message ?? 'Invalid or expired verification code.';
        setError(msg);
        void sdk.coordinator.announce({ text: msg, priority: 'interrupt' });
        return;
      }
      const user = data.session.user;
      const fullName = String(user.user_metadata?.full_name ?? user.email?.split('@')[0] ?? 'FinSight User');
      signInUser(fullName, user.email ?? email, true);
      router.replace('/auth/pin-setup');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setAction(null);
    }
  };

  const handleResend = async () => {
    if (action || (cloudConfigured && !email)) return;
    setError('');
    setNotice('');
    if (!supabase) {
      setCode('482910');
      setNotice('The demo code has been filled in.');
      return;
    }
    setAction('resend');
    try {
      const { error: resendErr } = await supabase.auth.resend({ type: 'signup', email });
      if (resendErr) {
        setError(
          resendErr.message.toLowerCase().includes('rate limit')
            ? 'Email rate limit reached (Supabase free built-in SMTP allows 2 emails/hour). Configure Custom SMTP or disable Confirm Email in Supabase Dashboard.'
            : resendErr.message,
        );
      } else {
        setCode('');
        setNotice('Resend request accepted. Check your inbox and spam folder. If you already opened a confirmation link, try signing in.');
      }
    } catch {
      setError('Could not resend the verification email. Try again.');
    } finally {
      setAction(null);
    }
  };

  return (
    <ScreenShell showAssistantBar={false}
      title="Verify your email"
      subtitle={instructions}
    >
      <View style={styles.field}>
        <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>Verification code</Text>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 10))}
          secureTextEntry
          textContentType="oneTimeCode"
          keyboardType="number-pad"
          placeholder="Verification code"
          placeholderTextColor={palette.muted}
          accessibilityLabel="Email verification code"
          style={[styles.input, { color: palette.ink, borderColor: palette.line, fontFamily: TYPOGRAPHY.numericBold }]}
        />
      </View>

      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: palette.brand }}>{notice}</Text> : null}
      {error ? <Text accessibilityLiveRegion="assertive" style={{ color: palette.errorText }}>{error}</Text> : null}

      <AccessibleButton
        label={action === 'verify' ? 'Verifying…' : 'Verify and continue'}
        disabled={!canVerify || action !== null}
        onPress={handleVerify}
      />
      <AccessibleButton
        label={action === 'resend' ? 'Resending…' : 'Resend verification code'}
        variant="secondary"
        disabled={action !== null || (cloudConfigured && !email)}
        onPress={handleResend}
      />
      {cloudConfigured ? (
        <AccessibleButton label="Sign in to an existing account" variant="secondary" onPress={() => router.replace('/auth/login')} />
      ) : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 54, fontSize: 22, letterSpacing: 4 },
});
