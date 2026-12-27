import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import type { InteractionMode } from '@finsight/shared-types';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function OnboardingWalkthroughScreen() {
  const router = useRouter();
  const { palette, preferences, updatePreferences } = useFinSight();

  useScreenContext({
    screenId: 'onboarding',
    title: 'Personalise FinSight',
    summary: 'Choose your preferred experience mode without disclosing personal medical information.',
    availableActions: ['Standard mode', 'Low-vision mode', 'Voice-first mode', 'Finish setup'],
  });

  const modes: Array<{ id: InteractionMode; title: string; desc: string }> = [
    { id: 'standard', title: 'Standard experience', desc: 'Balanced Tidal Ledger visuals with full TalkBack and voice support.' },
    { id: 'low_vision', title: 'Low-vision experience', desc: 'Larger typography, stronger borders, and high-contrast readability.' },
    { id: 'voice_first', title: 'Voice-first experience', desc: 'Spoken guidance and quick assistant access for minimal visual interaction.' },
  ];

  return (
    <ScreenShell
      showAssistantBar={false}
      title="Make FinSight yours"
      subtitle="Choose what feels comfortable today. You can change any setting later."
      footer={<AccessibleButton label="Finish setup" onPress={() => router.replace('/(tabs)')} />}
    >
      <View style={styles.list}>
        {modes.map((m) => {
          const active = preferences.interactionMode === m.id;
          return (
            <View
              key={m.id}
              style={[
                styles.card,
                {
                  borderColor: active ? palette.brand : palette.line,
                  borderWidth: active ? 2 : 1,
                  backgroundColor: active ? palette.soft : 'transparent',
                },
              ]}
            >
              <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>{m.title}</Text>
              <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, fontFamily: TYPOGRAPHY.uiRegular }}>
                {m.desc}
              </Text>
              <AccessibleButton
                label={active ? `${m.title} selected` : `Choose ${m.title}`}
                variant={active ? 'primary' : 'secondary'}
                onPress={() =>
                  updatePreferences({
                    interactionMode: m.id,
                    highContrast: m.id === 'low_vision' ? true : preferences.highContrast,
                    fontScale: m.id === 'low_vision' ? 1.2 : 1.0,
                    spokenGuidanceEnabled: m.id === 'voice_first',
                  })
                }
              />
            </View>
          );
        })}
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  card: { borderRadius: 12, padding: 16, gap: 10 },
});

