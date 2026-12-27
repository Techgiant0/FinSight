// West Africa Time is UTC+1 year-round. Weeks start on Monday.
export function lagosPeriodStart(period: 'daily' | 'weekly' | 'monthly', now: number): number {
  const local = new Date(now + 3_600_000);
  local.setUTCHours(0, 0, 0, 0);
  if (period === 'monthly') local.setUTCDate(1);
  if (period === 'weekly') local.setUTCDate(local.getUTCDate() - ((local.getUTCDay() + 6) % 7));
  return local.getTime() - 3_600_000;
}
