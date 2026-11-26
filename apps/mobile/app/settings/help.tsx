import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function HelpCentreScreen() {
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
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  faqCard: { padding: 16, borderRadius: 12, gap: 6 },
});

