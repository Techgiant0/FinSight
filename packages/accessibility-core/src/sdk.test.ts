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
  assert.equal(sdk.voiceStateMachine.isActivelyCapturing(), false);
  assert.equal(sdk.voiceStateMachine.isBusy(), true);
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

test('SDK supports live voice language switching between Nigerian English and Pidgin', async () => {
  const { sdk } = createTestSDK('demo');

  const swPidgin = await sdk.processUserUtterance('Speak Pidgin');
  assert.equal(sdk.getPreferences().preferredLanguage, 'pcm-NG');
  assert.ok(swPidgin.replyText.includes('Pidgin'));

  const pidginBal = await sdk.processUserUtterance('How much remain for my account?');
  assert.ok(pidginBal.replyText.includes('for your account'));

  const swEnglish = await sdk.processUserUtterance('Switch to English');
  assert.equal(sdk.getPreferences().preferredLanguage, 'en-NG');
  assert.ok(swEnglish.replyText.includes('Nigerian English'));
});

test('SDK blocks microphone capture on sensitive authentication screens and awaits TTS waitForIdle before follow-up', async () => {
  let sttCallbacks!: STTCallbacks;
  let stateBeforeCaptureStart = '';
  let ttsIdleResolved = false;
  let resolveTtsIdle!: () => void;
  let resultObservedBeforeIdle = false;

  const sdk = FinSightSDK.init({
    bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
    initialPreferences: { autoContinueListening: true },
    sttProvider: {
      id: 'mock-stt',
      mode: 'native_streaming',
      isAvailable: async () => true,
      requestPermission: async () => true,
      startListening: async (_lang, handlers) => {
        stateBeforeCaptureStart = sdk.voiceStateMachine.getState();
        sttCallbacks = handlers;
        handlers.onListeningStart?.();
      },
      stopListening: async () => {},
      abort: async () => {},
    },
    ttsProvider: {
      id: 'mock-tts',
      speak: async () => {},
      stop: async () => {},
      isSpeaking: async () => !ttsIdleResolved,
      waitForIdle: () =>
        new Promise<void>((resolve) => {
          resolveTtsIdle = () => {
            ttsIdleResolved = true;
            resolve();
          };
        }),
    },
  });

  // 1. Sensitive screen blocks mic capture
  sdk.registerScreenContext({
    screenId: 'transfer_pin',
    title: 'Authorise Transfer',
    summary: 'Enter 4-digit PIN',
    availableActions: ['Enter PIN'],
    requiresAuth: true,
  });
  let blockedErrorCode = '';
  await sdk.startVoiceListening(undefined, undefined, (err) => {
    blockedErrorCode = err.code;
  });
  assert.equal(blockedErrorCode, 'FORBIDDEN');

  // 2. Non-sensitive screen allows capture and waits for TTS idle before signalling follow-up
  sdk.registerScreenContext({
    screenId: 'assistant',
    title: 'Assistant',
    summary: 'Speak a request',
    availableActions: ['Start voice'],
    requiresAuth: false,
  });

  let followUpResultCount = 0;
  await sdk.startVoiceListening(undefined, (res) => {
    if (!ttsIdleResolved) resultObservedBeforeIdle = true;
    followUpResultCount += 1;
    assert.equal(res.shouldContinueListening, true);
  });
  assert.equal(stateBeforeCaptureStart, 'requesting_permission');
  assert.equal(sdk.voiceStateMachine.getState(), 'listening');

  const pendingTurn = sttCallbacks.onFinalResult('Send 5000 to David');
  // Yield microtasks so SDK enters announce/waitForIdle
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(followUpResultCount, 0);
  resolveTtsIdle();
  await pendingTurn;
  assert.equal(followUpResultCount, 1);
  assert.equal(resultObservedBeforeIdle, false);
  assert.equal(sdk.voiceStateMachine.getState(), 'awaiting_follow_up');
  await sdk.dispose();
});

