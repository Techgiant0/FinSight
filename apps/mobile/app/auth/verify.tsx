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
  const params = useLocalSearchParams<{ email?: string; fullName?: string }>();
  const { sdk, palette } = useFinSight();
  const signInUser = useAppStore((s) => s.signInUser);
  const cloudConfigured = isSupabaseConfigured();

  const [code, setCode] = useState(cloudConfigured ? '' : '482910');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const email = typeof params.email === 'string' ? params.email : '';
  const fullName = typeof params.fullName === 'string' ? params.fullName : 'FinSight User';

  useScreenContext({
    screenId: 'verify_email',
    title: 'Verify Email',
    summary: cloudConfigured
      ? `Enter the 6-digit verification code sent to ${email || 'your email'}.`
      : 'Enter the 6-digit verification code (demo code prefilled: 482910).',
    availableActions: ['Verify code', 'Resend code'],
    validationError: error,
    nextStepHint: 'Enter the 6-digit code from your inbox, then tap Verify and continue.',
  });

  const handleVerify = async () => {
    setError('');
    setNotice('');
    if (!cloudConfigured || !supabase || !email) {
      router.push('/auth/pin-setup');
      return;
    }
    setBusy(true);
    try {
      const { data, error: verifyErr } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: 'signup',
      });
      if (verifyErr || !data.user) {
        const msg = verifyErr?.message ?? 'Invalid or expired verification code.';
        setError(msg);
        void sdk.coordinator.announce({ text: msg, priority: 'interrupt' });
        return;
      }
      signInUser(fullName, data.user.email ?? email, true);
      router.replace('/auth/pin-setup');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setError('');
    if (!cloudConfigured || !supabase || !email) {
      setNotice('Demo verification code 482910 re-sent.');
      return;
    }
    const { error: resendErr } = await supabase.auth.resend({ type: 'signup', email });
    if (resendErr) {
      setError(resendErr.message);
    } else {
      setNotice(`Verification email re-sent to ${email}.`);
    }
  };

  return (
    <ScreenShell showAssistantBar={false}
      title="Verify your email"
      subtitle={
        cloudConfigured
          ? `Enter the 6-digit code sent to ${email || 'your inbox'}.`
          : 'Enter the 6-digit code sent to your email (demo code: 482910).'
      }
    >
      <View style={styles.field}>
        <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>Verification code</Text>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
          secureTextEntry
          textContentType="oneTimeCode"
          keyboardType="number-pad"
          placeholder="6-digit code"
          placeholderTextColor={palette.muted}
          accessibilityLabel="6-digit email verification code"
          style={[styles.input, { color: palette.ink, borderColor: palette.line, fontFamily: TYPOGRAPHY.numericBold }]}
        />
      </View>

      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: palette.brand }}>{notice}</Text> : null}
      {error ? <Text accessibilityLiveRegion="assertive" style={{ color: palette.errorText }}>{error}</Text> : null}

      <AccessibleButton
        label={busy ? 'Verifying…' : 'Verify and continue'}
        disabled={code.length !== 6 || busy}
        onPress={handleVerify}
      />
      <AccessibleButton label="Resend verification code" variant="secondary" onPress={handleResend} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 54, fontSize: 22, letterSpacing: 4 },
});
