import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bell } from 'phosphor-react-native';
import { useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { useAppStore } from '../src/store/useAppStore.ts';
import { ScreenShell } from '../src/components/ScreenShell.tsx';

export default function NotificationsScreen() {
  const { palette } = useFinSight();
  const notifications = useAppStore((s) => s.notifications);
  const markNotificationRead = useAppStore((s) => s.markNotificationRead);

  useScreenContext({
    screenId: 'notifications',
    title: 'Notifications',
    summary: `You have ${notifications.filter((n) => !n.isRead).length} unread notifications.`,
    availableActions: ['Tap notification to mark as read'],
    nextStepHint: 'Tap any unread notification to mark it as read, or go back home.',
  });

  return (
    <ScreenShell title="Notifications" subtitle="Activity, budget, and security alerts.">
      {notifications.map((n) => (
        <Pressable
          key={n.id}
          onPress={() => markNotificationRead(n.id)}
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${n.isRead ? '' : 'Unread. '}${n.title}. ${n.body}`}
          style={[
            styles.card,
            {
              backgroundColor: n.isRead ? 'transparent' : palette.soft,
              borderColor: palette.line,
            },
          ]}
        >
          <View style={styles.top}>
            <Bell size={18} color={n.isRead ? palette.muted : palette.brand} weight={n.isRead ? 'regular' : 'fill'} />
            <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold, flex: 1 }}>{n.title}</Text>
            <Text style={{ color: palette.muted, fontSize: 12 }}>{n.createdAtLabel}</Text>
          </View>
          <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, fontFamily: TYPOGRAPHY.uiRegular }}>
            {n.body}
          </Text>
        </Pressable>
      ))}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});