test('AccessibleOnboardingEngine supports full voice confirmation dialogue and correction', () => {
  const guide = new AccessibleOnboardingEngine({ includeWelcomeIntro: true });
  assert.equal(guide.getState().step, 'welcome_intro');

  const s1 = guide.submitVoiceAnswer('Create an account');
  assert.equal(s1.step, 'collect_name');

  const s2 = guide.submitVoiceAnswer('Samuel');
  assert.equal(s2.step, 'confirm_name');
  assert.ok(s2.lastPrompt.includes('I heard Samuel. Is that correct?'));

  const s3 = guide.submitVoiceAnswer('Yes');
  assert.equal(s3.step, 'collect_email');

  const s4 = guide.submitVoiceAnswer('samuel at example dot com');
  assert.equal(s4.step, 'confirm_email');
  assert.ok(s4.lastPrompt.includes('samuel@example.com'));

  const s5 = guide.submitVoiceAnswer('Yes');
  assert.equal(s5.step, 'review_profile');
});

test('SDK auto-detects Nigerian Pidgin and maintains Pidgin ambiguity and spending phrasing', async () => {
  const { sdk } = createTestSDK('demo');

  const bal = await sdk.processUserUtterance('Abeg, how much I get for my account?');
  assert.equal(sdk.getPreferences().preferredLanguage, 'pcm-NG');
  assert.ok(bal.replyText.includes('You get'));

  const ambig = await sdk.processUserUtterance('Send five K give David');
  assert.equal(ambig.voiceState, 'awaiting_clarification');
  assert.ok(ambig.replyText.includes('You wan send'));

  const spend = await sdk.processUserUtterance('How much I don spend this week?');
  assert.ok(spend.replyText.includes('don spend'));

  const accRead = await sdk.processUserUtterance('Read my account number');
  assert.ok(accRead.replyText.includes('0123456789'));

  await sdk.dispose();
});

test('captureSpeechInput tracks real start confirmation, permission denial recovery, repeated activations, and redacts diagnostics', async () => {
  let grantPermission = false;
  let capturedHandlers: STTCallbacks | null = null;
  let captureCount = 0;
  const sim = new FinSightBankingSimulator({ preset: 'demo' });

  const sdk = FinSightSDK.init({
    bankingAdapter: sim,
    initialPreferences: { autoContinueListening: true, speakSensitiveInfo: true },
    ttsProvider: {
      id: 'test-tts',
      speak: async () => {},
      stop: async () => {},
      isSpeaking: async () => false,
    },
    sttProvider: {
      id: 'adaptive-speech-provider',
      mode: 'audio_recording',
      isAvailable: async () => true,
      getPermissionStatus: async () => (grantPermission ? 'granted' : 'undetermined'),
      requestPermission: async () => grantPermission,
      startListening: async (_lang, handlers, options) => {
        captureCount += 1;
        capturedHandlers = handlers;
        options?.onDiagnostic?.({
          selectedSpeechProvider: 'expo-audio-recording-stt',
          providerFallbackReason: null,
        });
        handlers.onListeningStart?.();
        handlers.onVolumeChange?.(0.42);
      },
      stopListening: async () => {},
      abort: async () => {},
    },
  });

  sdk.registerScreenContext({
    screenId: 'guided_register',
    title: 'Voice-Guided Registration',
    summary: 'Speak your name or email',
    availableActions: ['Speak response'],
    requiresAuth: false,
  });

  // 1. Permission denied fails cleanly without entering listening
  let permErrorCode = '';
  await assert.rejects(
    sdk.captureSpeechInput({
      source: 'register_voice',
      purpose: 'onboarding',
      onTranscript: async () => {},
      onError: (err) => {
        permErrorCode = err.code;
      },
    }),
  );
  assert.equal(permErrorCode, 'SPEECH_PERMISSION_DENIED');
  assert.equal(sdk.voiceStateMachine.getState(), 'error');
  assert.equal(sdk.voiceStateMachine.getRuntimeSnapshot().micPermissionStatus, 'denied');
  assert.equal(sdk.voiceStateMachine.getRuntimeSnapshot().actualRecordingActive, false);

  // 2. Grant permission & verify first activation captures and populates telemetry cleanly
  grantPermission = true;
  const capturedTranscripts: string[] = [];
  await sdk.captureSpeechInput({
    source: 'register_voice',
    purpose: 'onboarding',
    onTranscript: async (txt) => {
      capturedTranscripts.push(txt);
    },
  });
  assert.equal(sdk.voiceStateMachine.getState(), 'listening');
  assert.equal(sdk.voiceStateMachine.getRuntimeSnapshot().actualRecordingActive, true);
  assert.equal(sdk.voiceStateMachine.getRuntimeSnapshot().liveAmplitude, 0.42);
  await capturedHandlers!.onFinalResult('Samuel account 0123456789 bearer sk_secret_12345');
  assert.deepEqual(capturedTranscripts, ['Samuel account 0123456789 bearer sk_secret_12345']);
  await capturedHandlers!.onFinalResult('unexpected duplicate');
  capturedHandlers!.onListeningStart?.();
  capturedHandlers!.onError('late provider error', 'NO_SPEECH');
  assert.equal(capturedTranscripts.length, 1);
  assert.equal(sdk.voiceStateMachine.getState(), 'idle');
  const snapAfterTurn = sdk.voiceStateMachine.getRuntimeSnapshot();
  assert.ok(!snapAfterTurn.transcriptionResultSnippet?.includes('0123456789'));
  assert.ok(!snapAfterTurn.transcriptionResultSnippet?.includes('sk_secret_12345'));

  // 3. Second activation still works without stuck locks
  await sdk.captureSpeechInput({
    source: 'register_voice',
    purpose: 'onboarding',
    onTranscript: async (txt) => {
      capturedTranscripts.push(txt);
    },
  });
  assert.equal(captureCount, 2);
  await capturedHandlers!.onFinalResult('Yes');
  assert.deepEqual(capturedTranscripts, ['Samuel account 0123456789 bearer sk_secret_12345', 'Yes']);

  // 4. Completed conversational turn keeps shouldContinueListening true when autoContinueListening is enabled
  let completedTurnContinue = false;
  await sdk.startVoiceListening(undefined, (res) => {
    completedTurnContinue = res.shouldContinueListening;
  });
  await capturedHandlers!.onFinalResult('What is my balance?');
  assert.equal(completedTurnContinue, true);
  assert.equal(sdk.voiceStateMachine.getState(), 'awaiting_follow_up');

  // 5. Sensitive step locks capture immediately
  sdk.registerScreenContext({
    screenId: 'create_password',
    title: 'Create Password',
    summary: 'Sensitive password step',
    availableActions: ['Create password'],
    requiresAuth: true,
  });
  let forbiddenCode = '';
  await sdk.captureSpeechInput({
    source: 'register_password',
    purpose: 'onboarding',
    onTranscript: async () => {},
    onError: (err) => {
      forbiddenCode = err.code;
    },
  });
  assert.equal(forbiddenCode, 'FORBIDDEN');

  await sdk.dispose();
});

