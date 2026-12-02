import React, { useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowCounterClockwise,
  Bell,
  CaretRight,
  Copy,
  Eye,
  Gear,
  Microphone,
  Question,
  ShareNetwork,
  ShieldCheck,
  SignOut,
  SpeakerHigh,
  UserCircle,
  Users,
} from 'phosphor-react-native';
import {
  AccessibleButton,
  PersistentAssistantBar,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';

export default function ProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { sdk, palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);

  const userFullName = useAppStore((s) => s.userFullName);
  const userEmail = useAppStore((s) => s.userEmail);
  const demoPreset = useAppStore((s) => s.demoPreset);
  const resetDemoData = useAppStore((s) => s.resetDemoData);
  const signOutUser = useAppStore((s) => s.signOutUser);
  const [accountNotice, setAccountNotice] = useState('');

  const { data: accounts } = useQuery({
    queryKey: ['accounts', demoPreset],
    queryFn: () => bankingSimulator.getAccounts(),
  });
  const primaryAccount = accounts?.[0];

  useScreenContext({
    screenId: 'profile',
    title: 'Your Account & Settings',
    summary: `Signed in as ${userFullName}. Manage accessibility, voice, security, beneficiaries, or reset demo data.`,
    availableActions: [
      'Accessibility preferences',
      'Voice assistant settings',
      'Security and PIN settings',
      'Reset demo data',
    ],
    nextStepHint: 'Choose Accessibility preferences to switch between Voice-First, Low-Vision, or Standard mode.',
  });

  const menuItems = [
    { label: 'Accessibility preferences', route: '/settings/accessibility', Icon: Eye },
    { label: 'Voice & language settings', route: '/settings/voice', Icon: Microphone },
    { label: 'Appearance & general settings', route: '/settings', Icon: Gear },
    { label: 'Security & transaction PIN', route: '/settings/security', Icon: ShieldCheck },
    { label: 'Saved beneficiaries', route: '/services/beneficiaries', Icon: Users },
    { label: 'Notifications', route: '/notifications', Icon: Bell },
    { label: 'Help centre & FAQs', route: '/settings/help', Icon: Question },
    { label: 'Partner SDK Demo (NairaTrust)', route: '/partner-demo', Icon: UserCircle },
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text
          accessibilityRole="header"
          style={[styles.h1, { color: palette.ink, fontSize: sizes.h1, fontFamily: TYPOGRAPHY.uiBold }]}
        >
          Your account
        </Text>

        <View style={styles.intro}>
          <UserCircle size={64} color={palette.brand} />
          <Text style={{ color: palette.ink, fontSize: 19, fontFamily: TYPOGRAPHY.uiBold }}>
            {userFullName}
          </Text>
          <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
            {userEmail} · Simulated Demo Profile
          </Text>
        </View>

        {primaryAccount ? (
          <View style={[styles.acctCard, { backgroundColor: palette.soft, borderColor: palette.line }]}>
            <Text style={{ color: palette.muted, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>
              Simulated FinSight Account Number (Free P2P transfers)
            </Text>
            <Text
              selectable
              style={{ color: palette.ink, fontSize: 24, letterSpacing: 1.5, fontFamily: TYPOGRAPHY.numericBold }}
            >
              {primaryAccount.accountNumber}
            </Text>
            <View style={styles.acctBtnRow}>
              <Pressable
                onPress={async () => {
                  try {
                    await Clipboard.setStringAsync(primaryAccount.accountNumber);
                    setAccountNotice(`Copied ${primaryAccount.accountNumber}`);
                  } catch {
                    setAccountNotice(`Account: ${primaryAccount.accountNumber}`);
                  }
                }}
                accessible
                accessibilityRole="button"
                accessibilityLabel={`Copy simulated account number ${primaryAccount.accountNumber}`}
                style={[styles.acctBtn, { borderColor: palette.line }]}
              >
                <Copy size={16} color={palette.ink} />
                <Text style={{ color: palette.ink, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>Copy</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  await Share.share({
                    title: 'FinSight Simulated Account',
                    message: `FinSight Simulated Account (Demo Only)\nName: ${primaryAccount.accountName}\nBank: FinSight Simulated Bank (999001)\nAccount Number: ${primaryAccount.accountNumber}`,
                  });
                }}
                accessible
                accessibilityRole="button"
                accessibilityLabel="Share simulated account details"
                style={[styles.acctBtn, { borderColor: palette.line }]}
              >
                <ShareNetwork size={16} color={palette.ink} />
                <Text style={{ color: palette.ink, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>Share</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  sdk.coordinator.announce({
                    text: `Your simulated FinSight account number is ${primaryAccount.accountNumber}. This is a simulated demo account not connected to real banks.`,
                    priority: 'interrupt',
                    containsSensitiveInfo: false,
                  })
                }
                accessible
                accessibilityRole="button"
                accessibilityLabel="Read simulated account number aloud"
                style={[styles.acctBtn, { borderColor: palette.line }]}
              >
                <SpeakerHigh size={16} color={palette.ink} />
                <Text style={{ color: palette.ink, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>Read aloud</Text>
              </Pressable>
            </View>
            {accountNotice ? (
              <Text accessibilityLiveRegion="polite" style={{ color: palette.brand, fontSize: 12, fontFamily: TYPOGRAPHY.uiSemiBold }}>
                {accountNotice}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View>
          {menuItems.map(({ label, route, Icon }) => (
            <Pressable
              key={label}
              onPress={() => router.push(route as never)}
              accessible
              accessibilityRole="button"
              accessibilityLabel={label}
              style={[styles.menuRow, { borderBottomColor: palette.line }]}
            >
              <Icon size={22} color={palette.ink} />
              <Text style={[styles.menuLabel, { color: palette.ink, fontSize: sizes.body, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
                {label}
              </Text>
              <CaretRight size={20} color={palette.muted} />
            </Pressable>
          ))}
        </View>

        <View style={styles.actions}>
          <AccessibleButton
            label="Reset demo account (₦128,450.00)"
            variant="secondary"
            leftIcon={<ArrowCounterClockwise size={18} color={palette.ink} />}
            onPress={async () => {
              await resetDemoData('demo');
              await queryClient.invalidateQueries();
            }}
          />
          <AccessibleButton
            label="Load acceptance test fixture (₦75,500.00)"
            variant="secondary"
            onPress={async () => {
              await resetDemoData('acceptance');
              await queryClient.invalidateQueries();
            }}
          />
          <AccessibleButton
            label="Log out"
            variant="ghost"
            leftIcon={<SignOut size={18} color={palette.errorText} />}
            onPress={() => {
              signOutUser();
              router.replace('/welcome');
            }}
          />
        </View>
      </ScrollView>
      <PersistentAssistantBar onOpenFullAssistant={() => router.push('/assistant')} />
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
  intro: {
    alignItems: 'center',
    paddingVertical: 12,
    gap: 6,
  },
  acctCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  acctBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  acctBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minControlHeight,
    borderWidth: 1,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: TOUCH_TARGETS.minControlHeight + 8,
    borderBottomWidth: 1,
    paddingVertical: 12,
  },
  menuLabel: { flex: 1 },
  actions: { gap: 10, marginTop: 8 },
});

