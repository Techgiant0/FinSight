import type { QueryClient } from '@tanstack/react-query';

const accountKeys = new Set(['notifications', 'transactions', 'accounts', 'insights', 'budgets', 'statement']);

export function refreshAccount(client: QueryClient) {
  return client.invalidateQueries({
    predicate: query => accountKeys.has(String(query.queryKey[0])),
  }, { cancelRefetch: false });
}

// Poll only while a cloud session is visible. React Query coalesces active reads.
// No publication changes or persistent socket are required.
export function watchAccount(refresh: () => Promise<void>, foreground: boolean) {
  let timer: ReturnType<typeof setInterval> | undefined;
  function setActive(active: boolean) {
    if (timer) clearInterval(timer);
    timer = undefined;
    if (active) {
      void refresh();
      timer = setInterval(() => void refresh(), 15_000);
    }
  }
  setActive(foreground);
  return { setActive, stop: () => setActive(false) };
}
