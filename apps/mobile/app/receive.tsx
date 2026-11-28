import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, Copy, ShieldCheck } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { nairaToKobo } from '@finsight/shared-types';
import { bankingSimulator, isCloudBackendActive } from '../src/lib/bankingClient.ts';
import { useAppStore } from '../src/store/useAppStore.ts';
import { ScreenShell } from '../src/components/ScreenShell.tsx';

export default function ReceiveMoneyScreen() {
  const queryClient = useQueryClient();
  const { sdk, palette } = useFinSight();
  const demoPreset = useAppStore((s) => s.demoPreset);
  const pushNotification = useAppStore((s) => s.pushNotification);
  const [notice, setNotice] = useState('');

  const { data: accounts } = useQuery({
    queryKey: ['accounts', demoPreset],
    queryFn: () => bankingSimulator.getAccounts(),
  });
  const account = accounts?.[0];
  const localDemo = !isCloudBackendActive();

  useScreenContext({
    screenId: 'receive',
    title: 'Receive Money',
    summary: 'Review or copy your simulated account details.',
    availableActions: localDemo ? ['Copy account details', 'Simulate incoming transfer'] : ['Copy account details'],
  });

  const handleCopy = async () => {
    if (!account) return;
    try {
      await Clipboard.setStringAsync(`FinSight Demo · ${account.accountName} · ${account.accountNumber}`);
      setNotice('Demo account details copied.');
    } catch {
      setNotice(`Demo account number: ${account.accountNumber}`);
    }
  };

  const handleSimulateIncoming = async () => {
    const tx = await bankingSimulator.simulateIncomingCredit({
      senderName: 'Bola Ogunleye',
      amountKobo: nairaToKobo('15000'),
      narration: 'Simulated incoming deposit',
    });
    await queryClient.invalidateQueries({ queryKey: ['accounts'] });
    await queryClient.invalidateQueries({ queryKey: ['transactions'] });
    pushNotification({
      category: 'incoming',
      title: 'Incoming transfer received',
      body: `Bola Ogunleye sent ₦15,000.00 (${tx.reference}).`,
    });
    setNotice('Simulated incoming transfer of ₦15,000.00 credited!');
    await sdk.coordinator.announce({
      text: 'Incoming simulated transfer of fifteen thousand naira from Bola Ogunleye received.',
      priority: 'interrupt',
      containsSensitiveInfo: true,
    });
  };

  return (
    <ScreenShell title="Receive money" subtitle="Share these demo account details.">
      <View style={[styles.card, { backgroundColor: palette.soft }]}>
        <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
          Account number
        </Text>
        <Text
          selectable
          style={[styles.accountNum, { color: palette.ink, fontFamily: TYPOGRAPHY.numericBold }]}
        >
          {account?.accountNumber ?? 'Account number unavailable'}
        </Text>
        <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiMedium }}>
          {account?.accountName ?? 'Simon Samuel'} · FinSight Demo
        </Text>
      </View>

      <AccessibleButton
        label="Copy account details"
        variant="secondary"
        leftIcon={<Copy size={18} color={palette.ink} />}
        disabled={!account}
        onPress={handleCopy}
      />

      {localDemo ? <AccessibleButton
        label="Simulate incoming transfer (+₦15,000.00)"
        variant="accent"
        leftIcon={<ArrowDownLeft size={18} color={palette.onAccent} />}
        onPress={handleSimulateIncoming}
      /> : null}

      {notice ? (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          {notice}
        </Text>
      ) : null}

      <View style={styles.noteRow}>
        <ShieldCheck size={17} color={palette.muted} />
        <Text style={{ color: palette.muted, fontSize: 13, flex: 1, fontFamily: TYPOGRAPHY.uiRegular }}>
          This is not a live bank account. Do not send real money to these details.
        </Text>
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    padding: 24,
    gap: 10,
  },
  accountNum: {
    fontSize: 34,
    letterSpacing: 2,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
});

