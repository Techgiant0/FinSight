import test from 'node:test';
import assert from 'node:assert/strict';
import { FinSightBankingSimulator, NairaTrustMockAdapter } from '@finsight/banking-simulator';
import { nairaToKobo } from '@finsight/shared-types';
import type { STTCallbacks } from '@finsight/voice-engine';
import { AccessibleOnboardingEngine, FinSightSDK } from './index.ts';

function createTestSDK(preset: 'demo' | 'acceptance' = 'demo') {
  const spoken: string[] = [];
  const banking = new FinSightBankingSimulator({ preset });
  const sdk = FinSightSDK.init({
    bankingAdapter: banking,
    ttsProvider: {
      id: 'test-tts',
      speak: async (text) => {
        spoken.push(text);
      },
      stop: async () => {},
      isSpeaking: async () => false,
    },
  });
  return { sdk, banking, spoken };
}

test('SDK answers balance enquiry in spoken Naira and supports screen context commands', async () => {
  const { sdk, spoken } = createTestSDK('acceptance');
  sdk.updatePreferences({ speakSensitiveInfo: true });
  const res = await sdk.processUserUtterance('How much remain for my account?');
  assert.ok(res.replyText.includes('seventy-five thousand, five hundred naira'));
  assert.equal(spoken.length, 1);

  sdk.registerScreenContext({
    screenId: 'transfer_review',
    title: 'Review Transfer',
    summary: 'Confirm recipient, amount and fee before entering PIN.',
    availableActions: ['Read details aloud', 'Confirm transfer', 'Edit details'],
  });
  const where = await sdk.processUserUtterance('Where am I?');
  assert.ok(where.replyText.includes('Review Transfer'));
});

test('private financial replies and repeats stay out of app speech until explicitly enabled', async () => {
  const { sdk, spoken } = createTestSDK('acceptance');
  const balance = await sdk.processUserUtterance('Read my balance');
  const repeated = await sdk.processUserUtterance('Repeat that');
  assert.equal(repeated.replyText, balance.replyText);
  assert.equal(spoken.length, 0);

  sdk.updatePreferences({ speakSensitiveInfo: true });
  await sdk.processUserUtterance('Repeat that');
  assert.equal(spoken.length, 1);
});

test('suspending a voice session while permission is pending prevents capture', async () => {
  let resolvePermission!: (allowed: boolean) => void;
  let permissionRequested!: () => void;
  const requested = new Promise<void>((resolve) => { permissionRequested = resolve; });
  let started = false;
  const sdk = FinSightSDK.init({
    bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
    sttProvider: {
      id: 'test-stt',
      isAvailable: async () => true,
      requestPermission: () => new Promise<boolean>((resolve) => {
        resolvePermission = resolve;
        permissionRequested();
      }),
      startListening: async () => { started = true; },
      stopListening: async () => {},
      abort: async () => {},
    },
    ttsProvider: {
      id: 'test-tts',
      speak: async () => {},
      stop: async () => {},
      isSpeaking: async () => false,
    },
  });
  const listening = sdk.startVoiceListening();
  await requested;
  await sdk.suspendVoiceInteraction();
  resolvePermission(true);
  await listening;
  assert.equal(started, false);
});

test('a voice reply that finishes after suspension is silent and cannot rearm capture', async () => {
  let callbacks!: STTCallbacks;
  let finishReply!: () => void;
  let generationStarted!: () => void;
  const started = new Promise<void>((resolve) => { generationStarted = resolve; });
  const spoken: string[] = [];
  const results: string[] = [];
  const sdk = FinSightSDK.init({
    bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
    sttProvider: {
      id: 'test-stt',
      isAvailable: async () => true,
      requestPermission: async () => true,
      startListening: async (_language, handlers) => { callbacks = handlers; },
      stopListening: async () => {},
      abort: async () => {},
    },
    llmProvider: {
      id: 'test-llm',
      isAvailable: async () => true,
      interpret: async () => {
        await new Promise<void>((resolve) => { finishReply = resolve; generationStarted(); });
        return { replyText: 'A late reply', toolCalls: [], isFallback: false, providerLabel: 'test', latencyMs: 0 };
      },
    },
    ttsProvider: {
      id: 'test-tts',
      speak: async (text) => { spoken.push(text); },
      stop: async () => {},
      isSpeaking: async () => false,
    },
  });
  await sdk.startVoiceListening(undefined, (result) => { results.push(result.replyText); });
  const transcript = callbacks.onFinalResult('Explain inflation');
  await started;
  await sdk.suspendVoiceInteraction();
  finishReply();
  await transcript;
  assert.deepEqual(spoken, []);
  assert.deepEqual(results, []);
});

