import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ACCESSIBILITY_PREFERENCES } from '@finsight/shared-types';
import {
  AnnouncementCoordinator,
  parseDeterministicCommand,
  parseSpokenNairaAmount,
} from './index.ts';

test('parses Nigerian spoken amounts and flags confusable pairs', () => {
  assert.equal(parseSpokenNairaAmount('five K').amountKobo, 500_000);
  assert.equal(parseSpokenNairaAmount('2.5k').amountKobo, 250_000);
  assert.equal(parseSpokenNairaAmount('seventy-five thousand five hundred naira').amountKobo, 7_550_000);

  const fifteen = parseSpokenNairaAmount('fifteen thousand naira');
  assert.equal(fifteen.amountKobo, 1_500_000);
  assert.ok(fifteen.confusableWarning?.includes('15,000'));
});

test('understands Nigerian English and Nigerian Pidgin financial commands', () => {
  assert.deepEqual(parseDeterministicCommand('How much remain for my account?'), { type: 'check_balance' });
  assert.deepEqual(parseDeterministicCommand('How much I don spend this week?'), {
    type: 'spending_summary',
    period: 'weekly',
    category: undefined,
  });
  assert.deepEqual(parseDeterministicCommand('I wan buy airtime'), {
    type: 'buy_airtime',
    amountKobo: undefined,
    network: undefined,
  });

  const transfer = parseDeterministicCommand('Send five K to David');
  assert.equal(transfer.type, 'initiate_transfer');
  if (transfer.type === 'initiate_transfer') {
    assert.equal(transfer.amountKobo, 500_000);
    assert.equal(transfer.recipientQuery, 'David');
  }

  const pidginTransfer = parseDeterministicCommand('Transfer two thousand give my brother');
  assert.equal(pidginTransfer.type, 'initiate_transfer');
  if (pidginTransfer.type === 'initiate_transfer') {
    assert.equal(pidginTransfer.amountKobo, 200_000);
    assert.equal(pidginTransfer.recipientQuery, 'brother');
  }
});

test('AnnouncementCoordinator avoids double-speaking over TalkBack and respects privacy', async () => {
  const spoken: string[] = [];
  const coordinator = new AnnouncementCoordinator({
    tts: {
      id: 'mock-tts',
      speak: async (text) => {
        spoken.push(text);
      },
      stop: async () => {},
      isSpeaking: async () => false,
    },
    preferences: { ...DEFAULT_ACCESSIBILITY_PREFERENCES, speakSensitiveInfo: false },
  });

  // Sensitive info blocked when speakSensitiveInfo is false
  await coordinator.announce({ text: 'Your balance is ₦128,450', containsSensitiveInfo: true });
  assert.equal(spoken.length, 0);

  // Allowed when user permits or explicitly requests
  coordinator.updatePreferences({ ...DEFAULT_ACCESSIBILITY_PREFERENCES, speakSensitiveInfo: true });
  await coordinator.announce({ text: 'Your balance is ₦128,450', containsSensitiveInfo: true });
  assert.equal(spoken.length, 1);

  // Skipped when TalkBack handles the live region directly
  coordinator.setScreenReaderEnabled(true);
  await coordinator.announce({ text: 'Saved', handledByScreenReader: true });
  assert.equal(spoken.length, 1);
});

