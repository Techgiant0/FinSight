import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle } from 'phosphor-react-native';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { supabase } from '../../src/lib/supabase.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const attemptedCode = useRef<string | undefined>(undefined);
  const { palette } = useFinSight();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checkingLink, setCheckingLink] = useState(Boolean(code));
  const [recoveryUserId, setRecoveryUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || typeof code !== 'string') {
      setRecoveryUserId(null);
      setError('Request a recovery email and open its link on this device.');
      setCheckingLink(false);
      return;
    }
    if (attemptedCode.current === code) return;
    attemptedCode.current = code;
    setCheckingLink(true);
    setRecoveryUserId(null);
    const client = supabase;
    const checkLink = async () => {
      let recoveredUserId: string | undefined;
      const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') recoveredUserId = session?.user.id;
      });
      try {
        const { data, error } = await client.auth.exchangeCodeForSession(code);
        if (error || !data.session || recoveredUserId !== data.session.user.id) {
          throw new Error('Invalid recovery session');
        }
        setError('');
        setRecoveryUserId(data.session.user.id);
      } catch {
        setError('This recovery link is invalid or expired. Request a new link on this device.');
      } finally {
        subscription.unsubscribe();
        setCheckingLink(false);
      }
    };
    void checkLink();
  }, [code]);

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
    if (!recoveryUserId || !supabase) {
      setError('Open your password recovery link before choosing a new password.');
      return;
    }
    setBusy(true);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || data.session?.user.id !== recoveryUserId) {
        setRecoveryUserId(null);
        setError('The recovery session ended. Request a new password reset email.');
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) {
        setError(updateError.message);
        return;
      }
    } catch {
      setError('Unable to update the password. Try again.');
      return;
    } finally {
      setBusy(false);
    }
    setDone(true);
  };

  return (
    <ScreenShell showAssistantBar={false} title="Set new password" subtitle="Choose a strong password (at least 8 characters).">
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
            Your password was updated.
          </Text>
        </View>
      ) : null}

      {!done ? (
        <AccessibleButton
          label={checkingLink ? 'Checking link…' : busy ? 'Updating…' : 'Update password'}
          disabled={checkingLink || busy || !recoveryUserId}
          onPress={handleSave}
        />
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