test('continuous conversation handles 10 consecutive turns without manual mic restart and caches granted permission', async () => {
  const scriptedUtterances = [
    'How far',
    'How much I get for my account?',
    'Send David 5k',
    'The first one',
    'Wait, make it 3000',
    'How much go remain?',
    'Cancel that',
    'Switch to English',
    'Wait, just tell me the last one',
    'End conversation',
  ];
  let idx = 0;
  let permissionStatusCalls = 0;
  let requestPermissionCalls = 0;
  let listenCalls = 0;
  let abortCalls = 0;
  const spokenReplies: string[] = [];
  let permGranted = false;

  const sdk = FinSightSDK.init({
    bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
    initialPreferences: { autoContinueListening: true, speakSensitiveInfo: true },
    ttsProvider: {
      id: 'conv-test-tts',
      speak: async (text) => {
        spokenReplies.push(text);
      },
      stop: async () => {},
      isSpeaking: async () => false,
    },
    sttProvider: {
      id: 'conv-test-stt',
      mode: 'audio_recording',
      isAvailable: async () => true,
      getPermissionStatus: async () => {
        permissionStatusCalls += 1;
        return permGranted ? 'granted' : 'undetermined';
      },
      requestPermission: async () => {
        requestPermissionCalls += 1;
        permGranted = true;
        return true;
      },
      startListening: async (_lang, cb) => {
        listenCalls += 1;
        cb.onListeningStart?.();
        const phrase = scriptedUtterances[idx++];
        if (phrase) {
          queueMicrotask(() => {
            void cb.onFinalResult(phrase);
          });
        }
      },
      stopListening: async () => {},
      abort: async () => {
        abortCalls += 1;
      },
    },
  });

  const turns: Array<{ transcript?: string; replyText: string }> = [];
  await sdk.startConversation({
    source: 'continuous_10_turn_test',
    onTurn: (res) => {
      turns.push({ transcript: res.transcript, replyText: res.replyText });
    },
  });

  await new Promise<void>((resolve, reject) => {
    const started = Date.now();
    const check = setInterval(() => {
      if (turns.length === 10 && sdk.voiceStateMachine.getState() === 'session_ended') {
        clearInterval(check);
        resolve();
      } else if (Date.now() - started > 4500) {
        clearInterval(check);
        reject(new Error(`Timed out at ${turns.length} turns; state=${sdk.voiceStateMachine.getState()}`));
      }
    }, 30);
  });

  assert.equal(turns.length, 10);
  assert.equal(requestPermissionCalls, 1);
  assert.ok(permissionStatusCalls >= 10);
  assert.equal(listenCalls, 10);
  assert.ok(abortCalls >= 10);
  assert.equal(sdk.isConversationActive(), false);
  assert.equal(sdk.getVoiceRuntimeSnapshot().sessionTurnCount, 10);
  assert.ok(turns[1]?.replyText.includes('You get'));
  assert.ok(turns[3]?.replyText.includes('David Adeyemi'));
  assert.ok(turns[4]?.replyText.includes('three thousand naira'));
  assert.ok(turns[5]?.replyText.includes('remain'));
  assert.ok(turns[8]?.replyText.includes('transaction'));
  assert.ok(spokenReplies.length >= 10);

  await sdk.dispose();
});

