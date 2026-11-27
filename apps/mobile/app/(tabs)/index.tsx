import React, { useMemo, useState } from 'react';
import { ImageBackground, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
  Microphone,
  Moon,
  PhoneCall,
  PiggyBank,
  ShieldCheck,
  SpeakerHigh,
  Sun,
  Wallet,
} from 'phosphor-react-native';
import {
  AccessibleAmountText,
  AccessibleButton,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { koboToSpokenNaira } from '@finsight/shared-types';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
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
  const unreadCount = useAppStore((s) => s.notifications.filter((n) => !n.isRead).length);
  const setSelectedTransaction = useAppStore((s) => s.setSelectedTransaction);
  const resetTransferDraft = useAppStore((s) => s.resetTransferDraft);
  const demoPreset = useAppStore((s) => s.demoPreset);
  const [copyBanner, setCopyBanner] = useState('');

  const { data: accounts } = useQuery({
    queryKey: ['accounts', demoPreset],
    queryFn: () => bankingSimulator.getAccounts(),
  });
  const primaryAccount = accounts?.[0];

  const { data: transactions } = useQuery({
    queryKey: ['transactions', 'recent', demoPreset],
    queryFn: () => bankingSimulator.getTransactions({ limit: 3 }),
  });

  const firstName = useMemo(() => userFullName.split(' ')[0] || 'Simon', [userFullName]);
  const hidden = preferences.hideBalancesVisually;

  useScreenContext({
    screenId: 'home',
    title: 'Home Dashboard',
    summary: primaryAccount
      ? `Your available balance is ${hidden ? 'currently hidden' : koboToSpokenNaira(primaryAccount.availableBalanceKobo)}.`
      : 'Loading your account summary.',
    availableActions: [
      'Send money',
      'Receive money',
      'Talk to FinSight',
      'Read my balance',
      'Open transactions',
      'Airtime and bills',
    ],
  });

  const handleCopyAccount = async () => {
    if (!primaryAccount) return;
    await Clipboard.setStringAsync(`${primaryAccount.accountNumber} · ${primaryAccount.accountName} · FinSight Demo`);
    setCopyBanner('Demo account number copied');
    setTimeout(() => setCopyBanner(''), 3000);
  };

  const handleSpeakBalance = async () => {
    if (!primaryAccount) return;
    await sdk.coordinator.announce({
      text: `Your available balance is ${koboToSpokenNaira(primaryAccount.availableBalanceKobo)}.`,
      priority: 'interrupt',
      containsSensitiveInfo: false, // User explicitly tapped Read balance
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
            <View style={[styles.demoPill, { backgroundColor: palette.demoBadgeBg }]}>
              <Text style={[styles.demoText, { color: palette.demoBadgeText, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
                Demo account
              </Text>
            </View>
            <Pressable
              onPress={() => router.push('/notifications')}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
              style={styles.iconBtn}
            >
              <Bell size={22} color={palette.ink} />
              {unreadCount > 0 ? <View style={[styles.dot, { backgroundColor: palette.focusRing }]} /> : null}
            </Pressable>
            <Pressable
              onPress={toggleTheme}
              accessible
              accessibilityRole="button"
              accessibilityLabel={palette.mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              style={styles.iconBtn}
            >
              {palette.mode === 'dark' ? (
                <Sun size={22} color={palette.ink} />
              ) : (
                <Moon size={22} color={palette.ink} />
              )}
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

        {/* Balance Card (Ocean Wave) */}
        <ImageBackground
          source={require('../../assets/images/finsight-wave.png')}
          style={[styles.balanceCard, { backgroundColor: palette.balanceCardBg }]}
          imageStyle={styles.balanceWaveImage}
          resizeMode="stretch"
        >
          <View style={[styles.balanceOverlay, { backgroundColor: palette.balanceCardOverlay }]} />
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
            kobo={primaryAccount?.availableBalanceKobo ?? 0}
            hidden={hidden}
            style={[styles.balanceAmount, { color: palette.balanceCardText, fontSize: sizes.balanceAmount }]}
          />

          <View style={styles.balanceBottom}>
            <Pressable
              onPress={handleCopyAccount}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`Account number ${primaryAccount?.accountNumber ?? '0123456789'}. Tap to copy`}
              style={styles.accountRow}
            >
              <Text style={[styles.balanceSub, { color: palette.balanceCardSubtext, fontFamily: TYPOGRAPHY.uiRegular }]}>
                FinSight demo · {primaryAccount?.accountNumber ?? '0123456789'}
              </Text>
              <Copy size={14} color={palette.balanceCardSubtext} />
            </Pressable>

            <Pressable
              onPress={handleSpeakBalance}
              accessible
              accessibilityRole="button"
              accessibilityLabel="Read balance aloud"
              style={styles.speakBalBtn}
            >
              <SpeakerHigh size={16} color={palette.balanceCardText} />
              <Text style={[styles.speakBalText, { color: palette.balanceCardText, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
                Speak
              </Text>
            </Pressable>
          </View>
        </ImageBackground>

        {copyBanner ? (
          <Text accessibilityLiveRegion="polite" style={[styles.copyNotice, { color: palette.brand, fontFamily: TYPOGRAPHY.uiMedium }]}>
            {copyBanner}
          </Text>
        ) : null}

        {/* Action Pair */}
        <View style={styles.actionPair}>
          <View style={styles.actionCol}>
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
          <View style={styles.actionCol}>
            <AccessibleButton
              label="Receive money"
              variant="secondary"
              onPress={() => router.push('/receive')}
              leftIcon={<ArrowDownLeft size={20} color={palette.ink} weight="bold" />}
              accessibilityHint="View your demo account number or simulate an incoming transfer"
            />
          </View>
        </View>

        {/* Prominent Talk to FinSight CTA */}
        <AccessibleButton
          label="Talk to FinSight"
          variant="accent"
          onPress={() => router.push('/assistant')}
          leftIcon={<Microphone size={22} color={palette.onAccent} weight="fill" />}
          rightIcon={<ArrowRight size={20} color={palette.onAccent} weight="bold" />}
          accessibilityHint="Ask for your balance, send money by voice, or understand spending"
        />

        {/* Everyday Nigerian Services Strip */}
        <View style={styles.quickStrip}>
          {[
            { label: 'Airtime', route: '/services/airtime', Icon: PhoneCall },
            { label: 'Bills', route: '/services/electricity', Icon: Lightning },
            { label: 'Budgets', route: '/services/budgets', Icon: Wallet },
            { label: 'Savings', route: '/services/savings', Icon: PiggyBank },
          ].map(({ label, route, Icon }) => (
            <Pressable
              key={label}
              onPress={() => router.push(route as never)}
              accessible
              accessibilityRole="button"
              accessibilityLabel={label}
              style={[styles.quickItem, { backgroundColor: palette.soft }]}
            >
              <Icon size={20} color={palette.brand} />
              <Text style={[styles.quickLabel, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>
                {label}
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

        <Text style={[styles.eyebrow, { color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }]}>
          Today, 25 November 2026
        </Text>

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
            A safe space to explore. No real money moves.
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
    paddingBottom: 28,
    gap: 16,
  },
  brandbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wordmark: {
    fontSize: 27,
    letterSpacing: -1.2,
  },
  brandRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  demoPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 4,
  },
  demoText: { fontSize: 11 },
  iconBtn: {
    width: TOUCH_TARGETS.minControlHeight,
    height: TOUCH_TARGETS.minControlHeight,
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
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
  },
  balanceSub: { fontSize: 12 },
  speakBalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.14)',
    minHeight: 36,
  },
  speakBalText: { fontSize: 12 },
  copyNotice: { fontSize: 13 },
  actionPair: {
    flexDirection: 'row',
    gap: 10,
  },
  actionCol: { flex: 1 },
  quickStrip: {
    flexDirection: 'row',
    gap: 8,
  },
  quickItem: {
    flex: 1,
    minHeight: 56,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  quickLabel: { fontSize: 12 },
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

