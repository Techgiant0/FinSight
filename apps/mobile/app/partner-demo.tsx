import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bank, Microphone, ShieldCheck } from 'phosphor-react-native';
import {
  AccessibleAmountText,
  AccessibleButton,
  FinSightProvider,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { NairaTrustMockAdapter } from '@finsight/banking-simulator';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';
import { formatNaira, nairaToKobo } from '@finsight/shared-types';
import { hapticsProvider, ttsProvider } from '../src/lib/bankingClient.ts';
import { Pressable } from 'react-native';

/**
 * Independent Partner Bank Adapter Demo ("NairaTrust Microfinance Bank").
 * Proves that the exact same @finsight/accessibility-core and @finsight/accessibility-react-native
 * SDK integrates into a completely separate host banking application with its own adapter,
 * distinct branding, distinct fee schedule (₦25), and host-controlled authorisation.
 */
const nairaTrustAdapter = new NairaTrustMockAdapter();

function NairaTrustHostApp() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { sdk, sendUtterance, lastTurn, pendingReview, clearPendingReview } = useFinSight();
  const [command, setCommand] = useState('What is my balance?');
  const [pin, setPin] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const { data: accounts = [] } = useQuery({
    queryKey: ['nairatrust-accounts'],
    queryFn: () => nairaTrustAdapter.getAccounts(),
  });
  const account = accounts[0];

  const { data: txs = [] } = useQuery({
    queryKey: ['nairatrust-txs'],
    queryFn: () => nairaTrustAdapter.getTransactions({ limit: 4 }),
  });

  const handlePartnerConfirm = async () => {
    if (!pendingReview) return;
    if (pin.length !== 4) {
      setStatusMsg('Enter any 4 digits for NairaTrust host PIN confirmation.');
      return;
    }
    const result = await nairaTrustAdapter.executeTransfer({
      confirmationSessionId: pendingReview.confirmationSessionId,
      snapshotHash: pendingReview.snapshotHash,
      idempotencyKey: `nt_idem_${pendingReview.confirmationSessionId}`,
      correlationId: `nt_corr_${Date.now()}`,
      authorization: { method: 'host_token', sessionChallengeToken: `nt_host_${pin}` },
    });
    await queryClient.invalidateQueries({ queryKey: ['nairatrust-accounts'] });
    await queryClient.invalidateQueries({ queryKey: ['nairatrust-txs'] });
    clearPendingReview();
    setPin('');
    setStatusMsg(result.receiptSummaryText);
    await sdk.coordinator.announce({ text: result.receiptSummaryText, priority: 'interrupt' });
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Exit NairaTrust partner demo"
          style={styles.backBtn}
        >
          <ArrowLeft size={20} color="#FFFFFF" />
          <Text style={styles.backText}>Back to FinSight</Text>
        </Pressable>
        <View style={styles.partnerPill}>
          <Text style={styles.partnerPillText}>Simulated Partner SDK</Text>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.brandRow}>
          <Bank size={26} color="#1E293B" weight="fill" />
          <View>
            <Text style={styles.brandTitle}>NairaTrust MFB</Text>
            <Text style={styles.brandSub}>Powered by FinSight Accessibility SDK v{sdk.version}</Text>
          </View>
        </View>

        <View style={styles.ntCard}>
          <Text style={styles.ntLabel}>NairaTrust Balance · {account?.accountName}</Text>
          <AccessibleAmountText
            kobo={account?.availableBalanceKobo ?? nairaToKobo('245000')}
            style={styles.ntBalance}
          />
          <Text style={styles.ntMeta}>
            Capabilities: Balance, Transfer, History (Budgeting disabled by host)
          </Text>
        </View>

        <View style={styles.sdkBox}>
          <Text style={styles.sectionTitle}>Test FinSight SDK on NairaTrust Adapter</Text>
          <View style={styles.quickRow}>
            {[
              'What is my balance?',
              'Send 3000 to Tunde',
              'How much did I spend this month?',
            ].map((q) => (
              <Pressable key={q} onPress={() => sendUtterance(q, true)} style={styles.quickBtn}>
                <Text style={styles.quickBtnText}>{q}</Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={command}
            onChangeText={setCommand}
            placeholder="Ask NairaTrust via FinSight SDK"
            style={styles.input}
          />
          <AccessibleButton
            label="Run SDK command"
            leftIcon={<Microphone size={18} color="#FFFFFF" />}
            onPress={() => sendUtterance(command, true)}
            style={{ backgroundColor: '#1E3A8A' }}
          />

          {lastTurn ? (
            <View style={styles.replyCard} accessibilityLiveRegion="polite">
              <Text style={styles.replyText}>{lastTurn.replyText}</Text>
            </View>
          ) : null}
        </View>

        {pendingReview ? (
          <View style={styles.hostAuthCard}>
            <Text style={styles.sectionTitle}>Host-Controlled Transfer Confirmation</Text>
            <Text>
              {pendingReview.recipientName} · {formatNaira(pendingReview.amountKobo)} + Fee{' '}
              {formatNaira(pendingReview.feeKobo)}
            </Text>
            <TextInput
              value={pin}
              onChangeText={setPin}
              placeholder="Enter 4-digit host PIN"
              keyboardType="number-pad"
              maxLength={4}
              secureTextEntry
              style={styles.input}
            />
            <AccessibleButton
              label={`Host Authorise ${formatNaira(pendingReview.totalDebitKobo)}`}
              onPress={handlePartnerConfirm}
              style={{ backgroundColor: '#1E3A8A' }}
            />
          </View>
        ) : null}

        {statusMsg ? (
          <View style={styles.statusBox}>
            <ShieldCheck size={18} color="#065F46" />
            <Text style={{ color: '#065F46', flex: 1 }}>{statusMsg}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>NairaTrust Recent Activity ({txs.length})</Text>
        {txs.map((t) => (
          <View key={t.id} style={styles.txRow}>
            <Text style={{ fontWeight: '600' }}>{t.counterpartyName}</Text>
            <Text>{formatNaira(t.amountKobo)}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function PartnerDemoScreen() {
  const partnerConfig = useMemo(
    () => ({
      bankingAdapter: nairaTrustAdapter,
      ttsProvider,
      hapticsProvider,
      initialPreferences: { themeMode: 'light' as const, assistantSpeechEnabled: true },
    }),
    [],
  );

  return (
    <FinSightProvider config={partnerConfig}>
      <NairaTrustHostApp />
    </FinSightProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    backgroundColor: '#1E3A8A',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: TOUCH_TARGETS.minControlHeight },
  backText: { color: '#FFFFFF', fontFamily: TYPOGRAPHY.uiSemiBold },
  partnerPill: { backgroundColor: '#DBEAFE', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  partnerPillText: { color: '#1E3A8A', fontSize: 11, fontFamily: TYPOGRAPHY.uiBold },
  body: { flexGrow: 1, padding: SPACING.lg, gap: 12, paddingBottom: 28 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandTitle: { fontSize: 20, fontFamily: TYPOGRAPHY.uiBold, color: '#0F172A' },
  brandSub: { fontSize: 12, color: '#475569' },
  ntCard: { backgroundColor: '#1E3A8A', padding: 16, borderRadius: 12, gap: 6 },
  ntLabel: { color: '#DBEAFE', fontSize: 13 },
  ntBalance: { color: '#FFFFFF', fontSize: 30 },
  ntMeta: { color: '#93C5FD', fontSize: 12 },
  sdkBox: { gap: 8 },
  sectionTitle: { fontSize: 14, fontFamily: TYPOGRAPHY.uiBold, color: '#0F172A' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  quickBtn: { backgroundColor: '#E2E8F0', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  quickBtnText: { fontSize: 12, color: '#0F172A' },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 48,
    backgroundColor: '#FFFFFF',
  },
  replyCard: { backgroundColor: '#EFF6FF', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE' },
  replyText: { color: '#1E293B', fontSize: 14, lineHeight: 20 },
  hostAuthCard: { backgroundColor: '#FFFFFF', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#94A3B8', gap: 8 },
  statusBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#D1FAE5', padding: 12, borderRadius: 10 },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
});

