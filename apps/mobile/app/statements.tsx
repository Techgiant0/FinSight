import React from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Receipt, ShareNetwork, SpeakerHigh } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { formatNaira } from '@finsight/shared-types';
import { bankingSimulator } from '../src/lib/bankingClient.ts';
import { useAppStore } from '../src/store/useAppStore.ts';
import { ScreenShell } from '../src/components/ScreenShell.tsx';
import { TransactionRow } from '../src/components/TransactionRow.tsx';
import { useRouter } from 'expo-router';

export default function StatementsScreen() {
  const router = useRouter();
  const { sdk, palette } = useFinSight();
  const demoPreset = useAppStore((s) => s.demoPreset);
  const setSelectedTransaction = useAppStore((s) => s.setSelectedTransaction);

  const { data: statement } = useQuery({
    queryKey: ['statement', demoPreset],
    queryFn: () =>
      bankingSimulator.getStatement('acc_demo_ngn', '2026-11-01T00:00:00Z', '2026-11-30T23:59:59Z'),
  });

  useScreenContext({
    screenId: 'statements',
    title: 'Account Statements',
    summary: statement?.accessibleTextSummary ?? 'Simulated account statement for November 2026.',
    availableActions: ['Read statement summary aloud', 'Share text statement'],
    nextStepHint: 'Tap Read statement summary aloud to hear your opening and closing balances.',
  });

  return (
    <ScreenShell title="Account statements" subtitle="Review your simulated account activity.">
      {statement ? (
        <>
          <View style={[styles.card, { backgroundColor: palette.soft }]}>
            <Receipt size={30} color={palette.brand} />
            <Text style={{ color: palette.ink, fontSize: 19, fontFamily: TYPOGRAPHY.uiBold }}>
              November 2026
            </Text>
            <Text style={{ color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }}>
              Opening balance: {formatNaira(statement.openingBalanceKobo)}
            </Text>
            <Text style={{ color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }}>
              Total received: {formatNaira(statement.totalCreditsKobo)} · Debited: {formatNaira(statement.totalDebitsKobo)}
            </Text>
            <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiBold }}>
              Closing demo balance: {formatNaira(statement.closingBalanceKobo)}
            </Text>
          </View>

          <AccessibleButton
            label="Read statement summary aloud"
            variant="secondary"
            leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
            onPress={() =>
              sdk.coordinator.announce({ text: statement.accessibleTextSummary, priority: 'interrupt' })
            }
          />
          <AccessibleButton
            label="Share accessible text statement"
            variant="secondary"
            leftIcon={<ShareNetwork size={18} color={palette.ink} />}
            onPress={() => Share.share({ message: statement.accessibleTextSummary, title: 'FinSight Statement' })}
          />

          <View>
            {statement.transactions.map((tx) => (
              <TransactionRow
                key={tx.id}
                transaction={tx}
                onPress={(item) => {
                  setSelectedTransaction(item);
                  router.push('/transaction-detail');
                }}
              />
            ))}
          </View>
        </>
      ) : null}

      <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiRegular }}>
        Sample statement preview. An official bank statement is not issued by this demo.
      </Text>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    padding: 20,
    gap: 8,
  },
});

