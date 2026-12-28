import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { usePathname } from 'expo-router';
import { useFinSight } from '@finsight/accessibility-react-native';
import { koboToSpokenNaira } from '@finsight/shared-types';
import { useAppStore } from '../store/useAppStore.ts';
import { bankingSimulator, ttsProvider } from '../lib/bankingClient.ts';
import { incomingPayments } from '../lib/paymentAlerts.ts';

export function PaymentAnnouncements() {
  const { sdk, preferences, isConversationActive, voiceState } = useFinSight();
  const revision = useAppStore(s => s.sessionRevision);
  const demo = useAppStore(s => s.isDemoSession);
  const local = useAppStore(s => s.notifications);
  const path = usePathname();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [pending, setPending] = useState<string[]>([]);
  const seen = useRef<Set<string> | undefined>(undefined);
  const { data } = useQuery({
    queryKey: ['notifications', revision],
    queryFn: () => bankingSimulator.getNotifications(),
    enabled: !demo,
  });
  const notices = demo ? local : data;
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!notices) return;
    const { ids, fresh } = incomingPayments(seen.current, notices);
    seen.current = ids;
    if (fresh.length) setPending(queue => [...queue, ...fresh.reverse()].slice(-10));
  }, [notices]);

  useEffect(() => {
    const id = pending[0] ?? '';
    if (!id || !active || isConversationActive || voiceState === 'speaking' ||
        !['/', '/receive', '/notifications', '/activity'].includes(path)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const safe = () => !cancelled && AppState.currentState === 'active' &&
      useAppStore.getState().sessionRevision === revision && !sdk.getScreenContext().requiresAuth &&
      ['idle', 'completed', 'paused', 'session_ended', 'cancelled'].includes(sdk.voiceStateMachine.getState());
    async function speak() {
      try {
        if (!safe() || await ttsProvider.isSpeaking()) {
          if (!cancelled) timer = setTimeout(speak, 1200);
          return;
        }
        const tx = await bankingSimulator.getTransactionStatus(id);
        if (cancelled) return;
        if (!safe() || await ttsProvider.isSpeaking()) {
          if (!cancelled) timer = setTimeout(speak, 1200);
          return;
        }
        if (tx && tx.id === id && tx.direction === 'credit' && tx.state === 'successful' && safe()) {
          const details = preferences.speakSensitiveInfo && !preferences.headphoneOnlyAudio;
          const pidgin = preferences.preferredLanguage === 'pcm-NG';
          const message = details
            ? (pidgin ? 'You don receive ' : 'Payment received. ') +
              koboToSpokenNaira(tx.amountKobo) + ' from ' + tx.counterpartyName
            : (pidgin ? 'Money don enter your account.' : 'Payment received.');
          // Consume before playback so navigating away cannot replay the same credit.
          setPending(queue => queue.filter(item => item !== id));
          await sdk.coordinator.announce({ text: message, priority: 'polite', containsSensitiveInfo: details });
        }
      } catch {
        // Keep the in-app receipt accessible even when speech or lookup fails.
      }
      if (!cancelled) setPending(queue => queue.filter(item => item !== id));
    }
    timer = setTimeout(speak, 500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [pending, active, revision, path, voiceState, isConversationActive, preferences, sdk]);
  return null;
}
