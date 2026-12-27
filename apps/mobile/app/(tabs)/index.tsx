import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useMemo, useState } from 'react';
import { ImageBackground, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Copy,
  Eye,
  EyeSlash,
  Lightning,
  Moon,
  PhoneCall,
  PiggyBank,
  ShareNetwork,
  ShieldCheck,
  SpeakerHigh,
  Sun,
  Wallet,
} from 'phosphor-react-native';
import {
  AccessibleAmountText,
  AccessibleButton,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { koboToSpokenNaira } from '@finsight/shared-types';
import { supabase } from '../../src/lib/supabase.ts';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { AskFinSightPill } from '../../src/components/AskFinSightPill.tsx';
import { TransactionRow } from '../../src/components/TransactionRow.tsx';

function getLagosGreeting(): string {
  try {
    const hourStr = new Intl.DateTimeFormat('en-NG', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Africa/Lagos',
    }).format(new Date());
    const hour = Number(hourStr);
    if (hour < 12) return 'Good morning,';
    if (hour < 17) return 'Good afternoon,';
    return 'Good evening,';
  } catch {
    return 'Good afternoon,';
  }
}

export default function HomeDashboardScreen() {
  const router = useRouter();
  const { sdk, palette, preferences, toggleTheme, updatePreferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const userFullName = useAppStore((s) => s.userFullName);
  const isDemo = useAppStore(s => s.isDemoSession);
  const revision = useAppStore(s => s.sessionRevision);
  const pinConfigured = useAppStore(s => s.pinConfigured);
  const { data: hasPin, isError: pinCheckFailed, refetch: checkPin } = useQuery({
    queryKey: ['pin-status', revision],
    enabled: !isDemo && !pinConfigured,
    queryFn: async () => {
      if (!supabase) throw new Error('Offline');
      const { data, error } = await supabase.rpc('has_transaction_pin');
      if (error || typeof data !== 'boolean') throw new Error('PIN check failed');
      return data;
    },
  });
  const alerts = useAppStore(s => s.notifications);
  const { data: cloudAlerts } = useQuery({
    queryKey: ['notifications', revision],
    queryFn: () => bankingSimulator.getNotifications(),
    enabled: !isDemo,
  });
  const unreadCount = (isDemo ? alerts : cloudAlerts ?? []).filter(n => !n.isRead).length;
  const setSelectedTransaction = useAppStore((s) => s.setSelectedTransaction);
  const resetTransferDraft = useAppStore((s) => s.resetTransferDraft);
  const demoPreset = useAppStore((s) => s.demoPreset);
  const [copyBanner, setCopyBanner] = useState('');

  const { data: accounts, isPending, isError, refetch } = useQuery({
    queryKey: ['accounts', demoPreset],
    queryFn: () => bankingSimulator.getAccounts(),
  });
  const primaryAccount = accounts?.[0];

  const { data: transactions, isError: historyError, refetch: refreshHistory } = useQuery({
    queryKey: ['transactions', 'recent', demoPreset],
    queryFn: () => bankingSimulator.getTransactions({ limit: 3 }),
  });

  const firstName = useMemo(() => userFullName.split(' ')[0] || 'Simon', [userFullName]);
  const hidden = preferences.hideBalancesVisually;
  const isLowVision = preferences.interactionMode === 'low_vision';
  const isVoiceFirst = preferences.interactionMode === 'voice_first';

  useScreenContext({
    screenId: 'home',
    title: 'Home Dashboard',
    summary: primaryAccount
      ? `Your available balance is ${hidden ? 'currently hidden' : koboToSpokenNaira(primaryAccount.availableBalanceKobo)}.`
      : 'Loading your account summary.',
    availableActions: [
      'Check balance',
      'Send money',
      'Receive money',
      'Talk to FinSight',
      'Open transactions',
      'Airtime and bills',
    ],
    nextStepHint: 'You can tap Hear my balance, start a voice transfer, or use Send money.',
  });

  const handleCopyAccount = async () => {
    if (!primaryAccount) return;
    try {
      await Clipboard.setStringAsync(`${primaryAccount.accountNumber} · ${primaryAccount.accountName} · FinSight Demo`);
      setCopyBanner('Demo account number copied');
    } catch {
      setCopyBanner(`Account number: ${primaryAccount.accountNumber}`);
    }
    setTimeout(() => setCopyBanner(''), 3000);
  };

  const handleShareAccount = async () => {
    if (!primaryAccount) return;
    try {
      await Share.share({
        title: 'FinSight Simulated Account Details',
        message: `FinSight Simulated Account (Demo Only)\nName: ${primaryAccount.accountName}\nBank: FinSight Simulated Bank (999001)\nAccount Number: ${primaryAccount.accountNumber}\nNote: ${isDemo ? 'Practice number only. Cannot receive transfers.' : 'Simulated funds only.'}`,
      });
    } catch {
      // Ignore user cancel
    }
  };

  const handleSpeakBalance = async () => {
    if (!primaryAccount) return;
    await sdk.coordinator.announce({
      text: `Your available balance is ${koboToSpokenNaira(primaryAccount.availableBalanceKobo)}.`,
      priority: 'interrupt',
      containsSensitiveInfo: false,
    });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Brand bar */}
        <View style={styles.brandbar}>
          <Text style={[styles.wordmark, { color: palette.brand, fontFamily: TYPOGRAPHY.uiBold }]}>
            FinSight
          </Text>
          <View style={styles.brandRight}>
            <AskFinSightPill />
            <Pressable
              onPress={() => router.push('/notifications')}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`${isLowVision ? 'Alerts. ' : ''}Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
              style={styles.iconBtn}
            >
              <Bell size={22} color={palette.ink} />
              {unreadCount > 0 ? <View style={[styles.dot, { backgroundColor: palette.focusRing }]} /> : null}
              {isLowVision ? (
                <Text style={{ color: palette.ink, fontSize: 10, fontFamily: TYPOGRAPHY.uiBold }}>Alerts</Text>
              ) : null}
            </Pressable>
            <Pressable
              onPress={toggleTheme}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`${isLowVision ? 'Theme. ' : ''}Switch to ${palette.mode === 'dark' ? 'light' : 'dark'} mode`}
              style={styles.iconBtn}
            >
              {palette.mode === 'dark' ? (
                <Sun size={22} color={palette.ink} />
              ) : (
                <Moon size={22} color={palette.ink} />
              )}
              {isLowVision ? (
                <Text style={{ color: palette.ink, fontSize: 10, fontFamily: TYPOGRAPHY.uiBold }}>Theme</Text>
              ) : null}
            </Pressable>
          </View>
        </View>

        {/* Greeting */}
        <Text
          accessibilityRole="header"
          style={[styles.greeting, { color: palette.ink, fontSize: sizes.h1, fontFamily: TYPOGRAPHY.uiBold }]}
        >
          {`${getLagosGreeting()}\n${firstName}`}
        </Text>

        {/* Voice-First Mode: Conversational Command Deck prioritised first */}
        {isVoiceFirst ? (
          <View style={[styles.voiceFirstDeck, { backgroundColor: palette.soft, borderColor: palette.brand }]}>
            <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: sizes.h2, fontFamily: TYPOGRAPHY.uiBold }}>
              Voice-First Quick Actions
            </Text>
            <Text style={{ color: palette.muted, fontSize: sizes.label, fontFamily: TYPOGRAPHY.uiRegular }}>
              For a voice-guided transfer, open Ask FinSight at the top.
            </Text>
            <AccessibleButton
              label="Hear my available balance"
              leftIcon={<SpeakerHigh size={20} color={palette.onBrand} />}
              disabled={!primaryAccount}
              onPress={handleSpeakBalance}
            />
            <AccessibleButton
              label="Hear my recent activity"
              variant="secondary"
              disabled={!transactions || historyError}
              onPress={() => sdk.coordinator.announce({
                priority: 'interrupt',
                text: transactions?.map(tx => {
                  const incoming = tx.direction === 'credit';
                  return `${incoming ? 'Credit from' : 'Debit to'} ${tx.counterpartyName}. ${koboToSpokenNaira(tx.amountKobo)}. ${tx.state}.`;
                }).join(' ') || 'No transactions yet.',
              })}
            />
          </View>
        ) : null}

        {!isDemo && !pinConfigured && hasPin === false ? (
          <AccessibleButton label="Finish setup. Create your transaction PIN" onPress={() => router.push('/auth/pin-setup')} />
        ) : !isDemo && !pinConfigured && pinCheckFailed ? (
          <AccessibleButton label="Could not check PIN setup. Retry" onPress={() => void checkPin()} />
        ) : null}
        {/* Balance Card (Ocean Wave — simplified high-contrast background in Low-Vision) */}
        {isError && primaryAccount ? <Text accessibilityRole="alert" style={{ color: palette.errorText }}>Connection lost. Showing the last known balance.</Text> : null}
        {!primaryAccount ? isPending ? <Text style={{ color: palette.ink }}>Loading your account…</Text>
          : <AccessibleButton label="Account unavailable. Retry" onPress={() => void refetch()} /> :
        <ImageBackground
          source={isLowVision ? undefined : require('../../assets/images/finsight-wave.png')}
          style={[styles.balanceCard, { backgroundColor: palette.balanceCardBg }]}
          imageStyle={styles.balanceWaveImage}
          resizeMode="stretch"
        >
          {!isLowVision ? <View style={[styles.balanceOverlay, { backgroundColor: palette.balanceCardOverlay }]} /> : null}
          <View style={styles.balanceTop}>
            <Text style={[styles.balanceLabel, { color: palette.balanceCardText, fontFamily: TYPOGRAPHY.uiMedium }]}>
              Available balance
            </Text>
            <Pressable
              onPress={() => updatePreferences({ hideBalancesVisually: !hidden })}
              accessible
              accessibilityRole="button"
              accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'}
              accessibilityState={{ selected: hidden }}
              style={styles.hideBtn}
            >
              {hidden ? (
                <EyeSlash size={17} color={palette.balanceCardText} />
              ) : (
                <Eye size={17} color={palette.balanceCardText} />
              )}
              <Text style={[styles.hideBtnText, { color: palette.balanceCardText, fontFamily: TYPOGRAPHY.uiMedium }]}>
                {hidden ? 'Show' : 'Hide'} balance
              </Text>
            </Pressable>
          </View>

          <AccessibleAmountText
            testID="home-balance-amount"
            kobo={primaryAccount.availableBalanceKobo}
            hidden={hidden}
            style={[styles.balanceAmount, { color: palette.balanceCardText, fontSize: sizes.balanceAmount }]}
          />

          <View style={styles.balanceBottom}>
            <Pressable
              onPress={handleCopyAccount}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`FinSight Simulated · ${primaryAccount.accountNumber}. Tap to copy`}
              style={styles.accountRow}
            >
              <Text style={[styles.balanceSub, { color: palette.balanceCardSubtext, fontFamily: TYPOGRAPHY.uiRegular }]}>
                FinSight Simulated · {primaryAccount.accountNumber}
              </Text>
              <Copy size={14} color={palette.balanceCardSubtext} />
            </Pressable>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pressable
                onPress={handleShareAccount}
                accessible
                accessibilityRole="button"
                accessibilityLabel="Share simulated account details"
                style={styles.speakBalBtn}
              >
                <ShareNetwork size={15} color={palette.balanceCardText} />
              </Pressable>
              {!isVoiceFirst ? <Pressable
                onPress={handleSpeakBalance}
                accessible
                accessibilityRole="button"
                accessibilityLabel="Speak balance aloud"
                style={styles.speakBalBtn}
              >
                <SpeakerHigh size={16} color={palette.balanceCardText} />
                <Text style={[styles.speakBalText, { color: palette.balanceCardText, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
                  Speak
                </Text>
              </Pressable> : null}
            </View>
          </View>
        </ImageBackground>}

        {copyBanner ? (
          <Text accessibilityLiveRegion="polite" style={[styles.copyNotice, { color: palette.brand, fontFamily: TYPOGRAPHY.uiMedium }]}>
            {copyBanner}
          </Text>
        ) : null}

        {/* Action Pair (stacks vertically in Low-Vision mode for maximum tap size & clarity) */}
        <View style={isLowVision ? styles.actionStack : styles.actionPair}>
          <View style={isLowVision ? undefined : styles.actionCol}>
            <AccessibleButton
              label="Send money"
              onPress={() => {
                resetTransferDraft();
                router.push('/transfer/banks');
              }}
              leftIcon={<ArrowUpRight size={20} color={palette.onBrand} weight="bold" />}
              accessibilityHint="Start a simulated bank transfer"
            />
          </View>
          <View style={isLowVision ? undefined : styles.actionCol}>
            <AccessibleButton
              label="Receive money"
              variant="secondary"
              onPress={() => router.push('/receive')}
              leftIcon={<ArrowDownLeft size={20} color={palette.ink} weight="bold" />}
              accessibilityHint="View your demo account number or simulate an incoming transfer"
            />
          </View>
        </View>

        {/* Everyday Nigerian Services (2x2 large tiles in Low-Vision, 4-col in Standard) */}
        <View style={isLowVision ? styles.quickGridLowVision : styles.quickStrip}>
          {[
            { label: 'Airtime', fullLabel: 'Buy Airtime & Data', route: '/services/airtime', Icon: PhoneCall },
            { label: 'Bills', fullLabel: 'Electricity Bills', route: '/services/electricity', Icon: Lightning },
            { label: 'Budgets', fullLabel: 'Monthly Budgets', route: '/services/budgets', Icon: Wallet },
            { label: 'Savings', fullLabel: 'Savings Goals', route: '/services/savings', Icon: PiggyBank },
          ].map(({ label, fullLabel, route, Icon }) => (
            <Pressable
              key={label}
              onPress={() => router.push(route as never)}
              accessible
              accessibilityRole="button"
              accessibilityLabel={fullLabel}
              style={[
                isLowVision ? styles.quickItemLowVision : styles.quickItem,
                { backgroundColor: palette.soft, borderColor: palette.line, borderWidth: isLowVision ? 2 : 0 },
              ]}
            >
              <Icon size={isLowVision ? 24 : 20} color={palette.brand} />
              <Text style={[styles.quickLabel, { color: palette.ink, fontSize: isLowVision ? sizes.label : 12, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
                {isLowVision ? fullLabel : label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Recent Activity */}
        <View style={styles.sectionHeader}>
          <Text
            accessibilityRole="header"
            style={[styles.sectionTitle, { color: palette.ink, fontSize: sizes.h2, fontFamily: TYPOGRAPHY.uiBold }]}
          >
            Recent activity
          </Text>
          <Pressable
            onPress={() => router.push('/(tabs)/activity')}
            accessible
            accessibilityRole="button"
            accessibilityLabel="See all activity"
            style={styles.seeAllBtn}
          >
            <Text style={[styles.seeAllText, { color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
              See all
            </Text>
          </Pressable>
        </View>

        {historyError ? <AccessibleButton label="Activity unavailable. Retry" onPress={() => void refreshHistory()} />
          : transactions?.length === 0 ? <Text style={{ color: palette.ink }}>No transactions yet.</Text> : null}

        <View>
          {(transactions ?? []).map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              onPress={(item) => {
                setSelectedTransaction(item);
                router.push('/transaction-detail');
              }}
            />
          ))}
        </View>

        <View style={styles.demoNoteRow}>
          <ShieldCheck size={17} color={palette.muted} />
          <Text style={[styles.demoNoteText, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
            Simulated Nigerian demo banking. No real money moves.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: 20,
    gap: 16,
  },
  brandbar: {
    flexWrap: 'wrap',
    rowGap: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wordmark: {
    fontSize: 27,
    letterSpacing: -1.2,
  },
  brandRight: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  modePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    marginRight: 4,
    minHeight: 48,
    justifyContent: 'center',
  },
  demoText: { fontSize: 11 },
  iconBtn: {
    minWidth: TOUCH_TARGETS.minControlHeight,
    minHeight: TOUCH_TARGETS.minControlHeight,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dot: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  greeting: {
    letterSpacing: -1.1,
    lineHeight: 34,
  },
  voiceFirstDeck: {
    borderRadius: 14,
    borderWidth: 2,
    padding: 16,
    gap: 10,
  },
  balanceCard: {
    borderRadius: 14,
    padding: 18,
    minHeight: 161,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  balanceWaveImage: {
    borderRadius: 14,
  },
  balanceOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  balanceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  balanceLabel: { fontSize: 13 },
  hideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: TOUCH_TARGETS.minControlHeight,
    paddingHorizontal: 4,
  },
  hideBtnText: { fontSize: 12 },
  balanceAmount: {
    letterSpacing: -1.2,
    marginVertical: 4,
  },
  balanceBottom: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
  },
  balanceSub: { fontSize: 12 },
  speakBalBtn: {
    minWidth: 48,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.14)',
    minHeight: 48,
  },
  speakBalText: { fontSize: 12 },
  copyNotice: { fontSize: 13 },
  actionPair: {
    flexDirection: 'row',
    gap: 10,
  },
  actionStack: {
    gap: 10,
  },
  actionCol: { flex: 1 },
  quickStrip: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    gap: 8,
  },
  quickGridLowVision: {
    gap: 10,
  },
  quickItem: {
    flexGrow: 1,
    flexBasis: 62,
    minHeight: 56,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  quickItemLowVision: {
    flexDirection: 'row',
    minHeight: 58,
    borderRadius: 10,
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
  },
  quickLabel: {},
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: { letterSpacing: -0.4 },
  seeAllBtn: {
    minHeight: TOUCH_TARGETS.minControlHeight,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  seeAllText: { fontSize: 13 },
  eyebrow: {
    fontSize: 12,
    marginTop: -10,
  },
  demoNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  demoNoteText: { fontSize: 12 },
});
