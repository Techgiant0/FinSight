import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';
import { formatNaira, nairaToKobo } from '@finsight/shared-types';
import { refreshAccount } from '../../src/lib/accountSync.ts';
import { useBillAttempt } from '../../src/lib/useBillAttempt.ts';
import { bankingSimulator, isCloudBackendActive } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

const NETWORKS = ['MTN', 'Airtel', 'Glo', '9mobile'];
const DATA_PLANS = [
  { label: 'Airtime (Custom)', kobo: 0 },
  { label: 'Data: 1.5GB · ₦1,000', kobo: 100_000 },
  { label: 'Data: 4.5GB · ₦2,500', kobo: 250_000 },
];

export default function AirtimeAndDataScreen() {
  const queryClient = useQueryClient();
  const { sdk, palette } = useFinSight();
  const pushNotification = useAppStore((s) => s.pushNotification);

  const [network, setNetwork] = useState('MTN');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [selectedPlan, setSelectedPlan] = useState(0);
  const [pin, setPin] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useScreenContext({
    screenId: 'airtime_data',
    title: 'Airtime & Data Purchase',
    summary: 'Buy simulated airtime or mobile data for Nigerian networks.',
    availableActions: ['Select network', 'Enter phone number', 'Enter amount', 'Pay with PIN'],
    nextStepHint: 'Choose a network, confirm phone number and amount, then enter your 4-digit PIN (never spoken aloud).',
    validationError: error,
    requiresAuth: true,
  });

  const attempt = useBillAttempt();
  const handlePay = async () => {
    if (!/^0[789][01]\d{8}$/.test(phone) || pin.length !== 4) {
      setError('Enter an 11-digit Nigerian mobile number and your 4-digit transaction PIN.');
      return;
    }
    const key = attempt.begin(JSON.stringify([network, phone, amount, selectedPlan]));
    if (!key) return;
    setError('');
    setStatus('');
    try {
      const plan = DATA_PLANS[selectedPlan];
      const amountKobo = plan && plan.kobo > 0 ? plan.kobo : nairaToKobo(amount);
      const isData = Boolean(plan && plan.kobo > 0);
      const [account] = await bankingSimulator.getAccounts();
      if (!account) throw new Error('No active simulated account is available.');
      const res = await bankingSimulator.payBill({
        accountId: account.id,
        serviceType: isData ? 'data' : 'airtime',
        providerName: network,
        customerIdentifier: phone,
        amountKobo,
        planName: isData ? plan?.label : `${network} Airtime`,
        idempotencyKey: key,
        authorization: { method: 'pin', pin },
      });
      if (!attempt.current()) return;
      attempt.complete();
      void refreshAccount(queryClient);
      if (!isCloudBackendActive()) pushNotification({
        category: 'outgoing',
        transactionId: res.transaction.id,
        title: `${network} ${isData ? 'data' : 'airtime'} succeeded`,
        body: `${formatNaira(amountKobo)} for ${phone}.`,
      });
      setPin('');
      setStatus(res.receiptSummaryText);
      void sdk.coordinator.announce({ text: res.receiptSummaryText, priority: 'interrupt', containsSensitiveInfo: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete purchase');
    } finally {
      setPin('');
      attempt.finish();
    }
  };

  return (
    <ScreenShell showAssistantBar={false} title="Airtime & mobile data" subtitle="Simulated Nigerian telco recharge.">
      <View style={styles.row}>
        {NETWORKS.map((net) => {
          const active = network === net;
          return (
            <Pressable
              key={net}
              accessibilityRole="radio"
              aria-checked={active}
              accessibilityState={{ checked: active }}
              onPress={() => setNetwork(net)}
              style={[
                styles.chip,
                { borderColor: active ? palette.brand : palette.line, backgroundColor: active ? palette.brand : 'transparent' },
              ]}
            >
              <Text style={{ color: active ? palette.onBrand : palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold }}>{net}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.planList}>
        {DATA_PLANS.map((p, idx) => (
          <Pressable
            key={p.label}
            accessibilityRole="radio"
            aria-checked={selectedPlan === idx}
            accessibilityState={{ checked: selectedPlan === idx }}
            onPress={() => setSelectedPlan(idx)}
            style={[
              styles.planChip,
              { borderColor: selectedPlan === idx ? palette.brand : palette.line, backgroundColor: selectedPlan === idx ? palette.soft : 'transparent' },
            ]}
          >
            <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <TextInput
        value={phone}
        onChangeText={value => setPhone(value.replace(/\s/g, ''))}
        keyboardType="phone-pad"
        placeholder="0803 123 4567"
        accessibilityLabel="Nigerian phone number"
        style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
      />

      {selectedPlan === 0 ? (
        <TextInput
          value={amount}
          onChangeText={setAmount}
          keyboardType="number-pad"
          placeholder="Amount in Naira"
          accessibilityLabel="Airtime amount in Naira"
          style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
        />
      ) : null}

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
      {status ? <Text accessibilityLiveRegion="polite" style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }}>{status}</Text> : null}

      <AccessibleButton label="Authorise purchase" disabled={attempt.busy} onPress={handlePay} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flex: 1,
    minWidth: 65,
    minHeight: TOUCH_TARGETS.minControlHeight,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planList: { gap: 8 },
  planChip: {
    paddingHorizontal: 14,
    minHeight: TOUCH_TARGETS.minControlHeight,
    borderWidth: 1,
    borderRadius: 10,
    justifyContent: 'center',
  },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 52, fontSize: 16 },
});