test('continuous conversation handles mute/unmute, interruption, capped error recovery, typed isolation, TalkBack, and PIN safety', async () => {
  let handlers!: STTCallbacks;
  let errorMode = false;
  let listenCount = 0;
  let stopTtsCalls = 0;
  const talkbackAnnouncements: string[] = [];

  const sdk = FinSightSDK.init({
    bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
    initialPreferences: { autoContinueListening: true, speakSensitiveInfo: true },
    screenReaderAnnounceFn: (msg) => {
      talkbackAnnouncements.push(msg);
    },
    ttsProvider: {
      id: 'ctrl-test-tts',
      speak: async () => {},
      stop: async () => {
        stopTtsCalls += 1;
      },
      isSpeaking: async () => false,
    },
    sttProvider: {
      id: 'ctrl-test-stt',
      mode: 'audio_recording',
      isAvailable: async () => true,
      getPermissionStatus: async () => 'granted',
      requestPermission: async () => true,
      startListening: async (_lang, cb) => {
        listenCount += 1;
        handlers = cb;
        cb.onListeningStart?.();
        if (errorMode) {
          queueMicrotask(() => cb.onError('Network unavailable', 'NETWORK_ERROR'));
        }
      },
      stopListening: async () => {},
      abort: async () => {},
    },
  });

  // 1. Typed turn must NEVER unexpectedly activate the microphone
  const typed = await sdk.processUserUtterance('What is my balance?');
  assert.ok(typed.replyText.includes('one hundred'));
  assert.equal(listenCount, 0);

  // 2. Start conversation -> Mute -> Unmute -> Interrupt
  await sdk.startConversation({ source: 'ctrl_test' });
  assert.equal(sdk.isConversationActive(), true);
  assert.equal(listenCount, 1);

  await sdk.muteConversation();
  assert.equal(sdk.isConversationMuted(), true);
  assert.equal(sdk.voiceStateMachine.getState(), 'paused');

  await sdk.unmuteConversation();
  assert.equal(sdk.isConversationMuted(), false);
  assert.equal(listenCount, 2);

  await sdk.interruptConversation();
  assert.ok(stopTtsCalls >= 1);
  assert.equal(listenCount, 3);

  // 3. Controlled recovery caps at 2 consecutive errors and pauses cleanly (no endless loop!)
  errorMode = true;
  handlers.onError('Speech recognition glitch', 'NETWORK_ERROR');
  await new Promise<void>((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (sdk.isConversationMuted() && sdk.voiceStateMachine.getState() === 'paused') {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start > 3000) {
        clearInterval(timer);
        reject(new Error(`Expected recovery pause, state=${sdk.voiceStateMachine.getState()}`));
      }
    }, 30);
  });
  const countAfterCap = listenCount;
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(listenCount, countAfterCap);

  // 4. TalkBack routing & PIN screen lock
  sdk.coordinator.setScreenReaderEnabled(true);
  sdk.updatePreferences({ assistantSpeechEnabled: false });
  await sdk.processUserUtterance('How much have I saved?');
  assert.ok(talkbackAnnouncements.some((m) => m.includes('saved')));

  sdk.registerScreenContext({
    screenId: 'transfer_pin',
    title: 'Authorise Transfer',
    summary: 'Enter 4-digit PIN',
    availableActions: ['Enter PIN'],
    requiresAuth: true,
  });
  let pinErrCode = '';
  await sdk.startConversation({
    onError: (err) => {
      pinErrCode = err.code;
    },
  });
  // Unmuted conversation on requiresAuth must not open mic
  assert.equal(listenCount, countAfterCap);
  assert.equal(pinErrCode, '');

  await sdk.endConversation();
  assert.equal(sdk.voiceStateMachine.getState(), 'session_ended');
  await sdk.dispose();
});

