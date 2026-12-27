import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';
import { nairaToKobo } from '@finsight/shared-types';
import { refreshAccount } from '../../src/lib/accountSync.ts';
import { useBillAttempt } from '../../src/lib/useBillAttempt.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { bankingSimulator, isCloudBackendActive } from '../../src/lib/bankingClient.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

const DISCOS = ['EKEDC Prepaid', 'IKEDC Prepaid', 'AEDC Prepaid', 'IBEDC Prepaid'];

export default function ElectricityBillScreen() {
  const queryClient = useQueryClient();
  const { sdk, palette } = useFinSight();
  const [disco, setDisco] = useState(DISCOS[0]!);
  const [meter, setMeter] = useState('');
  const [amount, setAmount] = useState('');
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

  const attempt = useBillAttempt();
  const handlePay = async () => {
    if (!/^\d{6,15}$/.test(meter) || pin.length !== 4) {
      setError('Enter a valid meter number and your 4-digit transaction PIN.');
      return;
    }
    const key = attempt.begin(JSON.stringify([disco, meter, amount]));
    if (!key) return;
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
        idempotencyKey: key,
        authorization: { method: 'pin', pin },
      });
      if (!attempt.current()) return;
      attempt.complete();
      void refreshAccount(queryClient);
      setPin('');
      if (!isCloudBackendActive()) useAppStore.getState().pushNotification({
        category: 'outgoing', transactionId: res.transaction.id,
        title: 'Electricity payment simulated', body: res.receiptSummaryText,
      });
      const msg = res.receiptSummaryText + ' Simulated payment only. No electricity token is issued.';
      setResultMsg(msg);
      void sdk.coordinator.announce({ text: msg, priority: 'interrupt', containsSensitiveInfo: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Electricity payment failed');
    } finally {
      setPin('');
      attempt.finish();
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
              accessibilityRole="radio"
              aria-checked={active}
              accessibilityState={{ checked: active }}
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

      {error ? <Text accessibilityLiveRegion="assertive" style={{ color: palette.errorText }}>{error}</Text> : null}
      {resultMsg ? <Text accessibilityLiveRegion="polite" style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }}>{resultMsg}</Text> : null}

      <AccessibleButton label="Pay electricity bill" disabled={attempt.busy} onPress={handlePay} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  chip: { paddingHorizontal: 14, minHeight: TOUCH_TARGETS.minControlHeight, borderWidth: 1, borderRadius: 10, justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 52, fontSize: 16 },
});

