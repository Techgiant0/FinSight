import { FinSightError } from '@finsight/shared-types';
import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle, WarningCircle } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';
import { BankBadge } from '../../src/components/BankBadge.tsx';

export default function RecipientDetailsScreen() {
  const router = useRouter();
  const { palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);

  const selectedBank = useAppStore((s) => s.transferDraft.selectedBank);
  const accountNumber = useAppStore((s) => s.transferDraft.accountNumber);
  const resolvedRecipient = useAppStore((s) => s.transferDraft.resolvedRecipient);
  const saveBeneficiary = useAppStore((s) => s.transferDraft.saveBeneficiary);
  const setAccountNumber = useAppStore((s) => s.setAccountNumber);
  const setResolvedRecipient = useAppStore((s) => s.setResolvedRecipient);
  const setSaveBeneficiary = useAppStore((s) => s.setSaveBeneficiary);
  const [error, setError] = useState('');

  useScreenContext({
    screenId: 'transfer_recipient',
    title: 'Recipient Details',
    summary: `Selected bank ${selectedBank.shortName}. Enter the 10-digit Nigerian account number.`,
    availableActions: ['Change bank', 'Enter 10-digit account number', 'Continue to amount'],
  });

  useEffect(() => {
    let active = true;
    setError('');
    const digits = accountNumber.replace(/\D/g, '');
    if (digits.length === 10) {
      bankingSimulator
        .resolveBeneficiary({ accountNumber: digits, bankCode: selectedBank.code })
        .then((res) => {
          if (active) {
            setResolvedRecipient(res);
            setError('');
          }
        })
        .catch((err) => {
          if (active) {
            setResolvedRecipient(null);
            setError(err instanceof FinSightError ? err.userMessage : 'Unable to verify account number. Check the bank and try again.');
          }
        });
    } else {
      setResolvedRecipient(null);
    }
    return () => {
      active = false;
    };
  }, [accountNumber, selectedBank.code, setResolvedRecipient]);

  return (
    <ScreenShell
      title="Recipient details"
      subtitle="Enter the 10-digit account number for this transfer."
      footer={
        <AccessibleButton
          label="Continue"
          disabled={!resolvedRecipient}
          onPress={() => router.push('/transfer/amount')}
          rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
        />
      }
    >
      {/* Selected bank summary */}
      <View style={[styles.bankSummary, { backgroundColor: palette.soft }]}>
        <BankBadge bank={selectedBank} />
        <View style={styles.bankInfo}>
          <Text style={[styles.bankName, { color: palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
            {selectedBank.shortName}
          </Text>
          <Text style={[styles.bankSub, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
            {selectedBank.name}
          </Text>
        </View>
        <Pressable
          onPress={() => router.back()}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Change bank"
          style={styles.changeBtn}
        >
          <Text style={[styles.changeText, { color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
            Change bank
          </Text>
        </Pressable>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: palette.ink, fontSize: sizes.label, fontFamily: TYPOGRAPHY.uiMedium }]}>
          Account number
        </Text>
        <TextInput
          value={accountNumber}
          onChangeText={(txt) => setAccountNumber(txt.replace(/\D/g, '').slice(0, 10))}
          keyboardType="number-pad"
          maxLength={10}
          placeholder="10-digit account number"
          placeholderTextColor={palette.muted}
          accessibilityLabel="10-digit Nigerian account number"
          style={[
            styles.input,
            {
              color: palette.ink,
              borderColor: palette.line,
              borderWidth: palette.highContrast ? 2 : 1,
              fontSize: sizes.body,
              fontFamily: TYPOGRAPHY.numericBold,
            },
          ]}
        />
        <Text style={[styles.hint, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
          {selectedBank.code === '999001'
            ? 'Use the account number from the recipient’s signed-in FinSight profile.'
            : 'External payment simulation only. Choose FinSight to credit a registered user.'}
        </Text>
      </View>

      {resolvedRecipient ? (
        <View
          accessibilityLiveRegion="polite"
          style={[styles.verifiedBox, { backgroundColor: palette.soft, borderColor: palette.brand }]}
        >
          <CheckCircle size={24} color={palette.brand} weight="fill" />
          <View style={styles.verifiedText}>
            <Text style={[styles.verifiedName, { color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }]}>
              {resolvedRecipient.accountName}
            </Text>
            <Text style={[styles.verifiedMeta, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
              {selectedBank.code === '999001' ? 'Registered FinSight recipient'
                : resolvedRecipient.isKnownBeneficiary ? 'Saved external demo recipient' : 'Simulated external recipient'}
            </Text>
          </View>
        </View>
      ) : null}

      {resolvedRecipient && !resolvedRecipient.isKnownBeneficiary ? (
        <View style={styles.saveRow}>
          <Text style={[styles.saveLabel, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>
            Save as beneficiary
          </Text>
          <Switch
            value={saveBeneficiary}
            onValueChange={setSaveBeneficiary}
            accessibilityLabel="Save recipient as a beneficiary"
          />
        </View>
      ) : null}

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
  bankSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 10,
  },
  bankInfo: { flex: 1, gap: 2 },
  bankName: { fontSize: 15 },
  bankSub: { fontSize: 12 },
  changeBtn: { minHeight: TOUCH_TARGETS.minControlHeight, justifyContent: 'center', paddingHorizontal: 6 },
  changeText: { fontSize: 13 },
  fieldGroup: { gap: 8 },
  label: {},
  input: {
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 54,
  },
  hint: { fontSize: 13 },
  verifiedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
  },
  verifiedText: { flex: 1, gap: 2 },
  verifiedName: { fontSize: 16 },
  verifiedMeta: { fontSize: 12 },
  saveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TOUCH_TARGETS.minControlHeight,
  },
  saveLabel: { fontSize: 15 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 14,
    borderRadius: 10,
  },
});

