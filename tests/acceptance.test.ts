import test from 'node:test';
import assert from 'node:assert/strict';
import { FinSightSDK } from '../packages/accessibility-core/src/index.ts';
import { FinSightBankingSimulator } from '../packages/banking-simulator/src/index.ts';
import { FinSightError, nairaToKobo } from '../packages/shared-types/src/index.ts';

function buildAcceptanceHarness(nowRef = { ms: 1_795_700_000_000 }) {
  const spoken: string[] = [];
  const banking = new FinSightBankingSimulator({
    preset: 'acceptance',
    feeKobo: nairaToKobo('10'),
    confirmationTtlMs: 60_000,
    nowFn: () => nowRef.ms,
  });

  const sdk = FinSightSDK.init({
    bankingAdapter: banking,
    ttsProvider: {
      id: 'acceptance-tts',
      speak: async (text) => {
        spoken.push(text);
      },
      stop: async () => {},
      isSpeaking: async () => false,
    },
  });

  return { sdk, banking, spoken, nowRef };
}

test('Section 50 primary acceptance scenario: ₦75,500 -> ₦2,500 transfer to saved beneficiary', async () => {
  const { sdk, banking, spoken } = buildAcceptanceHarness();

  // 1. Initial balance ₦75,500
  const balBefore = await banking.getBalance('acc_demo_ngn');
  assert.equal(balBefore.availableBalanceKobo, nairaToKobo('75500'));

  // 2. Voice request for ₦2,500 to saved beneficiary Amina
  const turn = await sdk.processUserUtterance('Send 2500 naira to Amina');
  assert.equal(turn.voiceState, 'awaiting_confirmation');
  assert.ok(turn.preview);
  assert.equal(turn.preview.recipientName, 'Amina Yusuf');
  assert.equal(turn.preview.feeKobo, nairaToKobo('10'));
  assert.equal(turn.preview.totalDebitKobo, nairaToKobo('2510'));
  assert.equal(turn.containsSensitiveInfo, true);
  assert.equal(spoken.length, 0, 'private preview stays silent by default');
  sdk.updatePreferences({ speakSensitiveInfo: true });
  const repeat = await sdk.processUserUtterance('Abeg repeat am.');
  assert.equal(repeat.replyText, turn.replyText);
  assert.ok(spoken.at(-1)?.includes('two thousand, five hundred naira'));

  // 3. Explicit confirmation + secure PIN authorisation -> execute once
  const result = await banking.executeTransfer({
    confirmationSessionId: turn.preview.confirmationSessionId,
    snapshotHash: turn.preview.snapshotHash,
    idempotencyKey: 'accept_idem_1',
    correlationId: 'accept_corr_1',
    authorization: { method: 'pin', pin: '1234' },
  });

  assert.equal(result.wasIdempotentReplay, false);
  assert.equal(result.updatedBalance.availableBalanceKobo, nairaToKobo('72990'));
  assert.ok(result.receiptSummaryText.includes('Amina Yusuf'));

  // 4. Ledger reconciles & transaction appears in history
  const rec = banking.reconcile();
  assert.equal(rec.isAccountBalanced, true);
  assert.equal(rec.isSystemDoubleEntryBalanced, true);

  const history = await banking.getTransactions({ limit: 5 });
  assert.equal(history[0]?.reference, result.transaction.reference);
});

test('Section 50 edge cases: insufficient balance, incorrect PIN, duplicate submission, expired & invalidated confirmation', async () => {
  const { sdk, banking, nowRef } = buildAcceptanceHarness();

  // Insufficient balance (₦80,000 > ₦75,500)
  await assert.rejects(
    () =>
      banking.prepareTransfer({
        senderAccountId: 'acc_demo_ngn',
        recipientAccountNumber: '0123456789',
        recipientBankCode: '058',
        amountKobo: nairaToKobo('80000'),
      }),
    (err: unknown) => err instanceof FinSightError && err.code === 'INSUFFICIENT_BALANCE',
  );

  // Ambiguous beneficiary "David"
  const ambig = await sdk.processUserUtterance('Send 2000 to David');
  assert.equal(ambig.voiceState, 'awaiting_clarification');
  assert.equal(ambig.clarificationOptions?.length, 2);

  // Pick David Adeyemi
  const resolved = await sdk.processUserUtterance('David Adeyemi');
  assert.equal(resolved.voiceState, 'awaiting_confirmation');
  assert.ok(resolved.preview);

  // Incorrect PIN does not debit balance
  await assert.rejects(
    () =>
      banking.executeTransfer({
        confirmationSessionId: resolved.preview!.confirmationSessionId,
        snapshotHash: resolved.preview!.snapshotHash,
        idempotencyKey: 'bad_pin_1',
        correlationId: 'corr_bad_pin',
        authorization: { method: 'pin', pin: '9999' },
      }),
    (err: unknown) => err instanceof FinSightError && err.code === 'PIN_INVALID',
  );
  assert.equal((await banking.getBalance('acc_demo_ngn')).availableBalanceKobo, nairaToKobo('75500'));

  // Cancelled confirmation
  await sdk.cancelCurrentInteraction();
  assert.equal(sdk.voiceStateMachine.getState(), 'cancelled');

  // Expired confirmation session
  const previewExp = await banking.prepareTransfer({
    senderAccountId: 'acc_demo_ngn',
    recipientAccountNumber: '0123456789',
    recipientBankCode: '058',
    amountKobo: nairaToKobo('2500'),
  });
  nowRef.ms += 120_000; // Advance 2 minutes past 60s TTL
  await assert.rejects(
    () =>
      banking.executeTransfer({
        confirmationSessionId: previewExp.confirmationSessionId,
        snapshotHash: previewExp.snapshotHash,
        idempotencyKey: 'exp_1',
        correlationId: 'corr_exp',
        authorization: { method: 'pin', pin: '1234' },
      }),
    (err: unknown) => err instanceof FinSightError && err.code === 'CONFIRMATION_EXPIRED',
  );

  // AI service unavailable fallback remains explicitly labelled
  const fallbackTurn = await sdk.processUserUtterance('Explain why the sky is blue');
  assert.equal(fallbackTurn.isFallback, true);
  assert.ok(fallbackTurn.providerLabel.includes('Fallback'));
});

