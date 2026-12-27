import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { formatNaira, nairaToKobo } from '@finsight/shared-types';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function SavingsGoalsScreen() {
  const queryClient = useQueryClient();
  const { sdk, palette } = useFinSight();
  const [notice, setNotice] = useState('');

  const { data: goals = [], isError, refetch } = useQuery({
    queryKey: ['savings-goals'],
    queryFn: () => bankingSimulator.getSavingsGoals(),
  });

  useScreenContext({
    screenId: 'savings_goals',
    title: 'Savings Goals',
    summary: 'Simulated personal savings milestones. Not a deposit or investment product.',
    availableActions: ['Add ₦2,000 simulated top-up'],
    nextStepHint: 'Select a savings goal below to hear your progress or add a simulated top-up.',
  });

  const handleTopUp = async (goalId: string, title: string) => {
    try {
      await bankingSimulator.contributeSavingsGoal(goalId, nairaToKobo('2000'), `save_${goalId}_${Date.now()}`);
      const msg = `Recorded ₦2,000.00 toward ${title}.`;
      setNotice(msg);
      void sdk.coordinator.announce({ text: msg, priority: 'interrupt', containsSensitiveInfo: true });
    } catch {
      setNotice('Could not confirm the update. Refresh your goals before trying again.');
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['savings-goals'] });
    }

  };

  return (
    <ScreenShell title="Savings goals" subtitle="Track savings progress. Adding progress does not debit your account.">
      {isError ? <AccessibleButton label="Savings unavailable. Retry" onPress={() => void refetch()} /> : null}
      {goals.map((g) => {
        const pct = Math.min(100, Math.round((g.savedKobo / g.targetKobo) * 100));
        return (
          <View key={g.id} style={[styles.card, { backgroundColor: palette.soft }]}>
            <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>{g.title}</Text>
            <Text style={{ color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }}>
              {formatNaira(g.savedKobo)} saved of {formatNaira(g.targetKobo)} ({pct}%) · Target {g.deadlineLabel}
            </Text>
            <View style={[styles.track, { backgroundColor: palette.paper }]}>
              <View style={[styles.fill, { width: `${pct}%`, backgroundColor: palette.brand }]} />
            </View>
            <AccessibleButton
              label="Record ₦2,000.00 of progress"
              variant="secondary"
              onPress={() => handleTopUp(g.id, g.title)}
            />
          </View>
        );
      })}
      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }}>{notice}</Text> : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 12, gap: 10 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
});

