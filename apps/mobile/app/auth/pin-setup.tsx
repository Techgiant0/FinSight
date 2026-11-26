import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';
import { NumericKeypad } from '../../src/components/NumericKeypad.tsx';

export default function PinSetupScreen() {
  const router = useRouter();
  const { palette } = useFinSight();
  const setPinConfigured = useAppStore((s) => s.setPinConfigured);
  const [pin, setPin] = useState('');

  useScreenContext({
    screenId: 'pin_setup',
    title: 'Set Transaction PIN',
    summary: 'Choose a 4-digit PIN to authorise simulated transfers.',
    availableActions: ['Enter 4-digit PIN', 'Save PIN'],
  });

  return (
    <ScreenShell
      title="Set transaction PIN"
      subtitle="Choose 4 demo digits (e.g. 1234). Never use a real bank PIN."
      showAssistantChip={false}
      footer={
        <AccessibleButton
          label="Save PIN & personalise"
          disabled={pin.length !== 4}
          onPress={() => {
            setPinConfigured(true);
            router.push('/auth/onboarding');
          }}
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
      <NumericKeypad value={pin} onChange={setPin} secure />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  pinRow: { flexDirection: 'row', justifyContent: 'center', gap: 14, marginVertical: 14 },
  pinBox: { width: 56, height: 60, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});

