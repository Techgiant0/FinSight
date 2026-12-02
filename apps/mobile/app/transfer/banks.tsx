import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle, MagnifyingGlass, UserCircle } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';
import { BankBadge } from '../../src/components/BankBadge.tsx';

export default function BankSelectionScreen() {
  const router = useRouter();
  const { palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const [search, setSearch] = useState('');

  const selectedBank = useAppStore((s) => s.transferDraft.selectedBank);
  const setSelectedBank = useAppStore((s) => s.setSelectedBank);
  const setAccountNumber = useAppStore((s) => s.setAccountNumber);
  const setResolvedRecipient = useAppStore((s) => s.setResolvedRecipient);

  const { data: banks = [] } = useQuery({
    queryKey: ['banks'],
    queryFn: () => bankingSimulator.getBanks(),
  });
  const { data: beneficiaries = [] } = useQuery({
    queryKey: ['beneficiaries'],
    queryFn: () => bankingSimulator.getBeneficiaries(),
  });

  useScreenContext({
    screenId: 'transfer_banks',
    title: 'Select a bank or beneficiary',
    summary: 'Choose a saved beneficiary or pick the recipient bank in Nigeria.',
    availableActions: ['Search banks', 'Pick saved beneficiary', 'Continue to recipient details'],
  });

  const filteredBanks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return banks;
    return banks.filter(
      (b) => b.shortName.toLowerCase().includes(q) || b.name.toLowerCase().includes(q),
    );
  }, [banks, search]);

  return (
    <ScreenShell
      title="Select a bank"
      subtitle="Choose a saved beneficiary or the recipient’s bank in Nigeria."
      footer={
        <AccessibleButton
          label="Continue"
          onPress={() => router.push('/transfer/recipient')}
          rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
        />
      }
    >
      {/* Saved beneficiaries quick strip */}
      <View style={styles.section}>
        <Text
          accessibilityRole="header"
          style={[styles.sectionTitle, { color: palette.muted, fontFamily: TYPOGRAPHY.uiSemiBold }]}
        >
          Saved beneficiaries
        </Text>
        <View style={styles.benList}>
          {beneficiaries.slice(0, 3).map((b) => (
            <Pressable
              key={b.id}
              onPress={() => {
                const matchBank = banks.find((bk) => bk.code === b.bankCode) ?? selectedBank;
                setSelectedBank(matchBank);
                setAccountNumber(b.accountNumber);
                setResolvedRecipient({
                  accountNumber: b.accountNumber,
                  bankCode: b.bankCode,
                  bankName: b.bankName,
                  accountName: b.name,
                  isKnownBeneficiary: true,
                  beneficiaryId: b.id,
                });
                router.push('/transfer/amount');
              }}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`Send to ${b.name}, ${b.bankName}, account ending ${b.accountNumber.slice(-4)}`}
              style={[styles.benChip, { backgroundColor: palette.soft, borderColor: palette.line }]}
            >
              <UserCircle size={20} color={palette.brand} />
              <View style={styles.benTextCol}>
                <Text style={[styles.benName, { color: palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
                  {b.name}
                </Text>
                <Text style={[styles.benSub, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
                  {b.bankName} · {b.accountNumber}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Search banks */}
      <View style={[styles.searchBox, { borderColor: palette.line }]}>
        <MagnifyingGlass size={20} color={palette.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search banks"
          placeholderTextColor={palette.muted}
          accessibilityLabel="Search banks"
          style={[styles.searchInput, { color: palette.ink, fontSize: sizes.body, fontFamily: TYPOGRAPHY.uiRegular }]}
        />
      </View>

      {/* Bank rows */}
      <View style={styles.bankList}>
        {filteredBanks.map((b) => {
          const isSelected = selectedBank.code === b.code;
          return (
            <Pressable
              key={b.code}
              onPress={() => setSelectedBank(b)}
              accessible
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${b.shortName}, ${b.name}`}
              style={[
                styles.bankRow,
                {
                  borderColor: isSelected ? palette.brand : palette.line,
                  borderWidth: palette.highContrast || isSelected ? 2 : 1,
                  backgroundColor: isSelected ? palette.soft : 'transparent',
                },
              ]}
            >
              <BankBadge bank={b} />
              <View style={styles.bankTextCol}>
                <Text style={[styles.bankShort, { color: palette.ink, fontSize: sizes.body, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
                  {b.shortName}
                </Text>
                <Text style={[styles.bankLegal, { color: palette.muted, fontSize: sizes.caption, fontFamily: TYPOGRAPHY.uiRegular }]}>
                  {b.code === '999001' ? `${b.name} · Free (₦0.00 fee)` : b.name}
                </Text>
              </View>
              {isSelected ? <CheckCircle size={24} color={palette.brand} weight="fill" /> : null}
            </Pressable>
          );
        })}
        {filteredBanks.length === 0 ? (
          <Text style={{ color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }}>
            No banks found. Try another name.
          </Text>
        ) : null}
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: { fontSize: 13 },
  benList: { gap: 8 },
  benChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: TOUCH_TARGETS.minControlHeight + 4,
  },
  benTextCol: { flex: 1, gap: 2 },
  benName: { fontSize: 15 },
  benSub: { fontSize: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  searchInput: { flex: 1, minHeight: 48 },
  bankList: { gap: 10 },
  bankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    minHeight: TOUCH_TARGETS.bankRowHeight,
  },
  bankTextCol: { flex: 1, gap: 2 },
  bankShort: {},
  bankLegal: {},
});

