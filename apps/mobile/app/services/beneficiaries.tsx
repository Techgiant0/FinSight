import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash } from 'phosphor-react-native';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function BeneficiariesScreen() {
  const queryClient = useQueryClient();
  const { palette } = useFinSight();
  const [name, setName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');

  const { data: beneficiaries = [] } = useQuery({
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

  const handleAdd = async () => {
    if (!name.trim() || accountNumber.replace(/\D/g, '').length !== 10) return;
    await bankingSimulator.addBeneficiary({
      name: name.trim(),
      accountNumber: accountNumber.replace(/\D/g, ''),
      bankCode: '058',
      bankName: 'GTBank',
      isTrusted: true,
    });
    setName('');
    setAccountNumber('');
    await queryClient.invalidateQueries({ queryKey: ['beneficiaries'] });
  };

  return (
    <ScreenShell title="Saved beneficiaries" subtitle="Trusted recipients for faster manual and voice transfers.">
      {beneficiaries.map((b) => (
        <View key={b.id} style={[styles.row, { borderBottomColor: palette.line }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiBold }}>{b.name}</Text>
            <Text style={{ color: palette.muted, fontSize: 13 }}>
              {b.bankName} · {b.accountNumber}
            </Text>
          </View>
          <AccessibleButton
            label="Remove"
            variant="ghost"
            leftIcon={<Trash size={16} color={palette.errorText} />}
            onPress={async () => {
              await bankingSimulator.removeBeneficiary(b.id);
              await queryClient.invalidateQueries({ queryKey: ['beneficiaries'] });
            }}
          />
        </View>
      ))}

      <View style={styles.form}>
        <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold }}>Add beneficiary (GTBank demo)</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Recipient full name"
          style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
        />
        <TextInput
          value={accountNumber}
          onChangeText={(t) => setAccountNumber(t.replace(/\D/g, '').slice(0, 10))}
          keyboardType="number-pad"
          placeholder="10-digit account number"
          style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
        />
        <AccessibleButton label="Save beneficiary" onPress={handleAdd} />
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1 },
  form: { gap: 10, marginTop: 10 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 50, fontSize: 16 },
});

