import React from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CheckCircle, ShareNetwork, SpeakerHigh } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { formatNaira, koboToSpokenNaira } from '@finsight/shared-types';
import { useAppStore } from '../src/store/useAppStore.ts';
import { ScreenShell } from '../src/components/ScreenShell.tsx';

export default function TransactionDetailScreen() {
  const router = useRouter();
  const { sdk, palette } = useFinSight();
  const tx = useAppStore((s) => s.selectedTransaction);

  useScreenContext({
    screenId: 'transaction_detail',
    title: 'Transaction Details',
    summary: tx
      ? `${tx.direction === 'credit' ? 'Received' : 'Sent'} ${koboToSpokenNaira(tx.amountKobo)} ${tx.direction === 'credit' ? 'from' : 'to'} ${tx.counterpartyName}.`
      : 'No transaction selected.',
    availableActions: ['Read receipt aloud', 'Share receipt', 'Explain this transaction'],
    selectedTransaction: tx ?? undefined,
  });

  if (!tx) {
    return (
      <ScreenShell title="Transaction details" subtitle="No transaction selected.">
        <AccessibleButton label="Back to activity" onPress={() => router.replace('/(tabs)/activity')} />
      </ScreenShell>
    );
  }

  const receiptText = [
    `FinSight Simulated Receipt`,
    `Reference: ${tx.reference}`,
    `${tx.direction === 'credit' ? 'From' : 'To'}: ${tx.counterpartyName}`,
    `Amount: ${formatNaira(tx.amountKobo)}`,
    `Fee: ${formatNaira(tx.feeKobo)}`,
    `Note: ${tx.narration || 'None'}`,
    `Date: ${tx.createdAtIso.slice(0, 10)}`,
    `Status: ${tx.state} (Demo simulation)`,
  ].join('\n');

  return (
    <ScreenShell title="Transaction details">
      <View style={[styles.hero, { backgroundColor: palette.successBg }]}>
        <CheckCircle size={48} color={palette.successText} weight="fill" />
        <Text style={{ color: palette.successText, fontSize: 16, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          {tx.direction === 'credit' ? 'Received' : 'Sent'} · {tx.state}
        </Text>
        <Text style={[styles.amount, { color: palette.successText, fontFamily: TYPOGRAPHY.numericBold }]}>
          {formatNaira(tx.amountKobo)}
        </Text>
      </View>

      <View style={[styles.details, { backgroundColor: palette.soft }]}>
        {[
          [tx.direction === 'credit' ? 'From' : 'To', tx.counterpartyName],
          ['Bank', tx.counterpartyBankName ?? 'FinSight Demo'],
          ['Note', tx.narration || 'No note'],
          ['Fee', formatNaira(tx.feeKobo)],
          ['Reference', tx.reference],
          ['Date', tx.createdAtIso.slice(0, 10)],
          ['Status', `${tx.state} · Demo`],
        ].map(([k, v]) => (
          <View key={k} style={styles.row}>
            <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>{k}</Text>
            <Text style={{ color: palette.ink, fontSize: 15, fontFamily: TYPOGRAPHY.uiSemiBold }}>{v}</Text>
          </View>
        ))}
      </View>

      <AccessibleButton
        label="Read receipt aloud"
        variant="secondary"
        leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
        onPress={() =>
          sdk.coordinator.announce({
            text: `${tx.direction === 'credit' ? 'Received' : 'Sent'} ${koboToSpokenNaira(tx.amountKobo)} ${tx.direction === 'credit' ? 'from' : 'to'} ${tx.counterpartyName}. Note: ${tx.narration || 'none'}. Status: ${tx.state}.`,
            priority: 'interrupt',
          })
        }
      />

      <AccessibleButton
        label="Share accessible receipt"
        variant="secondary"
        leftIcon={<ShareNetwork size={18} color={palette.ink} />}
        onPress={() => Share.share({ message: receiptText, title: 'FinSight Receipt' })}
      />

      <AccessibleButton
        label="Back to activity"
        variant="ghost"
        onPress={() => router.replace('/(tabs)/activity')}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: 24, borderRadius: 14, gap: 8 },
  amount: { fontSize: 32, letterSpacing: -1 },
  details: { borderRadius: 12, padding: 18, gap: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
});

