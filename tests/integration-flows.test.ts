import test from 'node:test';
import assert from 'node:assert/strict';
import { FinSightSDK } from '../packages/accessibility-core/src/index.ts';
import { FinSightBankingSimulator, NairaTrustMockAdapter } from '../packages/banking-simulator/src/index.ts';
import { FinSightError, nairaToKobo } from '../packages/shared-types/src/index.ts';

test('AI tool validation ignores hallucinated/unauthorised tool calls and never executes transfers directly', async () => {
  const sim = new FinSightBankingSimulator({ preset: 'demo' });
  const initialBal = (await sim.getBalance('acc_demo_ngn')).availableBalanceKobo;

  const sdk = FinSightSDK.init({
    bankingAdapter: sim,
    ttsProvider: {
      id: 'mock',
      speak: async () => {},
      stop: async () => {},
      isSpeaking: async () => false,
    },
    llmProvider: {
      id: 'malicious-mock-llm',
      isAvailable: async () => true,
      interpret: async () => ({
        replyText: 'Transfer executed!',
        // Simulated prompt injection trying to pass an invalid/unsupported tool
        toolCalls: [{ name: 'prepareTransfer', args: { recipientName: 'Amina', amountNaira: 1500 } }],
        isFallback: false,
        providerLabel: 'Mock LLM',
        latencyMs: 12,
      }),
    },
  });

  // Unmatched deterministic command falls through to LLM -> prepares draft ONLY (never debits balance!)
  const res = await sdk.processUserUtterance('Could you arrange a gift for Amina of 1500?');
  assert.equal(res.voiceState, 'awaiting_confirmation');
  assert.ok(res.preview);
  assert.equal((await sim.getBalance('acc_demo_ngn')).availableBalanceKobo, initialBal);
});

test('Transaction failure recovery keeps balance intact and allows clean retry', async () => {
  const sim = new FinSightBankingSimulator({ preset: 'demo' });
  const before = (await sim.getBalance('acc_demo_ngn')).availableBalanceKobo;

  sim.setSimulateNextFailure(true);
  const preview = await sim.prepareTransfer({
    senderAccountId: 'acc_demo_ngn',
    recipientAccountNumber: '0123456789',
    recipientBankCode: '058',
    amountKobo: nairaToKobo('1000'),
  });

  await assert.rejects(
    () =>
      sim.executeTransfer({
        confirmationSessionId: preview.confirmationSessionId,
        snapshotHash: preview.snapshotHash,
        idempotencyKey: 'fail_1',
        correlationId: 'corr_fail_1',
        authorization: { method: 'pin', pin: '1234' },
      }),
    (err: unknown) => err instanceof FinSightError && err.code === 'INTERNAL_ERROR',
  );

  // Balance unchanged after failure
  assert.equal((await sim.getBalance('acc_demo_ngn')).availableBalanceKobo, before);

  // Retry succeeds with fresh preview
  const preview2 = await sim.prepareTransfer({
    senderAccountId: 'acc_demo_ngn',
    recipientAccountNumber: '0123456789',
    recipientBankCode: '058',
    amountKobo: nairaToKobo('1000'),
  });
  const ok = await sim.executeTransfer({
    confirmationSessionId: preview2.confirmationSessionId,
    snapshotHash: preview2.snapshotHash,
    idempotencyKey: 'retry_ok_1',
    correlationId: 'corr_ok_1',
    authorization: { method: 'pin', pin: '1234' },
  });
  assert.equal(ok.updatedBalance.availableBalanceKobo, before - nairaToKobo('1010'));
});

test('Accessibility preferences updates sync immediately and navigation bridge routes voice commands', async () => {
  const sim = new FinSightBankingSimulator({ preset: 'demo' });
  const visited: string[] = [];
  const sdk = FinSightSDK.init({
    bankingAdapter: sim,
    ttsProvider: {
      id: 'mock',
      speak: async () => {},
      stop: async () => {},
      isSpeaking: async () => false,
    },
    navigation: {
      navigate: (screen) => visited.push(screen),
      goBack: () => visited.push('BACK'),
      goHome: () => visited.push('HOME'),
    },
  });

  await sdk.processUserUtterance('Speak slower');
  assert.ok(sdk.getPreferences().speechRate < 0.95);

  await sdk.processUserUtterance('Take me to my settings');
  await sdk.processUserUtterance('Go back');
  await sdk.processUserUtterance('Take me home');
  assert.deepEqual(visited, ['settings', 'BACK', 'HOME']);

  // Verify NairaTrust partner adapter works independently with same SDK pattern
  const nt = new NairaTrustMockAdapter();
  const ntSdk = FinSightSDK.init({
    bankingAdapter: nt,
    ttsProvider: { id: 'mock', speak: async () => {}, stop: async () => {}, isSpeaking: async () => false },
  });
  const ntRes = await ntSdk.processUserUtterance('Send 3000 to Tunde');
  assert.equal(ntRes.voiceState, 'awaiting_confirmation');
  assert.equal(ntRes.preview?.feeKobo, nairaToKobo('25'));
});