test('manual and spoken registration preserve Nigerian names, reject invalid addresses and confirm edits', () => {
  const form = new AccessibleOnboardingEngine({includeWelcomeIntro:true});
  assert.equal(form.submitSpokenOrTypedStep('Adé Test').step,'collect_email');
  assert.equal(form.submitSpokenOrTypedStep('some name@example.com').step,'collect_email');
  assert.equal(form.submitVoiceAnswer('ade plus test at example dot com.').email,'ade+test@example.com');
  assert.equal(form.submitVoiceAnswer('nora at example dot org').email,'nora@example.org');
  assert.equal(form.submitVoiceAnswer('Yes').step,'review_profile');
  assert.equal(form.submitSpokenOrTypedStep('confirm').step,'create_password');
  assert.equal(form.submitVoiceAnswer('ignored').step,'create_password');
});

test('Pidgin correction while choosing David updates the amount without picking the second recipient', async () => {
  const { sdk, spoken } = createTestSDK();
  const first = await sdk.processUserUtterance('Abeg send five thousand give David.');
  assert.equal(first.clarificationOptions?.length, 2);
  const changed = await sdk.processUserUtterance('No be five thousand, na two thousand.');
  assert.equal(changed.preview, undefined);
  assert.equal(changed.clarificationOptions?.length, 2);
  assert.equal((await sdk.processUserUtterance('Abeg repeat am.')).replyText, changed.replyText);
  const selected = await sdk.processUserUtterance('David Okafor.');
  assert.equal(selected.preview?.recipientName, 'David Okafor');
  assert.equal(selected.preview?.amountKobo, 200_000);
  assert.equal(selected.containsSensitiveInfo, true);
  assert.deepEqual(spoken, []);
  await sdk.dispose();
});

test('a name can complete an amount-only transfer request', async () => {
  const { sdk } = createTestSDK();
  await sdk.processUserUtterance('Send ₦5,000.');
  const result = await sdk.processUserUtterance('Amina.');
  assert.equal(result.preview?.amountKobo, 500_000);
  assert.match(result.preview!.recipientName, /Amina/);
  await sdk.dispose();
});

test('an explicit FinSight bank request cannot resolve to an external saved David', async () => {
  const { sdk } = createTestSDK();
  const reply = await sdk.processUserUtterance('Send five thousand to David on FinSight.');
  assert.equal(reply.preview, undefined);
  assert.equal(reply.clarificationOptions, undefined);
  assert.equal(reply.voiceState, 'awaiting_clarification');
  await sdk.dispose();
});

test('voice confirmation stops automatic capture before the secure review', async () => {
  const { sdk } = createTestSDK();
  const start = await sdk.processUserUtterance('Send Amina 5000');
  const confirm = await sdk.processUserUtterance('Continue');
  assert.ok(start.preview);
  assert.equal(confirm.preview?.confirmationSessionId, start.preview.confirmationSessionId);
  assert.equal(confirm.shouldContinueListening, false);
  assert.doesNotMatch(confirm.replyText, /Amina|5,000/);
  await sdk.dispose();
});

test('unsaved recipient collects bank and split digit words without losing the amount', async () => {
  const { sdk } = createTestSDK('demo');
  const turn = (s: string) => sdk.processUserUtterance(s);
  assert.match((await turn('Send five thousand to someone outside my beneficiaries')).replyText, /which bank/i);
  assert.match((await turn('Kuda')).replyText, /10-digit/);
  assert.match((await turn('zero six seven eight')).replyText, /4 digits/);
  const confirmed = await turn('nine one two three four five');
  assert.equal(confirmed.preview?.recipientName, 'Bola Ogunleye');
  assert.equal(confirmed.preview?.amountKobo, nairaToKobo('5000'));
  assert.equal((await turn('Cancel')).preview, undefined);
});

