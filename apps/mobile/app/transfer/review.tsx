import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRight, ShieldCheck, SpeakerHigh, Warning } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { formatNaira, koboToSpokenNaira } from '@finsight/shared-types';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function ReviewTransferScreen() {
  const router = useRouter();
  const { sdk, palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const preview = useAppStore((s) => s.transferDraft.preview);

  useScreenContext({
    screenId: 'transfer_review',
    title: 'Review Transfer',
    summary: preview
      ? `Reviewing ${koboToSpokenNaira(preview.amountKobo)} to ${preview.recipientName} at ${preview.recipientBankName}. Total debit ${koboToSpokenNaira(preview.totalDebitKobo)}.`
      : 'No pending transfer review.',
    availableActions: ['Read details aloud', 'Edit details', 'Confirm transfer'],
    nextStepHint: 'Listen carefully to the recipient, bank, amount, and warnings, then tap Confirm transfer to enter your PIN.',
  });

  if (!preview) {
    return (
      <ScreenShell title="Review transfer" subtitle="No active transfer snapshot found.">
        <AccessibleButton label="Start a transfer" onPress={() => router.replace('/transfer/banks')} />
      </ScreenShell>
    );
  }

  const handleReadAloud = async () => {
    const warningsText =
      preview.warnings.length > 0 ? ` Safety warning: ${preview.warnings.map((w) => w.message).join(' ')}` : '';
    const spoken =
      `Simulated transfer review. Send ${koboToSpokenNaira(preview.amountKobo)} to ${preview.recipientName}, ` +
      `${preview.recipientBankName}, account ${preview.recipientAccountNumber}. ` +
      `Transfer fee is ${koboToSpokenNaira(preview.feeKobo)}. Total debit is ${koboToSpokenNaira(preview.totalDebitKobo)}.${warningsText}`;
    await sdk.coordinator.announce({ text: spoken, priority: 'interrupt', containsSensitiveInfo: false });
  };

  const handleEditDetails = async () => {
    await bankingSimulator.invalidateConfirmation(preview.confirmationSessionId);
    router.back();
  };

  return (
    <ScreenShell
      title="Review transfer"
      subtitle="Check the recipient, amount and fee before you continue."
      footer={
        <View style={styles.footerWrap}>
          <AccessibleButton
            label={`Confirm ${formatNaira(preview.totalDebitKobo)}`}
            onPress={() => router.push('/transfer/pin')}
            rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
            accessibilityHint="Proceed to PIN or biometric authorisation"
          />
          <View style={styles.nextHint}>
            <ShieldCheck size={16} color={palette.muted} />
            <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
              Next: authorise with your transaction PIN
            </Text>
          </View>
        </View>
      }
    >
      {/* Deterministic Safety Warnings */}
      {preview.warnings.map((w) => (
        <View
          key={w.code}
          accessibilityRole="alert"
          style={[styles.warningCard, { backgroundColor: palette.warningBg, borderColor: palette.focusRing }]}
        >
          <Warning size={22} color={palette.warningText} weight="fill" />
          <View style={styles.warningTextCol}>
            <Text style={[styles.warningTitle, { color: palette.warningText, fontFamily: TYPOGRAPHY.uiBold }]}>
              {w.title}
            </Text>
            <Text style={[styles.warningMsg, { color: palette.warningText, fontFamily: TYPOGRAPHY.uiRegular }]}>
              {w.message}
            </Text>
          </View>
        </View>
      ))}

      <View style={[styles.detailsCard, { backgroundColor: palette.soft }]}>
        {[
          ['Recipient', preview.recipientName],
          ['Bank', preview.recipientBankName],
          ['Account number', preview.recipientAccountNumber],
          ['Narration', preview.narration],
          ['Amount', formatNaira(preview.amountKobo)],
          ['Transfer fee', formatNaira(preview.feeKobo)],
        ].map(([k, v]) => (
          <View key={k} style={styles.detailRow}>
            <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiRegular }}>{k}</Text>
            <Text style={{ color: palette.ink, fontSize: sizes.body, fontFamily: TYPOGRAPHY.uiSemiBold }}>{v}</Text>
          </View>
        ))}

        <View style={[styles.totalRow, { borderTopColor: palette.line }]}>
          <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiRegular }}>Total debit</Text>
          <Text
            style={{
              color: palette.ink,
              fontSize: 25,
              fontFamily: TYPOGRAPHY.numericBold,
              fontVariant: ['tabular-nums'],
            }}
          >
            {formatNaira(preview.totalDebitKobo)}
          </Text>
        </View>
      </View>

      <AccessibleButton
        label="Read details aloud"
        variant="secondary"
        onPress={handleReadAloud}
        leftIcon={<SpeakerHigh size={20} color={palette.ink} />}
      />

      <AccessibleButton
        label="Edit details"
        variant="secondary"
        onPress={handleEditDetails}
        accessibilityHint="Invalidates this confirmation snapshot so you can modify recipient or amount"
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  warningCard: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  warningTextCol: { flex: 1, gap: 4 },
  warningTitle: { fontSize: 14 },
  warningMsg: { fontSize: 13, lineHeight: 19 },
  detailsCard: {
    borderRadius: 12,
    padding: 18,
    gap: 14,
  },
  detailRow: { gap: 3 },
  totalRow: {
    borderTopWidth: 1,
    paddingTop: 14,
    gap: 4,
  },
  footerWrap: { gap: 10 },
  nextHint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});

