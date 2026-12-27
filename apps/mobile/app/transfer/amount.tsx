import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, WarningCircle } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { formatNaira, nairaToKobo } from '@finsight/shared-types';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';
import { NumericKeypad } from '../../src/components/NumericKeypad.tsx';

export default function TransferAmountScreen() {
  const router = useRouter();
  const { palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);

  const draft = useAppStore((s) => s.transferDraft);
  const demoPreset = useAppStore((s) => s.demoPreset);
  const setAmountInput = useAppStore((s) => s.setAmountInput);
  const setNarration = useAppStore((s) => s.setNarration);
  const setTransferPreview = useAppStore((s) => s.setTransferPreview);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState('');

  const { data: accounts } = useQuery({
    queryKey: ['accounts', demoPreset],
    queryFn: () => bankingSimulator.getAccounts(),
  });
  const primaryAccount = accounts?.[0];
  const recipientName = draft.resolvedRecipient?.accountName ?? 'recipient';

  useScreenContext({
    screenId: 'transfer_amount',
    title: `Send to ${recipientName}`,
    summary: `Enter the transfer amount in Naira and an optional note.`,
    availableActions: ['Enter amount', 'Add note', 'Review transfer'],
  });

  const parsedAmountKobo = (() => {
    try {
      return draft.amountInput ? nairaToKobo(draft.amountInput) : 0;
    } catch {
      return 0;
    }
  })();

  const handleReview = async () => {
    if (preparing) return;
    if (!primaryAccount) return setError('Account unavailable. Check your connection and try again.');
    if (!draft.resolvedRecipient || draft.resolvedRecipient.accountNumber !== draft.accountNumber ||
        draft.resolvedRecipient.bankCode !== draft.selectedBank.code) {
      return setError('Go back and verify the recipient and bank first.');
    }
    if (parsedAmountKobo <= 0) {
      setError('Enter an amount above ₦0.00.');
      return;
    }
    try {
      setPreparing(true);
      const preview = await bankingSimulator.prepareTransfer({
        senderAccountId: primaryAccount.id,
        recipientAccountNumber: draft.accountNumber,
        recipientBankCode: draft.selectedBank.code,
        recipientName,
        amountKobo: parsedAmountKobo,
        narration: draft.narration,
        saveBeneficiary: draft.saveBeneficiary,
      });
      if (useAppStore.getState().transferDraft !== draft) {
        setError('Details changed. Review the updated transfer again.');
        return;
      }
      setTransferPreview(preview);
      setError('');
      router.push('/transfer/review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to prepare transfer');
    } finally {
      setPreparing(false);
    }
  };

  return (
    <ScreenShell
      title={`Send to ${recipientName}`}
      subtitle={`${draft.selectedBank.shortName} · ${draft.accountNumber}`}
      footer={
        <AccessibleButton
          label={preparing ? "Checking transfer…" : "Review transfer"}
          disabled={preparing}
          onPress={handleReview}
          rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
        />
      }
    >
      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: palette.ink, fontSize: sizes.label, fontFamily: TYPOGRAPHY.uiMedium }]}>
          Amount (NGN)
        </Text>
        <View
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={`Transfer amount ${formatNaira(parsedAmountKobo)}`}
          style={[styles.amountBox, { borderColor: palette.line, borderWidth: palette.highContrast ? 2 : 1 }]}
        >
          <Text style={[styles.amountDisplay, { color: palette.ink, fontSize: sizes.entryAmount, fontFamily: TYPOGRAPHY.numericBold }]}>
            {formatNaira(parsedAmountKobo)}
          </Text>
        </View>
        <Text style={[styles.hint, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
          Available balance: {primaryAccount ? formatNaira(primaryAccount.availableBalanceKobo) : 'Unavailable'} · Simulated fee: {formatNaira(draft.selectedBank.code === '999001' ? 0 : 1000)}
        </Text>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: palette.ink, fontSize: sizes.label, fontFamily: TYPOGRAPHY.uiMedium }]}>
          Note (optional)
        </Text>
        <TextInput
          value={draft.narration}
          onChangeText={setNarration}
          placeholder="What is this for?"
          placeholderTextColor={palette.muted}
          accessibilityLabel="Transaction note"
          style={[
            styles.noteInput,
            {
              color: palette.ink,
              borderColor: palette.line,
              borderWidth: palette.highContrast ? 2 : 1,
              fontSize: sizes.body,
              fontFamily: TYPOGRAPHY.uiRegular,
            },
          ]}
        />
      </View>

      <NumericKeypad value={draft.amountInput} onChange={setAmountInput} />

      {error ? (
        <View accessibilityLiveRegion="assertive" style={[styles.errorBox, { backgroundColor: palette.errorBg }]}>
          <WarningCircle size={20} color={palette.errorText} />
          <Text style={{ color: palette.errorText, fontFamily: TYPOGRAPHY.uiMedium, flex: 1 }}>{error}</Text>
        </View>
      ) : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  fieldGroup: { gap: 8 },
  label: {},
  amountBox: {
    borderRadius: 10,
    padding: 14,
  },
  amountDisplay: {
    letterSpacing: -1,
  },
  hint: { fontSize: 13 },
  noteInput: {
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 14,
    borderRadius: 10,
  },
});

