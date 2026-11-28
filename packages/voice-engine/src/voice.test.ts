import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ACCESSIBILITY_PREFERENCES } from '@finsight/shared-types';
import {
  AnnouncementCoordinator,
  formatSpeechForNigerianLocale,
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
    askBiggest: false,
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

  const pidginTransfer = parseDeterministicCommand('Abeg send two thousand give my brother');
  assert.equal(pidginTransfer.type, 'initiate_transfer');
  if (pidginTransfer.type === 'initiate_transfer') {
    assert.equal(pidginTransfer.amountKobo, 200_000);
    assert.equal(pidginTransfer.recipientQuery, 'brother');
  }

  const pidginCorrection = parseDeterministicCommand('No be five thousand, na fifteen thousand');
  assert.equal(pidginCorrection.type, 'update_draft_amount');
  if (pidginCorrection.type === 'update_draft_amount') {
    assert.equal(pidginCorrection.amountKobo, 1_500_000);
    assert.ok(pidginCorrection.confusableWarning?.includes('15,000'));
  }

  assert.deepEqual(parseDeterministicCommand('Wetin be my last transaction?'), {
    type: 'transaction_history',
    direction: 'all',
    limit: 1,
    timeframe: 'all',
  });
  assert.deepEqual(parseDeterministicCommand('How much have I saved?'), { type: 'savings_status' });
  assert.deepEqual(parseDeterministicCommand('Am I close to exceeding my budget?'), { type: 'budget_status' });
  assert.deepEqual(parseDeterministicCommand('What should I do next?'), { type: 'what_next' });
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

test('formatSpeechForNigerianLocale normalizes naira symbols, banks, utilities, and Pidgin phrasing', () => {
  const sample = formatSpeechForNigerianLocale(
    'Your ₦128,450.00 balance covers ₦2,500.50 to GTBank via NIBSS NIP or EKEDC.',
    'en-NG',
  );
  assert.equal(
    sample,
    'Your 128,450 naira balance covers 2,500 naira and 50 kobo to G T Bank via Nibs N I P instant payment or Eko Electricity.',
  );

  const pidgin = formatSpeechForNigerianLocale('Abeg wetin dey inside my OPay account?', 'pcm-NG');
  assert.equal(pidgin, 'ah-beg weh-tin day inside my O-Pay account?');
});

