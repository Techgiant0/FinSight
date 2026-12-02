import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';
import { NumericKeypad } from '../../src/components/NumericKeypad.tsx';

export default function PinSetupScreen() {
  const router = useRouter();
  const { sdk, palette } = useFinSight();
  const setPinConfigured = useAppStore((s) => s.setPinConfigured);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useScreenContext({
    screenId: 'pin_setup',
    title: 'Set Transaction PIN',
    summary: 'Choose a 4-digit PIN to authorise simulated transfers.',
    availableActions: ['Enter 4-digit PIN', 'Save PIN'],
    validationError: error,
    nextStepHint: 'Use the secure keypad to choose 4 digits (e.g. 1234 for demo), then tap Save PIN & personalise.',
    requiresAuth: true,
  });

  const handleSave = async () => {
    if (pin.length !== 4 || saving) return;
    setError('');
    setSaving(true);
    try {
      await bankingSimulator.setupTransactionPin(pin);
      setPinConfigured(true);
      void sdk.coordinator.announce({ text: 'Transaction PIN saved securely.', priority: 'interrupt' });
      router.push('/auth/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save PIN.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenShell showAssistantBar={false}
      title="Set transaction PIN"
      subtitle="Choose 4 demo digits (e.g. 1234). Never use a real bank PIN."
      footer={
        <AccessibleButton
          label={saving ? 'Saving PIN…' : 'Save PIN & personalise'}
          disabled={pin.length !== 4 || saving}
          onPress={handleSave}
        />
      }
    >
      <View accessible accessibilityLabel={`${pin.length} of 4 PIN digits entered`} style={styles.pinRow}>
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
