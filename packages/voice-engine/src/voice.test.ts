import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ACCESSIBILITY_PREFERENCES } from '@finsight/shared-types';
import {
  AnnouncementCoordinator,
  VoiceStateMachine,
  detectNigerianPidgin,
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

test('formatSpeechForNigerianLocale normalizes naira symbols, banks, MTN telecom, utilities, and Pidgin phrasing', () => {
  const sample = formatSpeechForNigerianLocale(
    'Your ₦128,450.00 balance covers ₦2,500.50 to GTBank via NIBSS NIP, MTN airtime, or EKEDC.',
    'en-NG',
  );
  assert.equal(
    sample,
    'Your 128,450 naira balance covers 2,500 naira and 50 kobo to G T Bank via Nibs N I P instant payment, M T N airtime, or Eko Electricity.',
  );

  const pidgin = formatSpeechForNigerianLocale('Abeg wetin dey inside my OPay account?', 'pcm-NG');
  assert.equal(pidgin, 'ah-beg weh-tin day inside my O-Pay account?');
});

test('VoiceStateMachine supports explicit voice states, language switches, and sanitized diagnostics', () => {
  const vm = new VoiceStateMachine();
  const s1 = vm.beginSession();
  vm.transition('requesting_permission', { providerId: 'expo-audio', detail: 'Bearer secretToken123 account 0123456789' });
  vm.transition('listening', { providerId: 'expo-audio' });
  assert.equal(vm.isActivelyCapturing(), true);
  assert.equal(vm.isBusy(), true);

  const diags = vm.getDiagnostics();
  assert.equal(diags[1]?.detail?.includes('secretToken123'), false);
  assert.equal(diags[1]?.detail?.includes('0123456789'), false);
  assert.equal(vm.getSessionId(), s1);

  assert.deepEqual(parseDeterministicCommand('Speak Pidgin'), { type: 'switch_language', language: 'pcm-NG' });
  assert.deepEqual(parseDeterministicCommand('Speak English'), { type: 'switch_language', language: 'en-NG' });
});

test('handles Nigerian entities, NUBAN digit spacing, natural Pidgin phrases, and preference voice commands', () => {
  const spoken = formatSpeechForNigerianLocale(
    'Send via PalmPay, Moniepoint or GTBank to Samuel Okafor in Abuja with NIN and BVN for account 0123456789 using MTN.',
    'en-NG',
  );
  assert.ok(spoken.includes('Palm-Pay'));
  assert.ok(spoken.includes('Monie-point'));
  assert.ok(spoken.includes('Oh-kah-for'));
  assert.ok(spoken.includes('Ah-boo-jah'));
  assert.ok(spoken.includes('N I N'));
  assert.ok(spoken.includes('B V N'));
  assert.ok(spoken.includes('0 1 2, 3 4 5, 6 7 8 9'));
  assert.ok(spoken.includes('M T N'));

  assert.equal(detectNigerianPidgin('Abeg, how much I get for my account?'), true);
  assert.equal(detectNigerianPidgin('What is my balance?'), false);

  assert.deepEqual(parseDeterministicCommand('Abeg, how much I get for my account?'), { type: 'check_balance' });
  assert.deepEqual(parseDeterministicCommand('Abeg, talk am again'), { type: 'repeat_last' });
  assert.deepEqual(parseDeterministicCommand('Cancel everything'), { type: 'cancel_or_stop' });

  const meant = parseDeterministicCommand('No, I meant three thousand naira');
  assert.equal(meant.type, 'update_draft_amount');
  if (meant.type === 'update_draft_amount') {
    assert.equal(meant.amountKobo, 300_000);
  }

  const prefCmd = parseDeterministicCommand('Turn off listening sounds');
  assert.equal(prefCmd.type, 'update_preference');
  if (prefCmd.type === 'update_preference') {
    assert.equal(prefCmd.patch.listeningSoundsEnabled, false);
  }

  assert.deepEqual(parseDeterministicCommand('Read my account number'), { type: 'read_account_number' });
  const internalBank = parseDeterministicCommand('Send 5000 to FinSight 8012345678');
  assert.equal(internalBank.type, 'initiate_transfer');
  if (internalBank.type === 'initiate_transfer') {
    assert.equal(internalBank.bankCode, '999001');
    assert.equal(internalBank.accountNumber, '8012345678');
  }
});

test('supports conversational interruptions, flow control, and expanded Nigerian pronunciation rules', () => {
  const spokenBrands = formatSpeechForNigerianLocale(
    'Chinedu and Chioma sent ₦5,000 via UBA, OPay, Airtel, Glo, 9mobile, and MTN to Tunde. No wahala, money don comot.',
    'pcm-NG',
  );
  assert.ok(spokenBrands.includes('Chee-neh-doo'));
  assert.ok(spokenBrands.includes('Chee-oh-mah'));
  assert.ok(spokenBrands.includes('U B A'));
  assert.ok(spokenBrands.includes('O-Pay'));
  assert.ok(spokenBrands.includes('Air-tell'));
  assert.ok(spokenBrands.includes('Glow'));
  assert.ok(spokenBrands.includes('Nine-mobile'));
  assert.ok(spokenBrands.includes('M T N'));
  assert.ok(spokenBrands.includes('no wah-hah-lah'));
  assert.ok(spokenBrands.includes('koh-moht'));

  assert.deepEqual(parseDeterministicCommand('Wait, just tell me the last one'), {
    type: 'transaction_history',
    direction: 'all',
    limit: 1,
    timeframe: 'all',
  });
  assert.deepEqual(parseDeterministicCommand('Make we continue'), { type: 'confirm_action' });
  assert.deepEqual(parseDeterministicCommand('No be that one'), { type: 'reject_or_correct' });
  assert.deepEqual(parseDeterministicCommand('What did you say?'), { type: 'repeat_last' });
  assert.deepEqual(parseDeterministicCommand('Mute microphone'), { type: 'pause_conversation' });
  assert.deepEqual(parseDeterministicCommand('Unmute'), { type: 'resume_conversation' });
  assert.deepEqual(parseDeterministicCommand('End conversation'), { type: 'end_conversation' });
  assert.deepEqual(parseDeterministicCommand('How much go remain?'), { type: 'follow_up_remaining_balance' });
});


test('punctuated requests preserve amount and intent, rejecting ambiguous figures and account numbers', () => {
  assert.equal(parseSpokenNairaAmount('₦5,000.50.').amountKobo, 500050);
  assert.equal(parseSpokenNairaAmount('No be five thousand, na two thousand.').amountKobo, 200000);
  assert.equal(parseSpokenNairaAmount('to 012 345 6789').amountKobo, undefined);
  assert.equal(parseSpokenNairaAmount('2.555').amountKobo, undefined);
  assert.equal(parseSpokenNairaAmount('-5000').amountKobo, undefined);
  assert.equal(parseSpokenNairaAmount('100 or 200').amountKobo, undefined);
  assert.equal(parseSpokenNairaAmount('five thousand, na -200').amountKobo, undefined);
  assert.equal(parseDeterministicCommand('How much I get for my account?').type, 'check_balance');
  assert.equal(parseDeterministicCommand('Wetin I fit do here?').type, 'what_can_i_do');
  assert.equal(parseDeterministicCommand('Wetin remain for my account?').type, 'check_balance');
  const incoming = parseDeterministicCommand('Who send me money?');
  assert.ok(incoming.type === 'transaction_history' && incoming.direction === 'credit');
  assert.equal(parseDeterministicCommand('How much I don spend this week?').type, 'spending_summary');
});

test('spoken bank replies are details, not new payments', () => {
  for (const [phrase, code] of Object.entries({
    'Oh Pay please': '999992', 'O Pay': '999992', 'O P A Y': '999992',
    'G.T. Bank': '058', 'G T B': '058', 'U. B. A.': '033',
    'First Bank': '011', 'Access Bank': '044', 'Zenith': '057', 'Kuda': '50211', 'Fin Sight': '999001',
  })) {
    const intent = parseDeterministicCommand(phrase);
    assert.equal(intent.type, 'provide_account_details', phrase);
    assert.equal(intent.bankCode, code);
  }
  assert.equal(parseDeterministicCommand('Send five thousand to O Pay').type, 'initiate_transfer');
});
