type Notice = { category: string; transactionId?: string; isRead: boolean };

// Seed each session from its first snapshot, including read messages.
export function incomingPayments(seen: Set<string> | undefined, notices: Notice[]) {
  const ids = seen ?? new Set<string>();
  const fresh: string[] = [];
  for (const notice of notices) {
    const id = notice.transactionId;
    if (notice.category !== 'incoming' || !id || ids.has(id)) continue;
    ids.add(id);
    if (seen && !notice.isRead) fresh.push(id);
  }
  return { ids, fresh };
}
