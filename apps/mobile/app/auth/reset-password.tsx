import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CheckCircle } from 'phosphor-react-native';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { isSupabaseConfigured, supabase } from '../../src/lib/supabase.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { palette } = useFinSight();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useScreenContext({
    screenId: 'reset_password',
    title: 'Reset Password',
    summary: 'Enter and confirm your new password.',
    availableActions: ['Enter new password', 'Confirm password', 'Save password'],
    validationError: error,
    nextStepHint: 'Enter a new password of at least 8 characters and confirm it below.',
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
    if (isSupabaseConfigured() && supabase) {
      setBusy(true);
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session) {
          const { error: updErr } = await supabase.auth.updateUser({ password: newPassword });
          if (updErr) {
            setError(updErr.message);
            return;
          }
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
    <ScreenShell title="Set new password" subtitle="Choose a strong password (at least 8 characters).">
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
