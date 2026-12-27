import { useRef, useState } from 'react';
import { useAppStore } from '../store/useAppStore.ts';

// Retain only the operation key and non-secret form identity until a receipt is confirmed.
export function useBillAttempt() {
  const revision = useAppStore(s => s.sessionRevision);
  const attempts = useRef(new Map<string, string>());
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const current = () => revision === useAppStore.getState().sessionRevision;
  const active = useRef('');
  return {
    busy, current,
    begin(details: string) {
      if (locked.current || !current()) return;
      locked.current = true;
      setBusy(true);
      active.current = JSON.stringify([revision, details]);
      const key = attempts.current.get(active.current) ?? `bill_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      attempts.current.set(active.current, key);
      return key;
    },
    complete() { attempts.current.delete(active.current); },
    finish() {
      locked.current = false;
      setBusy(false);
    },
  };
}
