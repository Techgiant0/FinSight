import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { formatNaira, nairaToKobo } from '@finsight/shared-types';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function BudgetsScreen() {
  const queryClient = useQueryClient();
  const { sdk, palette } = useFinSight();
  const [limitNaira, setLimitNaira] = useState('25000');

  const [notice, setNotice] = useState('');
  const { data: budgets = [], isError, refetch } = useQuery({
    queryKey: ['budgets'],
    queryFn: () => bankingSimulator.getBudgets(),
  });

  useScreenContext({
    screenId: 'budgets',
    title: 'Monthly Budgets',
    summary: `Tracking ${budgets.length} category budgets this month.`,
    availableActions: ['Read budget progress aloud', 'Update Food budget'],
    nextStepHint: 'Review each category budget bar or update your monthly Food limit below.',
  });

  const handleCreateOrUpdate = async () => {
    try {
      const limit = nairaToKobo(limitNaira);
      if (limit <= 0) throw new Error();
      await bankingSimulator.createBudget('Food', limit);
      await queryClient.invalidateQueries({ queryKey: ['budgets'] });
      setNotice('Food budget updated.');
    } catch {
      setNotice('Could not save the budget. Enter a positive amount and check your connection.');
    }
  };

  return (
    <ScreenShell title="Monthly budgets" subtitle="Simulated category spending limits and threshold alerts.">
      {isError ? <AccessibleButton label="Budgets unavailable. Retry" onPress={() => void refetch()} /> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: palette.ink }}>{notice}</Text> : null}
      {budgets.map((b) => {
        const pct = Math.round((b.spentKobo / b.limitKobo) * 100);
        const overThreshold = pct >= b.alertThresholdPercent;
        const spokenSummary = `You have used ${pct} percent of your ${b.category.toLowerCase()} budget for this month.`;
        return (
          <View
            key={b.id}
            accessible
            accessibilityLabel={spokenSummary}
            style={[styles.card, { backgroundColor: palette.soft }]}
          >
            <View style={styles.top}>
              <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>{b.category}</Text>
              <Text
                style={{
                  color: overThreshold ? palette.warningText : palette.brand,
                  fontFamily: TYPOGRAPHY.uiBold,
                }}
              >
                {pct}% used {overThreshold ? '· Alert' : ''}
              </Text>
            </View>
            <Text style={{ color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }}>
              {formatNaira(b.spentKobo)} of {formatNaira(b.limitKobo)}
            </Text>
            <View style={[styles.track, { backgroundColor: palette.paper }]}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.min(100, pct)}%`,
                    backgroundColor: overThreshold ? palette.focusRing : palette.brand,
                  },
                ]}
              />
            </View>
          </View>
        );
      })}

      <View style={styles.form}>
        <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold }}>Update Food budget limit (NGN)</Text>
        <TextInput
          value={limitNaira}
          onChangeText={setLimitNaira}
          keyboardType="number-pad"
          accessibilityLabel="Food budget limit in Naira"
          style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
        />
        <AccessibleButton label="Save Food budget" onPress={handleCreateOrUpdate} />
        <AccessibleButton
          label="Read budget progress aloud"
          variant="secondary"
          onPress={() => {
            const summary = budgets
              .map((b) => `You have used ${Math.round((b.spentKobo / b.limitKobo) * 100)} percent of your ${b.category} budget.`)
              .join(' ');
            sdk.coordinator.announce({ text: summary, priority: 'interrupt' });
          }}
        />
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 12, gap: 8 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  form: { gap: 10, marginTop: 8 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 50, fontSize: 16 },
});

