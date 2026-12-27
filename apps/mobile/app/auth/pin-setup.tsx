import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';
import { NumericKeypad } from '../../src/components/NumericKeypad.tsx';

export default function PinSetupScreen() {
  const router = useRouter();
  const { sdk, palette } = useFinSight();
  const setPinConfigured = useAppStore((s) => s.setPinConfigured);
  const [pin, setPin] = useState('');
  const [first, setFirst] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useScreenContext({
    screenId: 'pin_setup',
    title: 'Set Transaction PIN',
    summary: 'Choose a 4-digit PIN to authorise simulated transfers.',
    availableActions: ['Enter 4-digit PIN', 'Save PIN'],
    validationError: error,
    nextStepHint: first ? 'Repeat the same four digits and select Save PIN.' : 'Choose four digits on the keypad, then select Continue.',
    requiresAuth: true,
  });

  const handleSave = async () => {
    if (pin.length !== 4 || saving) return;
    setError('');
    if (!first) {
      setFirst(pin);
      setPin('');
      return;
    }
    if (pin !== first) {
      setFirst('');
      setPin('');
      setError('PINs did not match. Choose a PIN again.');
      return;
    }
    setSaving(true);
    try {
      await bankingSimulator.setupTransactionPin(pin);
      setPinConfigured(true);
      void sdk.coordinator.announce({ text: 'Transaction PIN saved securely.', priority: 'interrupt' });
      setPin('');
      setFirst('');
      router.replace('/auth/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save PIN.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenShell showAssistantBar={false}
      title={first ? 'Confirm transaction PIN' : 'Set transaction PIN'}
      subtitle={first ? 'Enter the same four digits again.' : 'Choose four digits for this simulation. Never use your real bank PIN.'}
      footer={
        <AccessibleButton
          label={saving ? 'Saving PIN…' : first ? 'Save PIN & personalise' : 'Continue'}
          disabled={pin.length !== 4 || saving}
          onPress={handleSave}
        />
      }
    >
      <Text accessibilityLiveRegion="polite" style={{ color: palette.ink }}>
        {first ? 'Confirm your PIN' : 'Choose your PIN'} · {pin.length} of 4 digits entered
      </Text>
      <View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden style={styles.pinRow}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.pinBox, { borderColor: palette.line }]}>
            <Text style={{ color: palette.ink, fontSize: 28 }}>{pin.length > i ? '•' : ''}</Text>
          </View>
        ))}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="assertive" style={{ color: palette.errorText, textAlign: 'center' }}>
          {error}
        </Text>
      ) : null}
      <NumericKeypad value={pin} onChange={setPin} secure />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  pinRow: { flexDirection: 'row', justifyContent: 'center', gap: 14, marginVertical: 14 },
  pinBox: { width: 56, height: 60, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
