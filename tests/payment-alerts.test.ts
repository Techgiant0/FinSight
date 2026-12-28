import test from 'node:test';
import assert from 'node:assert/strict';
import { incomingPayments } from '../apps/mobile/src/lib/paymentAlerts.ts';

test('payment speech excludes history, duplicate transaction IDs, read notices and outgoing transfers', () => {
  const old = { category: 'incoming', transactionId: 'old', isRead: false };
  const initial = incomingPayments(undefined, [old]);
  assert.deepEqual(initial.fresh, []);
  const next = { ...old, transactionId: 'new' };
  assert.deepEqual(incomingPayments(initial.ids, [old, next, next,
    { ...old, transactionId: 'read', isRead: true },
    { ...old, transactionId: 'sent', category: 'outgoing' }]).fresh, ['new']);
  assert.deepEqual(incomingPayments(initial.ids, [next]).fresh, []);
  assert.deepEqual(incomingPayments(undefined, [next]).fresh, []);
});
