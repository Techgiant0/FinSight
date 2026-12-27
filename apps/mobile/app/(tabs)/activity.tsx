import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MagnifyingGlass } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { AskFinSightPill } from '../../src/components/AskFinSightPill.tsx';
import { TransactionRow } from '../../src/components/TransactionRow.tsx';

type FilterKind = 'all' | 'debit' | 'credit';

export default function ActivityScreen() {
  const router = useRouter();
  const { palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const demoPreset = useAppStore((s) => s.demoPreset);
  const setSelectedTransaction = useAppStore((s) => s.setSelectedTransaction);

  const [direction, setDirection] = useState<FilterKind>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const { data: transactions = [], isError, isPending, refetch } = useQuery({
    queryKey: ['transactions', 'list', demoPreset, direction, searchQuery],
    queryFn: () => bankingSimulator.getTransactions({ direction, searchQuery }),
  });

  useScreenContext({
    screenId: 'activity',
    title: 'Activity',
    summary: `Showing ${transactions.length} transactions.`,
    availableActions: ['Filter All, Sent, or Received', 'Search transactions', 'View account statements'],
    nextStepHint: 'Tap any transaction to hear or view its full receipt, or open Account Statements below.',
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text
            accessibilityRole="header"
            style={[styles.h1, { color: palette.ink, fontSize: sizes.h1, fontFamily: TYPOGRAPHY.uiBold }]}
          >
            Activity
          </Text>
          <AskFinSightPill />
        </View>
        <Text style={[styles.sub, { color: palette.muted, fontSize: sizes.sub, fontFamily: TYPOGRAPHY.uiRegular }]}>
          Your money, clearly recorded.
        </Text>

        <View style={[styles.searchBox, { borderColor: palette.line }]}>
          <MagnifyingGlass size={20} color={palette.muted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search name, note, or reference"
            placeholderTextColor={palette.muted}
            accessibilityLabel="Search transactions"
            style={[styles.searchInput, { color: palette.ink, fontSize: sizes.body, fontFamily: TYPOGRAPHY.uiRegular }]}
          />
        </View>

        <View style={styles.filters}>
          {([
            ['all', 'All'],
            ['debit', 'Sent'],
            ['credit', 'Received'],
          ] as const).map(([key, label]) => {
            const active = direction === key;
            return (
              <Pressable
                key={key}
                onPress={() => setDirection(key)}
                accessible
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.filterTab,
                  {
                    borderColor: active ? palette.brand : palette.line,
                    backgroundColor: active ? palette.brand : 'transparent',
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? palette.onBrand : palette.ink,
                    fontSize: 14,
                    fontFamily: TYPOGRAPHY.uiSemiBold,
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View>
          {transactions.map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              onPress={(item) => {
                setSelectedTransaction(item);
                router.push('/transaction-detail');
              }}
            />
          ))}
          {isError ? <AccessibleButton label="Activity unavailable. Retry" onPress={() => void refetch()} />
            : isPending ? <Text style={{ color: palette.ink }}>Loading activity…</Text> : transactions.length === 0 ? (
            <Text style={{ color: palette.muted, paddingVertical: 20, fontFamily: TYPOGRAPHY.uiRegular }}>
              No matching transactions found.
            </Text>
          ) : null}
        </View>

        <AccessibleButton
          label="Account statements"
          variant="secondary"
          onPress={() => router.push('/statements')}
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
  sub: {},
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 50,
  },
  searchInput: { flex: 1, minHeight: 48 },
  filters: { flexDirection: 'row', gap: 9 },
  filterTab: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minControlHeight,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