test('SDK resolves ambiguous beneficiary "David", handles amount correction, and invalidates prior confirmation', async () => {
  const { sdk } = createTestSDK('demo');

  // "David" matches both David Adeyemi & David Okafor
  const step1 = await sdk.processUserUtterance('Send five K to David');
  assert.equal(step1.voiceState, 'awaiting_clarification');
  assert.equal(step1.clarificationOptions?.length, 2);

  // Pick David Adeyemi -> prepares ₦5,000 preview
  const step2 = await sdk.processUserUtterance('David Adeyemi');
  assert.equal(step2.voiceState, 'awaiting_confirmation');
  if (!step2.preview) throw new Error('Expected step2.preview');
  const oldSessionId = step2.preview.confirmationSessionId;
  const oldSnapshotHash = step2.preview.snapshotHash;
  assert.equal(step2.preview.amountKobo, nairaToKobo('5000'));

  // User corrects amount: "Make it three thousand instead" -> invalidates old session & prepares new preview
  const step3 = await sdk.processUserUtterance('Make it three thousand instead');
  assert.equal(step3.voiceState, 'awaiting_confirmation');
  if (!step3.preview) throw new Error('Expected step3.preview');
  assert.notEqual(step3.preview.confirmationSessionId, oldSessionId);
  assert.equal(step3.preview.amountKobo, nairaToKobo('3000'));

  // Old session cannot execute anymore!
  await assert.rejects(() =>
    sdk.banking.executeTransfer({
      confirmationSessionId: oldSessionId,
      snapshotHash: oldSnapshotHash,
      idempotencyKey: 'idem_stale',
      correlationId: 'corr_stale',
      authorization: { method: 'pin', pin: '1234' },
    }),
  );
});

test('SDK works with NairaTrustMockAdapter and refuses unsupported capabilities gracefully', async () => {
  const nt = new NairaTrustMockAdapter();
  const sdk = FinSightSDK.init({
    bankingAdapter: nt,
    ttsProvider: {
      id: 'test-tts',
      speak: async () => {},
      stop: async () => {},
      isSpeaking: async () => false,
    },
  });

  const bal = await sdk.processUserUtterance('What is my balance?');
  assert.ok(bal.replyText.includes('two hundred forty-five thousand naira'));

  const unsupported = await sdk.processUserUtterance('How much did I spend this month?');
  assert.equal(unsupported.voiceState, 'error');
  assert.ok(unsupported.replyText.includes('does not support'));
});

test('SDK supports complete conversational new-beneficiary transfer and Nigerian Pidgin corrections', async () => {
  const { sdk } = createTestSDK('demo');

  const step1 = await sdk.processUserUtterance('Send five thousand naira to Bola');
  assert.equal(step1.voiceState, 'awaiting_clarification');
  assert.ok(step1.replyText.includes('bank and 10-digit account number'));

  const step2 = await sdk.processUserUtterance('Kuda 0678912345');
  assert.equal(step2.voiceState, 'awaiting_confirmation');
  assert.equal(step2.preview?.recipientName, 'Bola Ogunleye');
  assert.equal(step2.preview?.recipientBankName, 'Kuda');

  const step3 = await sdk.processUserUtterance('No be five thousand, na fifteen thousand');
  assert.equal(step3.voiceState, 'awaiting_confirmation');
  assert.equal(step3.preview?.amountKobo, nairaToKobo('15000'));
});

test('AccessibleOnboardingEngine guides blind users step-by-step without speaking passwords or PINs', () => {
  const guide = new AccessibleOnboardingEngine();
  assert.equal(guide.getState().step, 'collect_name');
  const s1 = guide.submitSpokenOrTypedStep('My name is Simon Samuel');
  assert.equal(s1.step, 'collect_email');
  assert.equal(s1.fullName, 'Simon Samuel');

  const s2 = guide.submitSpokenOrTypedStep('simon at example dot com');
  assert.equal(s2.step, 'review_profile');
  assert.equal(s2.email, 'simon@example.com');

  const s3 = guide.submitSpokenOrTypedStep('Confirm');
  assert.equal(s3.step, 'create_password');
});
