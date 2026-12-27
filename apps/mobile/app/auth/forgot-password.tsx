import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { isSupabaseConfigured, PASSWORD_RECOVERY_REDIRECT, createRecoveryClient } from '../../src/lib/supabase.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { palette } = useFinSight();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const cloudConfigured = isSupabaseConfigured();

  useScreenContext({
    screenId: 'forgot_password',
    title: 'Password Recovery',
    summary: 'Request an accessible password reset link without visual puzzles.',
    availableActions: ['Send reset link', 'Back to sign in'],
    validationError: error,
    nextStepHint: 'Enter your registered email address and tap Send reset link.',
  });

  const handleSendReset = async () => {
    if (busy) return;
    setSent(false);
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter a valid email address first.');
      return;
    }
    const supabase = createRecoveryClient();
    if (!cloudConfigured || !supabase) {
      setError('Password recovery requires a cloud account.');
      return;
    }
    setBusy(true);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo: PASSWORD_RECOVERY_REDIRECT });
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request password reset.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenShell showAssistantBar={false} title="Recover password" subtitle="Request a reset link. Open the link on this phone.">
      <View style={styles.field}>
        <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>Email address</Text>
        <TextInput
          value={email}
          onChangeText={text => { setEmail(text); setSent(false); }}
          editable={!busy}
          keyboardType="email-address"
          autoCapitalize="none"
          placeholder="you@example.com"
          placeholderTextColor={palette.muted}
          accessibilityLabel="Account email address"
          style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
        />
      </View>

      {error ? (
        <Text accessibilityLiveRegion="assertive" style={{ color: palette.errorText, fontFamily: TYPOGRAPHY.uiMedium }}>
          {error}
        </Text>
      ) : null}

      {sent ? (
        <View style={[styles.box, { backgroundColor: palette.successBg }]} accessibilityLiveRegion="polite">
          <Text style={{ color: palette.successText, fontFamily: TYPOGRAPHY.uiMedium }}>
            If this email is registered, check your inbox. Open the link on this phone or enter the recovery code if one was provided.
          </Text>
        </View>
      ) : null}

      <AccessibleButton label={busy ? 'Sending…' : 'Send reset link'} disabled={busy} onPress={handleSendReset} />
      {sent ? (
        <AccessibleButton
          label="Enter recovery code"
          variant="accent"
          onPress={() => router.push({ pathname: '/auth/reset-password', params: { email: email.trim().toLowerCase() } })}
        />
      ) : null}
      <AccessibleButton label="Back to sign in" variant="secondary" onPress={() => router.replace('/auth/login')} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 52, fontSize: 16 },
  box: { padding: 14, borderRadius: 10 },
});
