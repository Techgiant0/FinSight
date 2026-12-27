import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle, Receipt, ShareNetwork, WarningCircle } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { formatNaira } from '@finsight/shared-types';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function TransferOutcomeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ status?: string }>();
  const { palette } = useFinSight();
  const lastResult = useAppStore((s) => s.transferDraft.lastResult);
  const lastFailureReason = useAppStore((s) => s.transferDraft.lastFailureReason);
  const preview = useAppStore((s) => s.transferDraft.preview);
  const setSelectedTransaction = useAppStore((s) => s.setSelectedTransaction);
  const setSimulateNextFailure = useAppStore((s) => s.setSimulateNextFailure);

  const isSuccess = params.status === 'success' && Boolean(lastResult);

  useScreenContext({
    screenId: isSuccess ? 'transfer_success' : 'transfer_failed',
    title: isSuccess ? 'Transfer Successful' : 'Transfer Not Completed',
    summary: isSuccess && lastResult
      ? `${formatNaira(lastResult.transaction.amountKobo)} sent to ${lastResult.transaction.counterpartyName}.`
      : lastFailureReason ?? 'No money was debited.',
    availableActions: isSuccess ? ['View receipt', 'Share receipt', 'Done'] : ['Review details', 'Back home'],
    nextStepHint: isSuccess
      ? 'Tap View receipt to inspect or hear the full transaction receipt, or tap Done to return home.'
      : 'No money was debited. Tap Back home or Review details to adjust the transfer.',
  });

  const handleShare = async () => {
    if (!lastResult) return;
    await Share.share({
      message: lastResult.receiptSummaryText,
      title: 'FinSight Transfer Receipt',
    });
  };

  return (
    <ScreenShell
      title={isSuccess ? 'Transfer successful' : 'Transfer not completed'}
      showBack={false}
      footer={
        <View style={styles.footerRow}>
          {isSuccess && lastResult ? (
            <>
              <View style={styles.half}>
                <AccessibleButton
                  label="View receipt"
                  variant="secondary"
                  leftIcon={<Receipt size={18} color={palette.ink} />}
                  onPress={() => {
                    setSelectedTransaction(lastResult.transaction);
                    router.replace('/transaction-detail');
                  }}
                />
              </View>
              <View style={styles.half}>
                <AccessibleButton label="Done" onPress={() => router.replace('/(tabs)')} />
              </View>
            </>
          ) : (
            <>
              <View style={styles.half}>
                <AccessibleButton
                  label="Review details"
                  variant="secondary"
                  onPress={() => {
                    setSimulateNextFailure(false);
                    router.replace('/transfer/banks');
                  }}
                />
              </View>
              <View style={styles.half}>
                <AccessibleButton label="Back home" onPress={() => router.replace('/(tabs)')} />
              </View>
            </>
          )}
        </View>
      }
    >
      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.hero,
          { backgroundColor: isSuccess ? palette.successBg : palette.errorBg },
        ]}
      >
        {isSuccess ? (
          <CheckCircle size={60} color={palette.successText} weight="fill" />
        ) : (
          <WarningCircle size={60} color={palette.errorText} weight="fill" />
        )}
        <Text
          style={[
            styles.amount,
            {
              color: isSuccess ? palette.successText : palette.errorText,
              fontFamily: TYPOGRAPHY.numericBold,
            },
          ]}
        >
          {formatNaira(isSuccess && lastResult ? lastResult.transaction.amountKobo : preview?.amountKobo ?? 0)}
        </Text>
        <Text style={{ color: isSuccess ? palette.successText : palette.errorText, fontFamily: TYPOGRAPHY.uiMedium }}>
          {isSuccess && lastResult
            ? `Sent to ${lastResult.transaction.counterpartyName}`
            : 'No money was debited.'}
        </Text>
      </View>

      {isSuccess && lastResult ? (
        <>
          <View style={[styles.details, { backgroundColor: palette.soft }]}>
            {[
              ['Bank', lastResult.transaction.counterpartyBankName ?? 'Demo Bank'],
              ['Fee', formatNaira(lastResult.transaction.feeKobo)],
              ['New balance', formatNaira(lastResult.updatedBalance.availableBalanceKobo)],
              ['Reference', lastResult.transaction.reference],
            ].map(([k, v]) => (
              <View key={k} style={styles.row}>
                <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>{k}</Text>
                <Text style={{ color: palette.ink, fontSize: 15, fontFamily: TYPOGRAPHY.uiSemiBold }}>{v}</Text>
              </View>
            ))}
          </View>
          <AccessibleButton
            label="Share accessible receipt"
            variant="secondary"
            leftIcon={<ShareNetwork size={18} color={palette.ink} />}
            onPress={handleShare}
          />
        </>
      ) : (
        <Text style={{ color: palette.muted, fontSize: 15, lineHeight: 22, fontFamily: TYPOGRAPHY.uiRegular }}>
          {lastFailureReason ?? 'We could not complete this simulated transfer. Check the details before trying again.'}
        </Text>
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    borderRadius: 14,
    gap: 10,
  },
  amount: { fontSize: 34, letterSpacing: -1 },
  details: {
    borderRadius: 12,
    padding: 18,
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  half: { flex: 1 },
});

