import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  AccessibleAmountText,
  AccessibleButton,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { formatNaira } from '@finsight/shared-types';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { AskFinSightPill } from '../../src/components/AskFinSightPill.tsx';

export default function InsightsScreen() {
  const router = useRouter();
  const { sdk, palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const demoPreset = useAppStore((s) => s.demoPreset);
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');

  const { data: summary, isError, refetch } = useQuery({
    queryKey: ['insights', demoPreset, period],
    queryFn: () => bankingSimulator.getSpendingSummary(period),
  });

  useScreenContext({
    screenId: 'insights',
    title: 'Financial Insights',
    summary: summary?.narrativeSummary ?? 'Spending breakdown and income versus expenses.',
    availableActions: ['Switch daily, weekly, or monthly view', 'Ask FinSight about spending', 'Manage budgets'],
    nextStepHint: 'You can switch periods above or ask FinSight "How did I spend my money this month?".',
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text
            accessibilityRole="header"
            style={[styles.h1, { color: palette.ink, fontSize: sizes.h1, fontFamily: TYPOGRAPHY.uiBold }]}
          >
            Insights
          </Text>
          <AskFinSightPill />
        </View>
        <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
          {summary?.periodLabel ?? 'This month'} · Sample insights
        </Text>

        <View style={styles.periodRow}>
          {(['daily', 'weekly', 'monthly'] as const).map((p) => {
            const active = period === p;
            return (
              <Pressable
                key={p}
                onPress={() => setPeriod(p)}
                accessible
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.periodTab,
                  {
                    borderColor: active ? palette.brand : palette.line,
                    backgroundColor: active ? palette.brand : 'transparent',
                  },
                ]}
              >
                <Text style={{ color: active ? palette.onBrand : palette.ink, fontFamily: TYPOGRAPHY.uiSemiBold, textTransform: 'capitalize' }}>
                  {p}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {isError ? <AccessibleButton label="Insights unavailable. Retry" onPress={() => void refetch()} /> :
          !summary ? <Text style={{ color: palette.ink }}>Loading insights…</Text> :
        <View style={[styles.summaryCard, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiRegular }}>
            Total spent
          </Text>
          <AccessibleAmountText kobo={summary.totalSpentKobo} style={{ fontSize: 36 }} />
          <Text style={{ color: palette.ink, fontSize: 15, lineHeight: 22, fontFamily: TYPOGRAPHY.uiRegular }}>
            {summary?.narrativeSummary}
          </Text>
          <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiMedium }}>
            Income recorded: {formatNaira(summary.totalIncomeKobo)}
          </Text>
        </View>}

        {/* Accessible Text + Bar Category Breakdown */}
        <View style={styles.categories}>
          {(summary?.categories ?? []).map((cat) => (
            <View
              key={cat.category}
              accessible
              accessibilityLabel={`${cat.category}: ${formatNaira(cat.amountKobo)}, ${cat.percentage} percent of total spending`}
              style={styles.categoryRow}
            >
              <View style={styles.catHeader}>
                <Text style={{ color: palette.ink, fontSize: 15, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                  {cat.category}
                </Text>
                <Text style={{ color: palette.muted, fontSize: 14, fontFamily: TYPOGRAPHY.numericRegular }}>
                  {formatNaira(cat.amountKobo)} · {cat.percentage}%
                </Text>
              </View>
              <View style={[styles.track, { backgroundColor: palette.soft }]}>
                <View
                  style={[
                    styles.fill,
                    { width: `${Math.min(100, Math.max(4, cat.percentage))}%`, backgroundColor: palette.brand },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>

        <AccessibleButton
          label="Read summary aloud"
          variant="secondary"
          onPress={() => {
            if (summary) {
              sdk.coordinator.announce({ text: summary.narrativeSummary, priority: 'interrupt' });
            }
          }}
        />
        <AccessibleButton
          label="Manage monthly budgets"
          variant="secondary"
          onPress={() => router.push('/services/budgets')}
        />
        <AccessibleButton
          label="Financial literacy & terms"
          variant="secondary"
          onPress={() => router.push('/services/education')}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: 28,
    gap: 14,
  },
  h1: { letterSpacing: -1.1 },
  periodRow: { flexDirection: 'row', gap: 8 },
  periodTab: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minControlHeight,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCard: {
    borderRadius: 12,
    padding: 18,
    gap: 8,
  },
  categories: { gap: 14 },
  categoryRow: { gap: 8 },
  catHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
});

