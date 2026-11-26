import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidTransactionTransition,
  canTransitionTransaction,
  computeConfirmationSnapshotHash,
} from './index.ts';

test('transaction lifecycle prevents skipping confirmation and authentication', () => {
  assert.equal(canTransitionTransaction('draft', 'successful'), false);
  assert.equal(canTransitionTransaction('draft', 'awaiting_confirmation'), true);
  assert.equal(canTransitionTransaction('awaiting_confirmation', 'awaiting_authentication'), true);
  assert.equal(canTransitionTransaction('awaiting_authentication', 'processing'), true);
  assert.equal(canTransitionTransaction('processing', 'successful'), true);
  assert.throws(() => assertValidTransactionTransition('draft', 'successful'));
});

test('confirmation snapshot hash changes when any transaction detail changes', () => {
  const base = {
    senderAccountId: 'acc_demo_1',
    recipientName: 'David Adeyemi',
    recipientAccountNumber: '0123456789',
    recipientBankCode: '058',
    amountKobo: 250_000,
    feeKobo: 1_000,
    totalDebitKobo: 251_000,
    narration: 'Lunch',
  };
  const h1 = computeConfirmationSnapshotHash(base);
  const h2 = computeConfirmationSnapshotHash({ ...base, amountKobo: 300_000, totalDebitKobo: 301_000 });
  const h3 = computeConfirmationSnapshotHash({ ...base, recipientAccountNumber: '0123456780' });
  assert.notEqual(h1, h2);
  assert.notEqual(h1, h3);
  assert.equal(h1, computeConfirmationSnapshotHash({ ...base }));
});

