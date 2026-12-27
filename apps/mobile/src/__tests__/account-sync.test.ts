import { watchAccount } from '../lib/accountSync.ts';

test('refreshes on foreground and periodically, stopping on background and session change', () => {
  jest.useFakeTimers();
  try {
    const refresh = jest.fn(async () => {});
    const watch = watchAccount(refresh, true);
    jest.advanceTimersByTime(30_000);
    expect(refresh).toHaveBeenCalledTimes(3);
    watch.setActive(false);
    jest.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(3);
    watch.setActive(true);
    expect(refresh).toHaveBeenCalledTimes(4);
    watch.stop();
    jest.advanceTimersByTime(30_000);
    expect(refresh).toHaveBeenCalledTimes(4);
  } finally {
    jest.useRealTimers();
  }
});
