import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { palette } = useFinSight();
  const [code, setCode] = useState('482910');
  const [notice, setNotice] = useState('');

  useScreenContext({
    screenId: 'verify_email',
    title: 'Verify Email',
    summary: 'Enter the 6-digit verification code (demo code prefilled: 482910).',
    availableActions: ['Verify code', 'Resend code'],
  });

  return (
    <ScreenShell title="Verify your email" subtitle="Enter the 6-digit code sent to your email (demo code: 482910)." showAssistantChip={false}>
      <View style={styles.field}>
        <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>Verification code</Text>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          accessibilityLabel="6-digit email verification code"
          style={[styles.input, { color: palette.ink, borderColor: palette.line, fontFamily: TYPOGRAPHY.numericBold }]}
        />
      </View>

      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: palette.brand }}>{notice}</Text> : null}

      <AccessibleButton
        label="Verify and continue"
        disabled={code.length !== 6}
        onPress={() => router.push('/auth/pin-setup')}
      />
      <AccessibleButton
        label="Resend verification code"
        variant="secondary"
        onPress={() => setNotice('Demo verification code 482910 re-sent.')}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 54, fontSize: 22, letterSpacing: 4 },
});

