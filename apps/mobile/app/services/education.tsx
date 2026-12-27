import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SpeakerHigh } from 'phosphor-react-native';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

const LESSONS = [
  {
    title: 'Available balance vs. Ledger balance',
    body: 'Available balance is the cash you can send or spend right away. Ledger balance includes pending entries not yet cleared.',
  },
  {
    title: 'Spotting Nigerian transfer scams',
    body: 'Never share your transaction PIN, OTP, or bank password over phone calls or WhatsApp. FinSight never asks you to speak your PIN aloud.',
  },
  {
    title: 'Why 50/30/20 budgeting helps',
    body: 'Grouping monthly spending into essentials (like Food, Bills, Transport) and savings helps prevent surprise shortfalls.',
  },
];

export default function FinancialEducationScreen() {
  const { sdk, palette } = useFinSight();

  useScreenContext({
    screenId: 'financial_education',
    title: 'Financial Education',
    summary: 'Plain-language Nigerian financial literacy and scam prevention guides.',
    availableActions: ['Listen to financial guides'],
    nextStepHint: 'Tap Listen to this guide on any card to hear plain-language financial guidance.',
  });

  return (
    <ScreenShell title="Financial education" subtitle="Clear explanations in everyday language.">
      {LESSONS.map((lesson) => (
        <View key={lesson.title} style={[styles.card, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>{lesson.title}</Text>
          <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 21, fontFamily: TYPOGRAPHY.uiRegular }}>
            {lesson.body}
          </Text>
          <AccessibleButton
            label="Listen to this guide"
            variant="secondary"
            leftIcon={<SpeakerHigh size={18} color={palette.ink} />}
            onPress={() => sdk.coordinator.announce({ text: `${lesson.title}. ${lesson.body}`, priority: 'interrupt' })}
          />
        </View>
      ))}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 12, gap: 10 },
});

