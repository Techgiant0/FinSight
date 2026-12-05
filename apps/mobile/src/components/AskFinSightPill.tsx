import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Microphone } from 'phosphor-react-native';
import { useFinSight } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';

export interface AskFinSightPillProps {
  label?: string;
}

/**
 * Single unobtrusive top-bar entry point into the FinSight voice & text assistant.
 * Replaces the intrusive bottom-docked toolbar without blocking screen content.
 */
export function AskFinSightPill({ label = 'Ask FinSight' }: AskFinSightPillProps) {
  const router = useRouter();
  const { sdk, palette, preferences } = useFinSight();

  return (
    <Pressable
      onPress={() => {
        void sdk.coordinator.triggerHaptic('listening_start');
        router.push('/assistant');
      }}
      accessible
      accessibilityRole="button"
      accessibilityLabel="Ask FinSight voice assistant"
      accessibilityHint="Open conversational banking assistant for balance, transfers, and questions"
      style={[
        styles.pill,
        {
          backgroundColor: palette.soft,
          borderColor: preferences.highContrast ? palette.brand : palette.line,
          borderWidth: preferences.highContrast ? 1.5 : 1,
        },
      ]}
    >
      <Microphone size={15} color={palette.brand} weight="fill" />
      <Text style={[styles.label, { color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: TOUCH_TARGETS.minControlHeight - 4,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  label: {
    fontSize: 13,
  },
});
