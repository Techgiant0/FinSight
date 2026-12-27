import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function HelpCentreScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const resetDemoData = useAppStore((s) => s.resetDemoData);
  const { sdk, palette } = useFinSight();

  useScreenContext({
    screenId: 'help_centre',
    title: 'Help Centre & FAQs',
    summary: 'Learn how FinSight protects simulated transfers, voice privacy, and TalkBack navigation.',
    availableActions: ['Read FAQs aloud'],
  });

  const faqs = [
    [
      'Does FinSight move real money?',
      'No. All accounts, balances, transfers, and bills in FinSight are simulated for demonstration and accessibility testing.',
    ],
    [
      'What is the demo transaction PIN?',
      'Use 1234 for the demo account. Never speak your PIN aloud or enter a real banking PIN.',
    ],
    [
      'Can FinSight execute a transfer without asking me?',
      'No. The AI can only prepare a review snapshot. You must explicitly review and authorise every transfer with PIN or biometrics.',
    ],
    [
      'What happens if Gemini AI or internet is unavailable?',
      'Manual transfers, activity history, receipts, and local deterministic voice/text commands continue working in scripted fallback mode.',
    ],
  ];

  return (
    <ScreenShell title="Help centre" subtitle="Frequently asked questions and accessibility tips.">
      {faqs.map(([q, a]) => (
        <View key={q} style={[styles.faqCard, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiBold }}>{q}</Text>
          <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, fontFamily: TYPOGRAPHY.uiRegular }}>
            {a}
          </Text>
        </View>
      ))}
      <AccessibleButton
        label="Read help summary aloud"
        variant="secondary"
        onPress={() =>
          sdk.coordinator.announce({
            text: 'FinSight is a simulated banking prototype. Demo PIN is 1234. No real money moves, and every transfer requires your explicit confirmation.',
            priority: 'interrupt',
          })
        }
      />

      <View style={[styles.diagSection, { borderTopColor: palette.line }]}>
        <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          Testing & diagnostics
        </Text>
        <AccessibleButton
          label="Troubleshoot voice & microphone"
          variant="ghost"
          onPress={() => router.push('/voice-diagnostics' as never)}
        />
        <AccessibleButton
          label="Partner SDK demo (NairaTrust)"
          variant="ghost"
          onPress={() => router.push('/partner-demo' as never)}
        />
        <AccessibleButton
          label="Load acceptance test fixture (₦75,500.00)"
          variant="ghost"
          onPress={async () => {
            await resetDemoData('acceptance');
            await queryClient.invalidateQueries();
          }}
        />
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  faqCard: { padding: 16, borderRadius: 12, gap: 6 },
  diagSection: { marginTop: 12, paddingTop: 14, borderTopWidth: 1, gap: 8 },
});

