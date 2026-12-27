import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function SettingsIndexScreen() {
  const router = useRouter();
  const { palette, preferences, toggleTheme } = useFinSight();

  useScreenContext({
    screenId: 'settings',
    title: 'Settings',
    summary: 'Manage theme, accessibility preferences, voice assistant, and privacy.',
    availableActions: ['Toggle dark mode', 'Open accessibility settings', 'Open voice settings'],
  });

  return (
    <ScreenShell title="Settings" subtitle="Changes apply immediately across FinSight.">
      <View style={[styles.settingRow, { borderBottomColor: palette.line }]}>
        <View style={styles.textCol}>
          <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiBold }}>Dark mode</Text>
          <Text style={{ color: palette.muted, fontSize: 13, fontFamily: TYPOGRAPHY.uiRegular }}>
            Ocean Rhythm (dark) / Human Rhythm (light)
          </Text>
        </View>
        <Switch
          value={preferences.themeMode === 'dark'}
          onValueChange={toggleTheme}
          accessibilityLabel="Dark mode"
        />
      </View>

      <AccessibleButton label="Accessibility preferences" variant="secondary" onPress={() => router.push('/settings/accessibility')} />
      <AccessibleButton label="Voice & language settings" variant="secondary" onPress={() => router.push('/settings/voice')} />
      <AccessibleButton label="Security & PIN" variant="secondary" onPress={() => router.push('/settings/security')} />
      <AccessibleButton label="Help centre & FAQs" variant="secondary" onPress={() => router.push('/settings/help')} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    minHeight: TOUCH_TARGETS.minControlHeight + 12,
  },
  textCol: { flex: 1, gap: 4, paddingRight: 12 },
});