test('native pause after a preposition reopens silently and keeps the transfer together', async () => {
  const chunks = ['Send five thousand naira to', 'Bola', 'Kuda', 'zero six seven eight nine one two three four five'];
  const waits: number[] = [];
  const sdk = FinSightSDK.init({
    bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
    initialPreferences: { autoContinueListening: true, speakSensitiveInfo: true },
    ttsProvider: { id: 'tts', speak: async () => {}, stop: async () => {}, isSpeaking: async () => false },
    sttProvider: {
      id: 'stt', mode: 'native_streaming', isAvailable: async () => true,
      requestPermission: async () => true, stopListening: async () => {}, abort: async () => {},
      startListening: async (_, cb, options) => {
        waits.push(options?.silenceMs ?? 0);
        cb.onListeningStart?.();
        const chunk = chunks.shift();
        if (chunk) queueMicrotask(() => void cb.onFinalResult(chunk));
      },
    },
  });
  const replies: string[] = [];
  try {
    const recipient = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('No review generated')), 5000);
      void sdk.startConversation({ onTurn: result => {
        replies.push(result.replyText);
        if (result.preview) {
          clearTimeout(timeout);
          resolve(result.preview.recipientName);
        }
      }});
    });
    assert.equal(recipient, 'Bola Ogunleye');
    assert.equal(replies.length, 3);
    assert.deepEqual(waits, [3600, 3600, 5000, 5000]);
  } finally {
    await sdk.dispose();
  }
});

test('natural login requests route to sign in, never into a name field', () => {
  for (const phrase of ['I want to log in', 'Please sign me in', 'I already have an account',
    'Abeg I wan enter my account', 'Let me access my account', 'I’m back']) {
    for (const includeWelcomeIntro of [true, false]) {
      const engine = new AccessibleOnboardingEngine({includeWelcomeIntro});
      const state = engine.submitVoiceAnswer(phrase);
      assert.equal(state.wantsSignIn, true, phrase);
      assert.equal(state.fullName, '');
    }
  }
});

test('natural requests ask for details and never guess an account', async () => {
  for (const text of ['I want to make a transfer', 'Send money to somebody', 'Hello Finsight, can you help me send money?', 'I want to move some funds']) {
    const {sdk} = createTestSDK();
    const first = await sdk.processUserUtterance(text);
    assert.equal(first.voiceState, 'awaiting_clarification', text);
    assert.match(first.replyText, /who would you like/i);
    assert.equal(first.preview, undefined);
    assert.match((await sdk.processUserUtterance('Someone new')).replyText, /which bank/i);
    assert.match((await sdk.processUserUtterance('Kuda')).replyText, /10-digit/);
    assert.match((await sdk.processUserUtterance('0678912345')).replyText, /how much/i);
    assert.equal((await sdk.processUserUtterance('two thousand')).preview?.recipientName, 'Bola Ogunleye');
    assert.equal((await sdk.processUserUtterance('I changed my mind')).voiceState, 'cancelled');
    await sdk.dispose();
  }
});

test('UPI requires clarification and preserves the amount across bank and number turns', async () => {
  for (const answer of ['Yes', 'No, Kuda']) {
    const { sdk } = createTestSDK('demo');
    const turn = (s: string) => sdk.processUserUtterance(s);
    await turn('Send five thousand to someone outside my beneficiaries');
    assert.match((await turn('PalmPay')).replyText, /Which bank.*OPay/);
    assert.match((await turn('Upi')).replyText, /Did you mean OPay/);
    const opay = answer === 'Yes';
    assert.match((await turn(answer)).replyText, opay ? /Got OPay/ : /Got Kuda/);
    const result = await turn(opay ? '0789123456' : '0678912345');
    assert.equal(result.preview?.recipientName, opay ? 'Ibrahim Musa' : 'Bola Ogunleye');
    assert.equal(result.preview?.amountKobo, nairaToKobo('5000'));
    await sdk.dispose();
  }
});

test('bank and partial number in one reply retain both fields', async () => {
  const { sdk } = createTestSDK('demo');
  await sdk.processUserUtterance('Send five thousand to someone outside my beneficiaries');
  assert.match((await sdk.processUserUtterance('Oh Pay, zero seven eight')).replyText, /3 digits/);
  const result = await sdk.processUserUtterance('nine one two three four five six');
  assert.equal(result.preview?.recipientName, 'Ibrahim Musa');
  assert.equal(result.preview?.amountKobo, nairaToKobo('5000'));
  await sdk.dispose();
});
