import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ResolvedBeneficiary } from '@finsight/banking-contracts';
import { FinSightError } from '@finsight/shared-types';
import { Trash } from 'phosphor-react-native';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function BeneficiariesScreen() {
  const queryClient = useQueryClient();
  const { palette } = useFinSight();
  const [name, setName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');

  const [bankCode, setBankCode] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [resolved, setResolved] = useState<ResolvedBeneficiary | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: banks = [], isError: bankError, refetch: reloadBanks } = useQuery({
    queryKey: ['banks'], queryFn: () => bankingSimulator.getBanks(),
  });
  const selected = banks.find(bank => bank.code === bankCode);
  const { data: beneficiaries = [], isError, isPending, refetch } = useQuery({
    queryKey: ['beneficiaries'],
    queryFn: () => bankingSimulator.getBeneficiaries(),
  });

  useScreenContext({
    screenId: 'beneficiaries',
    title: 'Saved Beneficiaries',
    summary: `You have ${beneficiaries.length} saved Nigerian beneficiaries.`,
    availableActions: ['Add beneficiary', 'Remove beneficiary'],
    nextStepHint: 'Review your saved recipients or add a new trusted 10-digit account below.',
  });

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      await task();
    } catch (err) {
      setNotice(err instanceof FinSightError ? err.userMessage : 'Could not update recipients. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = () => run(async () => {
    if (!selected || accountNumber.length !== 10) {
      setNotice('Select a bank and enter all ten digits of the account number.');
      return;
    }
    if (!resolved) {
      const match = await bankingSimulator.resolveBeneficiary({ bankCode, accountNumber });
      setResolved(match);
      return;
    }
    await bankingSimulator.addBeneficiary({
      name: resolved.accountName, alias: name.trim() || undefined,
      accountNumber: resolved.accountNumber, bankCode: resolved.bankCode,
      bankName: resolved.bankName, isTrusted: true,
    });
    setName('');
    setAccountNumber('');
    setResolved(null);
    await queryClient.invalidateQueries({ queryKey: ['beneficiaries'] });
    setNotice('Recipient saved.');
  });

  return (
    <ScreenShell title="Saved beneficiaries" subtitle="Save a recipient for faster manual and voice transfers.">
      {isPending ? <Text style={{ color: palette.ink }}>Loading recipients…</Text>
        : isError ? <AccessibleButton label="Could not load recipients. Retry" onPress={() => void refetch()} />
        : !beneficiaries.length ? <Text style={{ color: palette.ink }}>No saved recipients yet.</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: palette.ink }}>{notice}</Text> : null}
      {beneficiaries.map((b) => (
        <View key={b.id} style={[styles.row, { borderBottomColor: palette.line }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiBold }}>{b.name}</Text>
            <Text style={{ color: palette.muted, fontSize: 13 }}>
              {b.alias ? b.alias + ' · ' : ''}{b.bankName} · {b.accountNumber}
            </Text>
          </View>
          <AccessibleButton
            label={'Remove ' + b.name}
            disabled={busy}
            variant="ghost"
            leftIcon={<Trash size={16} color={palette.errorText} />}
            onPress={() => void run(async () => {
              await bankingSimulator.removeBeneficiary(b.id);
              await queryClient.invalidateQueries({ queryKey: ['beneficiaries'] });
              setNotice('Recipient removed.');
            })}
          />
        </View>
      ))}

      <View style={styles.form}>
        <Text accessibilityRole="header" style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Add beneficiary</Text>
        {bankError ? <AccessibleButton label="Could not load banks. Retry" onPress={() => void reloadBanks()} /> : (
          <AccessibleButton label={selected ? 'Change bank. ' + selected.shortName : 'Choose a bank'}
            disabled={busy || banks.length === 0} variant="secondary" onPress={() => setSelecting(!selecting)} />
        )}
        {selecting ? banks.map(bank => (
          <AccessibleButton key={bank.code} variant="ghost" label={bank.shortName} disabled={busy}
            onPress={() => { setBankCode(bank.code); setSelecting(false); setResolved(null); setNotice(''); }} />
        )) : null}
        <TextInput value={accountNumber} editable={!busy}
          onChangeText={(t) => { setAccountNumber(t.replace(/\D/g, '').slice(0, 10)); setResolved(null); setNotice(''); }}
          keyboardType="number-pad" accessibilityLabel="10-digit account number" placeholder="10-digit account number"
          placeholderTextColor={palette.muted} style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
        />
        {resolved ? (
          <>
            <Text accessibilityLiveRegion="polite" style={{ color: palette.ink }}>
              {resolved.accountName} · {resolved.bankName} · {resolved.bankCode === '999001' ? 'Registered account' : 'External simulation'}
            </Text>
            <TextInput value={name} onChangeText={setName} editable={!busy} maxLength={40}
              accessibilityLabel="Nickname (optional)" placeholder="Nickname (optional)" placeholderTextColor={palette.muted}
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          </>
        ) : null}
        <AccessibleButton disabled={busy || selecting} label={busy ? 'Please wait…' : resolved ? 'Save beneficiary' : 'Check recipient'} onPress={handleAdd} />
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, alignItems: 'stretch', paddingVertical: 12, borderBottomWidth: 1 },
  form: { gap: 10, marginTop: 10 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 50, fontSize: 16 },
});

