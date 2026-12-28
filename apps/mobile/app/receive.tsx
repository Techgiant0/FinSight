import { useScreenContext } from '../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, Copy, ShareNetwork, ShieldCheck, SpeakerHigh } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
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
    summary: account
      ? `Your simulated FinSight account number is ${account.accountNumber}.`
      : 'Review, copy, share, or hear your simulated account details.',
    availableActions: localDemo
      ? ['Copy account details', 'Share account details', 'Read account number aloud', 'Simulate incoming transfer']
      : ['Copy account details', 'Share account details', 'Read account number aloud'],
  });

  const handleCopy = async () => {
    if (!account) return;
    try {
      await Clipboard.setStringAsync(account.accountNumber);
      setNotice(`Simulated account number ${account.accountNumber} copied.`);
    } catch {
      setNotice(`Simulated account number: ${account.accountNumber}`);
    }
  };

  const handleShare = async () => {
    if (!account) return;
    await Share.share({
      title: 'FinSight Simulated Account Details',
      message: `FinSight Simulated Account (Demo Only)\nName: ${account.accountName}\nBank: FinSight Simulated Bank (999001)\nAccount Number: ${account.accountNumber}\nNote: ${localDemo ? 'Practice number only. Cannot receive transfers.' : 'Simulated funds only.'}`,
    });
  };

  const handleReadAloud = async () => {
    if (!account) return;
    await sdk.coordinator.announce({
      text: `Your FinSight simulated account number is ${account.accountNumber}. This is a simulated demo account not connected to real banks.`,
      priority: 'interrupt',
      containsSensitiveInfo: false,
    });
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
      transactionId: tx.id,
      title: 'Incoming transfer received',
      body: `Bola Ogunleye sent ₦15,000.00 (${tx.reference}).`,
    });
    setNotice('Simulated incoming transfer of ₦15,000.00 credited!');
    if (!sdk.getPreferences().spokenPaymentAlerts) await sdk.coordinator.announce({
      text: 'Incoming simulated transfer of fifteen thousand naira from Bola Ogunleye received.',
      priority: 'interrupt',
      containsSensitiveInfo: true,
    });
  };

  return (
    <ScreenShell title="Account & receive details" subtitle={localDemo ? "Offline practice account. Sign in to receive transfers from registered FinSight users." : "Share this simulated FinSight number with another registered FinSight user."}>
      <View style={[styles.card, { backgroundColor: palette.soft }]}>
        <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
          {localDemo ? 'Practice number only' : 'FinSight account number · Free internal transfers'}
        </Text>
        <Text
          selectable
          style={[styles.accountNum, { color: palette.ink, fontFamily: TYPOGRAPHY.numericBold }]}
        >
          {account?.accountNumber ?? 'Account number unavailable'}
        </Text>
        <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiMedium }}>
          {account?.accountName ?? 'Account unavailable'} · FinSight Simulated Bank
        </Text>
      </View>

      <AccessibleButton
        label="Copy account number"
        variant="secondary"
        leftIcon={<Copy size={18} color={palette.ink} />}
        disabled={!account}
        onPress={handleCopy}
      />

      <AccessibleButton
        label="Share account details"
        variant="secondary"
        leftIcon={<ShareNetwork size={18} color={palette.ink} />}
        disabled={!account}
        onPress={handleShare}
      />

      <AccessibleButton
        label="Read account number aloud"
        variant="secondary"
        leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
        disabled={!account}
        onPress={handleReadAloud}
      />

      {localDemo ? (
        <AccessibleButton
          label="Simulate incoming transfer (+₦15,000.00)"
          variant="accent"
          leftIcon={<ArrowDownLeft size={18} color={palette.onAccent} />}
          onPress={handleSimulateIncoming}
        />
      ) : null}

      {notice ? (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          {notice}
        </Text>
      ) : null}

      <View style={styles.noteRow}>
        <ShieldCheck size={17} color={palette.muted} />
        <Text style={{ color: palette.muted, fontSize: 13, flex: 1, fontFamily: TYPOGRAPHY.uiRegular }}>
          Simulated FinSight account and funds only. Not connected to NIBSS or real banking networks.
        </Text>
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    padding: 24,
    gap: 8,
    alignItems: 'center',
  },
  accountNum: {
    fontSize: 30,
    letterSpacing: 2,
  },
  noteRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
});
