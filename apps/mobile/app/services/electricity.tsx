import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';
import { nairaToKobo } from '@finsight/shared-types';
import { bankingSimulator, isCloudBackendActive } from '../../src/lib/bankingClient.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

const DISCOS = ['EKEDC Prepaid', 'IKEDC Prepaid', 'AEDC Prepaid', 'IBEDC Prepaid'];

export default function ElectricityBillScreen() {
  const queryClient = useQueryClient();
  const { sdk, palette } = useFinSight();
  const [disco, setDisco] = useState(DISCOS[0]!);
  const [meter, setMeter] = useState('45021983412');
  const [amount, setAmount] = useState('5000');
  const [pin, setPin] = useState('');
  const [resultMsg, setResultMsg] = useState('');
  const [error, setError] = useState('');

  useScreenContext({
    screenId: 'electricity',
    title: 'Electricity Bill Payment',
    summary: 'Pay simulated Nigerian DISCO prepaid electricity bills.',
    availableActions: ['Choose DISCO', 'Enter meter number', 'Enter amount', 'Pay with PIN'],
    nextStepHint: 'Select your electricity DISCO, check the meter number and amount, then enter your PIN in the masked field.',
    validationError: error,
    requiresAuth: true,
  });

  const handlePay = async () => {
    setError('');
    setResultMsg('');
    try {
      const [account] = await bankingSimulator.getAccounts();
      if (!account) throw new Error('No active simulated account is available.');
      const res = await bankingSimulator.payBill({
        accountId: account.id,
        serviceType: 'electricity',
        providerName: disco,
        customerIdentifier: meter,
        amountKobo: nairaToKobo(amount),
        planName: `${disco} Token`,
        idempotencyKey: `bill_elec_${Date.now()}`,
        authorization: { method: 'pin', pin },
      });
      await queryClient.invalidateQueries({ queryKey: ['accounts'] });
      await queryClient.invalidateQueries({ queryKey: ['transactions'] });
      setPin('');
      const msg = `${res.receiptSummaryText} Demo token: 4821-9034-1120-5582-3319.`;
      setResultMsg(msg);
      await sdk.coordinator.announce({ text: msg, priority: 'interrupt', containsSensitiveInfo: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Electricity payment failed');
    }
  };

  return (
    <ScreenShell showAssistantBar={false} title="Electricity bills" subtitle="Simulated Nigerian DISCO payment.">
      <View style={styles.list}>
        {DISCOS.map((d) => {
          const active = disco === d;
          return (
            <Pressable
              key={d}
              onPress={() => setDisco(d)}
              style={[
                styles.chip,
                { borderColor: active ? palette.brand : palette.line, backgroundColor: active ? palette.soft : 'transparent' },
              ]}
            >
              <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold }}>{d}</Text>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        value={meter}
        onChangeText={setMeter}
        keyboardType="number-pad"
        placeholder="Meter number"
        accessibilityLabel="Electricity meter number"
        style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
      />
      <TextInput
        value={amount}
        onChangeText={setAmount}
        keyboardType="number-pad"
        placeholder="Amount in Naira"
        accessibilityLabel="Amount in Naira"
        style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
      />
      <TextInput
        value={pin}
        onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 4))}
        keyboardType="number-pad"
        secureTextEntry
        placeholder={isCloudBackendActive() ? "Enter your 4-digit PIN" : "Enter demo PIN"}
        accessibilityLabel="4-digit transaction PIN"
        style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
      />

      {error ? <Text style={{ color: palette.errorText }}>{error}</Text> : null}
      {resultMsg ? <Text style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }}>{resultMsg}</Text> : null}

      <AccessibleButton label="Pay electricity bill" onPress={handlePay} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  chip: { paddingHorizontal: 14, minHeight: TOUCH_TARGETS.minControlHeight, borderWidth: 1, borderRadius: 10, justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 52, fontSize: 16 },
});

