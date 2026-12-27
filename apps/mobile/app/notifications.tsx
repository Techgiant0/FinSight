import { useScreenContext } from '../src/lib/useFocusedScreen.ts';
import React from 'react';
import { useRouter } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'phosphor-react-native';
import { useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { bankingSimulator, isCloudBackendActive } from '../src/lib/bankingClient.ts';
import { useAppStore } from '../src/store/useAppStore.ts';
import { ScreenShell } from '../src/components/ScreenShell.tsx';

export default function NotificationsScreen() {
  const router = useRouter();
  const { palette } = useFinSight();
  const queryClient = useQueryClient();
  const localNotifications = useAppStore((s) => s.notifications);
  const markLocalRead = useAppStore((s) => s.markNotificationRead);
  const cloudActive = isCloudBackendActive();

  const revision = useAppStore(s => s.sessionRevision);
  const [notice, setNotice] = React.useState('');
  const opening = React.useRef(false);
  const { data: cloudNotifications, isPending, isError, refetch } = useQuery({
    queryKey: ['notifications', revision],
    queryFn: () => bankingSimulator.getNotifications(),
    enabled: cloudActive,
  });

  const notifications = cloudActive ? cloudNotifications ?? [] : localNotifications;

  useScreenContext({
    screenId: 'notifications',
    title: 'Notifications',
    summary: `You have ${notifications.filter((n) => !n.isRead).length} unread notifications.`,
    availableActions: ['Mark as read', 'Open linked transaction receipt'],
    nextStepHint: 'Tap any unread notification to mark it as read, or go back home.',
  });

  const openNotification = async (item: typeof notifications[number]) => {
    if (opening.current) return;
    opening.current = true;
    setNotice('');
    try {
      if (!item.isRead) {
        if (cloudActive) {
          await bankingSimulator.markNotificationRead(item.id);
          if (useAppStore.getState().sessionRevision !== revision) return;
          void queryClient.invalidateQueries({ queryKey: ['notifications'] });
        } else {
          markLocalRead(item.id);
        }
      }
      if (!item.transactionId) return;
      const transaction = await bankingSimulator.getTransactionStatus(item.transactionId);
      if (useAppStore.getState().sessionRevision !== revision) return;
      if (!transaction || transaction.id !== item.transactionId) {
        setNotice('Receipt unavailable. Try again or check Activity.');
        return;
      }
      useAppStore.getState().setSelectedTransaction(transaction);
      router.push('/transaction-detail');
    } catch {
      setNotice('Could not open this notification. Tap it to retry.');
    } finally {
      opening.current = false;
    }
  };

  return (
    <ScreenShell title="Notifications" subtitle="Incoming, outgoing, budget, and security alerts.">
      {notice ? <Text accessibilityRole="alert" style={{ color: palette.errorText }}>{notice}</Text> : null}
      {cloudActive && isError ? <Pressable accessibilityRole="button" onPress={() => void refetch()} style={{ minHeight: 48 }}>
        <Text style={{ color: palette.errorText }}>Alerts unavailable. Retry</Text>
      </Pressable> : !notifications.length ? <Text style={{ color: palette.ink }}>
        {cloudActive && isPending ? 'Loading notifications…' : 'No notifications yet.'}
      </Text> : null}
      {notifications.map((n) => (
        <Pressable
          key={n.id}
          disabled={n.isRead && !n.transactionId}
          accessibilityHint={n.transactionId ? 'Open transaction receipt' : n.isRead ? undefined : 'Mark as read'}
          onPress={() => void openNotification(n)}
          accessible
          accessibilityRole={n.isRead && !n.transactionId ? "text" : "button"}
          accessibilityLabel={Platform.OS === 'web' ? undefined : [n.isRead ? 'Read' : 'Unread', n.title, n.createdAtLabel, n.body,
            n.transactionId ? 'View receipt' : ''].join(' ')}
          style={[
            styles.card,
            {
              backgroundColor: n.isRead ? 'transparent' : palette.soft,
              borderColor: palette.line,
            },
          ]}
        >
          <Text style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }}>{n.isRead ? 'Read' : 'Unread'}</Text>
          <View style={styles.top}>
            <Bell size={18} color={n.isRead ? palette.muted : palette.brand} weight={n.isRead ? 'regular' : 'fill'} />
            <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiBold, flex: 1 }}>{n.title}</Text>
            <Text style={{ color: palette.muted, fontSize: 12 }}>{n.createdAtLabel}</Text>
          </View>
          <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, fontFamily: TYPOGRAPHY.uiRegular }}>
            {n.body}
          </Text>
          {n.transactionId ? <Text style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }}>View receipt</Text> : null}
        </Pressable>
      ))}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
