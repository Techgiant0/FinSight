import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle } from 'phosphor-react-native';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { isSupabaseConfigured, supabase } from '../../src/lib/supabase.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { palette } = useFinSight();
  const cloudConfigured = isSupabaseConfigured();

  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useScreenContext({
    screenId: 'reset_password',
    title: 'Reset Password',
    summary: 'Enter your recovery code and choose a new password.',
    availableActions: ['Enter recovery code', 'Enter new password', 'Confirm password', 'Save password'],
    validationError: error,
    nextStepHint: 'Enter your 6-digit recovery code from email and a new password of at least 8 characters.',
    requiresAuth: true,
  });

  const handleSave = async () => {
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    if (cloudConfigured && supabase) {
      setBusy(true);
      try {
        let { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) {
          const cleanEmail = email.trim().toLowerCase();
          if (!cleanEmail || recoveryCode.length < 6) {
            setError('Enter your account email and 6-digit recovery code from your inbox.');
            return;
          }
          const verified = await supabase.auth.verifyOtp({
            email: cleanEmail,
            token: recoveryCode,
            type: 'recovery',
          });
          if (verified.error || !verified.data.session) {
            setError(verified.error?.message ?? 'Invalid or expired recovery code.');
            return;
          }
        }
        const { error: updErr } = await supabase.auth.updateUser({ password: newPassword });
        if (updErr) {
          setError(updErr.message);
          return;
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to update password.');
        return;
      } finally {
        setBusy(false);
      }
    }
    setDone(true);
  };

  return (
    <ScreenShell showAssistantBar={false} title="Set new password" subtitle="Enter your email recovery code and choose a strong password.">
      {cloudConfigured ? (
        <>
          <View style={styles.field}>
            <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>Account email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder="you@example.com"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Account email address"
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            />
          </View>
          <View style={styles.field}>
            <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>Recovery code (from email)</Text>
            <TextInput
              value={recoveryCode}
              onChangeText={(t) => setRecoveryCode(t.replace(/\D/g, '').slice(0, 10))}
              keyboardType="number-pad"
              placeholder="6-digit recovery code"
              placeholderTextColor={palette.muted}
              accessibilityLabel="6-digit password recovery code"
              style={[styles.input, { color: palette.ink, borderColor: palette.line, fontFamily: TYPOGRAPHY.numericBold }]}
            />
          </View>
        </>
      ) : null}

      <View style={styles.field}>
        <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>New password</Text>
        <TextInput
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
          placeholder="At least 8 characters"
          placeholderTextColor={palette.muted}
          accessibilityLabel="New password"
          style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
        />
      </View>

      <View style={styles.field}>
        <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>Confirm password</Text>
        <TextInput
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          placeholder="Re-enter password"
          placeholderTextColor={palette.muted}
          accessibilityLabel="Confirm new password"
          style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
        />
      </View>

      {error ? <Text accessibilityLiveRegion="assertive" style={{ color: palette.errorText }}>{error}</Text> : null}

      {done ? (
        <View style={[styles.successBox, { backgroundColor: palette.successBg }]} accessibilityLiveRegion="polite">
          <CheckCircle size={20} color={palette.successText} weight="fill" />
          <Text style={{ color: palette.successText, fontFamily: TYPOGRAPHY.uiMedium, flex: 1 }}>
            Password updated cleanly. You can sign in now.
          </Text>
        </View>
      ) : null}

      {!done ? (
        <AccessibleButton label={busy ? 'Updating…' : 'Update password'} disabled={busy} onPress={handleSave} />
      ) : (
        <AccessibleButton label="Back to sign in" onPress={() => router.replace('/auth/login')} />
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 52, fontSize: 16 },
  successBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14, borderRadius: 10 },
});
