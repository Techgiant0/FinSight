import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle } from 'phosphor-react-native';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { isSupabaseConfigured, createRecoveryClient } from '../../src/lib/supabase.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; code?: string }>();
  const { palette } = useFinSight();
  const cloudConfigured = isSupabaseConfigured();

  const [supabase] = useState(createRecoveryClient);
  const linkCode = typeof params.code === 'string' ? params.code : '';
  const [verified, setVerified] = useState(false);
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
    nextStepHint: linkCode || verified
      ? 'Type a new password of at least 8 characters and confirm it.'
      : 'Enter your recovery code from email and a new password of at least 8 characters.',
    requiresAuth: true,
  });

  const handleSave = async () => {
    if (busy || done) return;
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    if (!cloudConfigured || !supabase) {
      setError('Password recovery requires a connected account.');
      return;
    }
    setBusy(true);
    try {
      if (!verified) {
        if (!linkCode && (!email.trim() || recoveryCode.length < 6)) {
          setError('Enter your email address and the recovery code from your inbox.');
          return;
        }
        const result = linkCode
          ? await supabase.auth.exchangeCodeForSession(linkCode)
          : await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: recoveryCode, type: 'recovery' });
        if (result.error || !result.data.session) {
          setError('This recovery link or code is invalid or expired. Request another on this phone.');
          return;
        }
        setVerified(true);
        setRecoveryCode('');
      }
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setDone(true);
      void supabase.auth.signOut({ scope: 'local' });
    } catch {
      setError('Could not confirm the update. Check your connection and sign in again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenShell showAssistantBar={false} title="Set new password" subtitle={linkCode ? "Choose a strong password to finish recovery." : "Enter the recovery code and choose a strong password."}>
      {cloudConfigured && !linkCode && !verified ? (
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
              secureTextEntry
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
            Password updated. You can sign in now.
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
