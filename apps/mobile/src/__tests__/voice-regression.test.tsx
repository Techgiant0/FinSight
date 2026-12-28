import React from 'react';
import { AppState, Keyboard, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  AdaptiveSpeechRecognitionProvider,
  ExpoAudioRecordingSTTProvider,
  ExpoTTSProvider,
  FinSightProvider,
  NativeSpeechRecognitionProvider,
  PersistentAssistantBar,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { FinSightBankingSimulator } from '@finsight/banking-simulator';
import type { STTCallbacks } from '@finsight/voice-engine';

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => false,
};

let mockSearchParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockSearchParams,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const ReactModule = require('react');
    ReactModule.useEffect(() => cb(), [cb]);
  },
}));

const mockSetAudioModeAsync = jest.fn(async () => {});
jest.mock('expo-audio', () => ({
  AudioModule: {
    AudioRecorder: jest.fn(() => ({
      prepareToRecordAsync: jest.fn(async () => {}),
      record: jest.fn(),
      stop: jest.fn(async () => {}),
      getStatus: jest.fn(() => ({ isRecording: true, canRecord: true, metering: -20 })),
      uri: 'file:///mock-capture.m4a',
    })),
  },
  RecordingPresets: { HIGH_QUALITY: {} },
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  getRecordingPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  setAudioModeAsync: (...args: unknown[]) => mockSetAudioModeAsync(...(args as [])),
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn(() => ({
    arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
  })),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
}));

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(async () => false),
  isEnrolledAsync: jest.fn(async () => false),
  authenticateAsync: jest.fn(async () => ({ success: false })),
}));

jest.mock('phosphor-react-native', () => {
  const ReactModule = require('react');
  const { Text: RNText } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') return true;
        return () => ReactModule.createElement(RNText, null, String(prop));
      },
    },
  );
});

const mockProbeTokenFn = jest.fn(async () => ({
  ok: true,
  statusText: 'token_ready (pre_auth)',
}));

const mockSttSetForcedModeFn = jest.fn();

jest.mock('../lib/bankingClient.ts', () => {
  const { FinSightBankingSimulator: Sim } = require('@finsight/banking-simulator');
  return {
    bankingSimulator: new Sim({ preset: 'demo' }),
    isCloudBackendActive: () => false,
    sttProvider: {
      id: 'mock-adaptive',
      mode: 'audio_recording',
      isAvailable: async () => true,
      getPermissionStatus: async () => 'granted',
      requestPermission: async () => true,
      getDiagnosticInfo: async () => ({
        nativeAvailable: false,
        defaultService: 'com.google.android.googlequicksearchbox',
        services: ['com.google.android.googlequicksearchbox'],
        selectedProviderId: 'expo-audio-recording-stt',
        mode: 'audio_recording',
      }),
      setForcedMode: (...args: unknown[]) => mockSttSetForcedModeFn(...args),
      startListening: async () => {},
      stopListening: async () => {},
      abort: async () => {},
    },
    ttsProvider: {
      id: 'mock-tts',
      speak: jest.fn(async () => {}),
      stop: jest.fn(async () => {}),
      isSpeaking: jest.fn(async () => false),
    },
    probeOnboardingTokenHealth: () => mockProbeTokenFn(),
  };
});

jest.mock('../lib/supabase.ts', () => ({
  isSupabaseConfigured: () => true,
  supabase: null,
}));

jest.mock('../components/ScreenShell.tsx', () => {
  const ReactModule = require('react');
  const { View, Text: RNText } = require('react-native');
  return {
    ScreenShell: ({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) =>
      ReactModule.createElement(
        View,
        null,
        ReactModule.createElement(RNText, null, title),
        subtitle ? ReactModule.createElement(RNText, null, subtitle) : null,
        children,
      ),
  };
});

import GuidedRegisterScreen from '../../app/auth/register.tsx';
import LoginScreen from '../../app/auth/login.tsx';
import AssistantScreen from '../../app/assistant.tsx';
import VoiceDiagnosticsScreen from '../../app/voice-diagnostics.tsx';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SecuritySettingsScreen from '../../app/settings/security.tsx';
import NotificationsScreen from '../../app/notifications.tsx';
import { useAppStore } from '../store/useAppStore.ts';
import { badgeForeground } from '../components/BankBadge.tsx';
import WelcomeScreen from '../../app/welcome.tsx';

function makeSilentTts() {
  return {
    id: 'test-tts',
    speak: jest.fn(async () => {}),
    stop: jest.fn(async () => {}),
    isSpeaking: jest.fn(async () => false),
  };
}

describe('FinSight Android Voice Blocker Regression Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams = {};
  });

  it('enables volumeChangeEventOptions on NativeSpeechRecognitionProvider and streams real RMS values', async () => {
    let capturedStartOpts: Record<string, unknown> | null = null;
    const listeners: Record<string, Array<(payload: unknown) => void>> = {};
    const mockNative = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      getPermissionsAsync: async () => ({ granted: true, status: 'granted' }),
      start: (opts: Record<string, unknown>) => {
        capturedStartOpts = opts;
        listeners.audiostart?.forEach((cb) => cb({}));
        listeners.volumechange?.forEach((cb) => cb({ value: 5 }));
      },
      stop: () => listeners.end?.forEach((cb) => cb({})),
      abort: () => {},
      addListener: (event: string, cb: (payload: unknown) => void) => {
        listeners[event] = [...(listeners[event] ?? []), cb];
        return { remove: () => {} };
      },
    };

    const provider = new NativeSpeechRecognitionProvider(() => mockNative);
    let started = false;
    let observedVolume = -1;
    await provider.startListening('en-NG', {
      onListeningStart: () => {
        started = true;
      },
      onVolumeChange: (lvl) => {
        observedVolume = lvl;
      },
      onFinalResult: () => {},
      onError: () => {},
    });

    expect(started).toBe(true);
    expect(capturedStartOpts).toMatchObject({
      lang: 'en-NG',
      interimResults: true,
      volumeChangeEventOptions: { enabled: true, intervalMillis: 120 },
    });
    expect(observedVolume).toBeGreaterThan(0);
  });

  it('fails over dynamically from broken native STT to audio fallback within the same turn', async () => {
    const listeners: Record<string, Array<(payload: unknown) => void>> = {};
    const brokenNative = new NativeSpeechRecognitionProvider(() => ({
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      start: () => {
        listeners.error?.forEach((cb) => cb({ error: 'service-not-allowed', message: 'Speech service unavailable' }));
      },
      stop: () => {},
      abort: () => {},
      addListener: (event: string, cb: (payload: unknown) => void) => {
        listeners[event] = [...(listeners[event] ?? []), cb];
        return { remove: () => {} };
      },
    }));

    let fallbackStarted = false;
    const mockFallback = {
      id: 'expo-audio-recording-stt',
      mode: 'audio_recording' as const,
      isAvailable: async () => true,
      getPermissionStatus: async () => 'granted' as const,
      requestPermission: async () => true,
      startListening: async (_lang: 'en-NG' | 'pcm-NG', cb: STTCallbacks) => {
        fallbackStarted = true;
        cb.onListeningStart?.();
        await cb.onFinalResult('How much remain for my account?');
      },
      stopListening: async () => {},
      abort: async () => {},
    };

    const adaptive = new AdaptiveSpeechRecognitionProvider({
      nativeProvider: brokenNative,
      audioFallbackProvider: mockFallback as never,
      startupTimeoutMs: 50,
    });

    const diagUpdates: Array<Record<string, unknown>> = [];
    let finalTranscript = '';
    await adaptive.startListening(
      'en-NG',
      {
        onFinalResult: (txt) => {
          finalTranscript = txt;
        },
        onError: () => {},
      },
      {
        onDiagnostic: (patch) => diagUpdates.push(patch as Record<string, unknown>),
      },
    );

    expect(fallbackStarted).toBe(true);
    expect(finalTranscript).toBe('How much remain for my account?');
    expect(adaptive.mode).toBe('audio_recording');
    expect(diagUpdates.some((d) => d.selectedSpeechProvider === 'expo-audio-recording-stt')).toBe(true);
  });

  it('keeps Stop on the actual fallback recorder through capability refreshes', async () => {
    const native = new NativeSpeechRecognitionProvider(() => ({
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      start: () => { throw new Error('unavailable'); },
      stop: jest.fn(), abort: jest.fn(),
      addListener: () => ({ remove: jest.fn() }),
    }));
    const fallback = new ExpoAudioRecordingSTTProvider({
      transcribeEndpointUrl: 'https://example.invalid/stt', getAccessToken: async () => null,
    });
    const stop = jest.spyOn(fallback, 'stopListening').mockResolvedValue();
    jest.spyOn(fallback, 'startListening').mockResolvedValue();
    const adaptive = new AdaptiveSpeechRecognitionProvider({ nativeProvider: native, audioFallbackProvider: fallback });
    await adaptive.startListening('en-NG', { onFinalResult: jest.fn(), onError: jest.fn() });
    expect(await adaptive.isAvailable()).toBe(true);
    expect((await adaptive.getDiagnosticInfo()).mode).toBe('audio_recording');
    await adaptive.stopListening();
    expect(stop).toHaveBeenCalledTimes(1);
    await adaptive.abort();
  });

  it('never announces readiness when a recorder can record but has not started', async () => {
    const ctor = require('expo-audio').AudioModule.AudioRecorder as jest.Mock;
    const previous = ctor.getMockImplementation();
    const onListeningStart = jest.fn(), onError = jest.fn(), release = jest.fn();
    ctor.mockImplementation(() => ({
      prepareToRecordAsync: async () => {}, stop: async () => {}, record: jest.fn(), release,
      getStatus: () => ({ canRecord: true, isRecording: false }),
    }));
    const fallback = new ExpoAudioRecordingSTTProvider({
      transcribeEndpointUrl: 'https://example.invalid/stt', getAccessToken: async () => null,
    });
    try {
      await fallback.startListening('en-NG', { onFinalResult: jest.fn(), onListeningStart, onError });
      expect(onListeningStart).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(release).toHaveBeenCalledTimes(2);
    } finally {
      if (previous) ctor.mockImplementation(previous);
      await fallback.abort();
    }
  });

  it('keeps capture alive when AppState becomes inactive for the Android mic permission dialog and dismisses keyboard', async () => {
    let appStateHandler: ((nextState: string) => void) | undefined;
    const addListenerSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      appStateHandler = handler as (nextState: string) => void;
      return { remove: jest.fn() };
    });
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});

    let resolvePerm!: (granted: boolean) => void;
    let captureStarted = false;
    const stt = {
      id: 'perm-test-stt',
      mode: 'audio_recording' as const,
      isAvailable: async () => true,
      getPermissionStatus: async () => 'undetermined' as const,
      requestPermission: () =>
        new Promise<boolean>((resolve) => {
          resolvePerm = resolve;
        }),
      startListening: async (_lang: 'en-NG' | 'pcm-NG', cb: STTCallbacks) => {
        captureStarted = true;
        cb.onListeningStart?.();
      },
      stopListening: async () => {},
      abort: async () => {},
    };

    function NonSensitiveHome() {
      useScreenContext({
        screenId: 'home',
        title: 'Home',
        summary: 'Ready',
        availableActions: ['Check balance'],
        requiresAuth: false,
      });
      return <PersistentAssistantBar />;
    }

    const { getByLabelText } = await render(
      <FinSightProvider
        config={{
          bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
          ttsProvider: makeSilentTts(),
          sttProvider: stt,
        }}
      >
        <NonSensitiveHome />
      </FinSightProvider>,
    );

    fireEvent.press(getByLabelText('Speak to assistant'));
    expect(dismissSpy).toHaveBeenCalled();

    // Android permission dialog opens -> AppState transitions to 'inactive', must NOT abort pending request!
    act(() => {
      appStateHandler?.('inactive');
      appStateHandler?.('active');
    });

    await waitFor(() => expect(typeof resolvePerm).toBe('function'));
    await act(async () => {
      resolvePerm(true);
    });

    await waitFor(() => expect(captureStarted).toBe(true));
    expect(getByLabelText('Stop listening and send speech')).toBeTruthy();

    addListenerSpy.mockRestore();
    dismissSpy.mockRestore();
  });

  it('can register manually without voice and catches a mismatched password before signup', async () => {
    mockSearchParams = {};
    const { getByLabelText, getByText } = await render(
      <FinSightProvider config={{ bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }), ttsProvider: makeSilentTts() }}>
        <GuidedRegisterScreen />
      </FinSightProvider>,
    );
    expect(getByText(/Offline preview/)).toBeTruthy();
    await fireEvent.press(getByLabelText('Continue manually'));
    await fireEvent.changeText(getByLabelText('Full name input'), 'Ada Okoro');
    await fireEvent.press(getByLabelText('Continue'));
    await fireEvent.changeText(getByLabelText('Email address input'), 'ada@example.invalid');
    await fireEvent.press(getByLabelText('Continue'));
    expect(getByLabelText('Step 3 of 4: Review profile')).toBeTruthy();
    expect(getByText('Check your name and email before you continue.')).toBeTruthy();
    await fireEvent.press(getByLabelText('Confirm & set password'));
    await fireEvent.changeText(getByLabelText('Create password, minimum 8 characters'), 'ExampleOnly1');
    await fireEvent.changeText(getByLabelText('Confirm password'), 'ExampleOnly2');
    await fireEvent.press(getByLabelText('Create account'));
    expect(getByText(/Passwords do not match/)).toBeTruthy();
  });

  it.each(['login', 'transfer'])('recovers Android interim speech through the %s screen', async route => {
    const handlers = new Map<string, (event: unknown) => void>();
    let starts = 0;
    const native = new NativeSpeechRecognitionProvider(() => ({
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      start() { starts++; handlers.get('start')?.({}); },
      stop() {}, abort() {},
      addListener(event, callback) {
        handlers.set(event, callback);
        return { remove: () => { handlers.delete(event); } };
      },
    }));
    mockSearchParams = route === 'login' ? {voice: '1'} : {};
    const view = await render(
      <FinSightProvider config={{
        bankingAdapter: new FinSightBankingSimulator({preset:'demo'}),
        ttsProvider: makeSilentTts(),
        sttProvider: new AdaptiveSpeechRecognitionProvider({nativeProvider: native}),
      }}>
        {route === 'login' ? <GuidedRegisterScreen /> : <AssistantScreen />}
      </FinSightProvider>,
    );
    if (route === 'transfer') {
      await waitFor(() => expect(view.getByText('Start voice conversation')).toBeTruthy());
      await fireEvent.press(view.getByText('Start voice conversation'));
    }
    await waitFor(() => expect(starts).toBe(1));
    const transcript = route === 'login' ? 'I want to log in' : 'I want to make a transfer';
    await act(async () => {
      handlers.get('result')!({isFinal: false, results: [{ transcript }]});
    });
    await act(async () => {
      if (route === 'login') handlers.get('error')!({error:'no-speech'});
      else handlers.get('end')!({});
    });
    if (route === 'login') {
      await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/auth/login?voice=1'));
    } else {
      await waitFor(() => expect(view.getByText(/Who would you like to send money to/)).toBeTruthy());
      await waitFor(() => expect(starts).toBe(2));
      expect(view.queryByText('Retry microphone')).toBeNull();
      expect(view.queryByText('Start voice conversation')).toBeNull();
      expect(view.queryByText('Hearing you')).toBeNull();
    }
    await view.unmount();
  });

  it('auto-triggers unified voice onboarding on ?voice=1, supports multi-turn conversation, and locks password step', async () => {
    mockSearchParams = { voice: '1' };
    let capturedHandlers: STTCallbacks | null = null;
    let listenCalls = 0;

    const stt = {
      id: 'reg-test-stt',
      mode: 'audio_recording' as const,
      isAvailable: async () => true,
      getPermissionStatus: async () => 'granted' as const,
      requestPermission: async () => true,
      startListening: async (_lang: 'en-NG' | 'pcm-NG', cb: STTCallbacks) => {
        listenCalls += 1;
        capturedHandlers = cb;
        cb.onListeningStart?.();
      },
      stopListening: async () => {},
      abort: async () => {},
    };

    const { getByText, getByLabelText, queryByLabelText } = await render(
      <FinSightProvider
        config={{
          bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
          ttsProvider: makeSilentTts(),
          sttProvider: stt,
        }}
      >
        <GuidedRegisterScreen />
      </FinSightProvider>,
    );

    await waitFor(() => expect(listenCalls).toBeGreaterThanOrEqual(1));

    // Each reply must come from a newly opened microphone, never a stale callback.
    const answers = ['Create an account', 'Chinedu Okafor', 'Yes', 'chinedu at example dot com', 'Yes'];
    for (const [index, answer] of answers.entries()) {
      await waitFor(() => expect(listenCalls).toBe(index + 1));
      await act(async () => { await capturedHandlers!.onFinalResult(answer); });
    }

    // Advance manually to password creation step where voice MUST shut down completely
    await fireEvent.press(getByLabelText('Confirm & set password'));
    await waitFor(() => expect(getByText(/Microphone is off on this step/i)).toBeTruthy());
    expect(queryByLabelText('Pause voice guidance')).toBeNull();
    expect(queryByLabelText('Talk to FinSight')).toBeNull();
  });

  it('allows voice email assistance on LoginScreen while locking voice during password entry', async () => {
    let captureStarted = false;
    let capturedHandlers: STTCallbacks | null = null;
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});

    const stt = {
      id: 'login-test-stt',
      mode: 'audio_recording' as const,
      isAvailable: async () => true,
      getPermissionStatus: async () => 'granted' as const,
      requestPermission: async () => true,
      startListening: async (_lang: 'en-NG' | 'pcm-NG', cb: STTCallbacks) => {
        captureStarted = true;
        capturedHandlers = cb;
        cb.onListeningStart?.();
      },
      stopListening: async () => {},
      abort: async () => {},
    };

    const { getByLabelText, getByDisplayValue, getByText, queryByLabelText } = await render(
      <FinSightProvider
        config={{
          bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
          ttsProvider: makeSilentTts(),
          sttProvider: stt,
        }}
      >
        <LoginScreen />
      </FinSightProvider>,
    );

    await fireEvent.press(getByLabelText('Speak email or option'));
    expect(dismissSpy).toHaveBeenCalled();
    await waitFor(() => expect(captureStarted).toBe(true));

    await act(async () => {
      await capturedHandlers!.onFinalResult('samuel at finsight dot ng');
    });
    await waitFor(() => expect(getByDisplayValue('samuel@finsight.ng')).toBeTruthy());

    // Focusing password input enforces strict sensitive-input lock
    await act(async () => {
      fireEvent(getByLabelText('Password. Microphone pauses automatically here.'), 'focus');
    });
    await waitFor(() => expect(getByText('Microphone paused during password entry')).toBeTruthy());
    expect(queryByLabelText('Speak email or option')).toBeNull();
    dismissSpy.mockRestore();
  });

  it('renders VoiceDiagnosticsScreen with telemetry fields, redacted logs, and live probe controls', async () => {
    const stt = {
      id: 'diag-test-stt',
      mode: 'audio_recording' as const,
      isAvailable: async () => true,
      getPermissionStatus: async () => 'granted' as const,
      requestPermission: async () => true,
      getDiagnosticInfo: async () => ({
        nativeAvailable: false,
        defaultService: 'com.google.android.googlequicksearchbox',
        services: ['com.google.android.googlequicksearchbox'],
        selectedProviderId: 'expo-audio-recording-stt',
        mode: 'audio_recording' as const,
      }),
      startListening: async (_lang: 'en-NG' | 'pcm-NG', cb: STTCallbacks) => {
        cb.onListeningStart?.();
      },
      stopListening: async () => {},
      abort: async () => {},
    };

    const { getByText, getAllByText, getByLabelText } = await render(
      <FinSightProvider
        config={{
          bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
          ttsProvider: makeSilentTts(),
          sttProvider: stt,
        }}
      >
        <VoiceDiagnosticsScreen />
      </FinSightProvider>,
    );

    await waitFor(() => expect(getByText('Voice diagnostics')).toBeTruthy());
    await fireEvent.press(getByLabelText('Test pre-auth onboarding token'));
    await waitFor(() => expect(mockProbeTokenFn).toHaveBeenCalled());
    await waitFor(() => expect(getAllByText(/token_ready/).length).toBeGreaterThanOrEqual(1));

    await fireEvent.press(getByLabelText('Refresh hardware probe'));
    await waitFor(() => expect(getAllByText(/Permission: granted/).length).toBeGreaterThanOrEqual(1));
  });

  it('resets audio recording mode before ExpoTTSProvider speaks', async () => {
    mockSetAudioModeAsync.mockClear();
    const tts = new ExpoTTSProvider();
    await tts.speak('Hello FinSight', { language: 'en-NG' });
    expect(mockSetAudioModeAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsRecording: false }),
    );
  });

  it('acquires pre-auth onboarding token and maps NO_AUDIBLE_SPEECH cleanly in ExpoAudioRecordingSTTProvider', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ transcript: 'NO_AUDIBLE_SPEECH' }),
    } as Response);

    try {
      const provider = new ExpoAudioRecordingSTTProvider({
        transcribeEndpointUrl: 'https://example.invalid/functions/v1/stt-transcribe',
        getAccessToken: async () => null,
        getOnboardingToken: async () => 'onb_test_token_123',
      });

      let errorCode = '';
      await provider.startListening('en-NG', {
        onFinalResult: () => {},
        onError: (_msg, code) => {
          errorCode = code ?? '';
        },
      });
      await new Promise((r) => setTimeout(r, 290));
      await provider.stopListening();

      expect(errorCode).toBe('NO_SPEECH');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const reqHeaders = (fetchMock.mock.calls[0]?.[1]?.headers ?? {}) as Record<string, string>;
      expect(reqHeaders['x-finsight-onboarding-token']).toBe('onb_test_token_123');
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('prevents stale Turn 1 TTS onStopped callbacks from breaking Turn 2 waitForIdle', async () => {
    const Speech = require('expo-speech');
    const speakCalls: Array<{ text: string; opts: Record<string, () => void> }> = [];
    const speakSpy = jest.spyOn(Speech, 'speak').mockImplementation((text: unknown, opts: unknown) => {
      speakCalls.push({ text: String(text), opts: (opts ?? {}) as Record<string, () => void> });
    });
    const stopSpy = jest.spyOn(Speech, 'stop').mockImplementation(async () => {});
    const isSpeakingSpy = jest.spyOn(Speech, 'isSpeakingAsync').mockImplementation(async () => false);

    try {
      const tts = new ExpoTTSProvider();
      await tts.speak('First sentence', { language: 'en-NG' });
      await tts.speak('Second sentence', { language: 'en-NG' });
      expect(speakCalls.length).toBe(2);

      let idleResolved = false;
      const waiting = tts.waitForIdle(4000).then(() => {
        idleResolved = true;
      });

      // Simulate delayed Android binder onStopped from superseded Turn 1
      speakCalls[0]?.opts?.onStopped?.();
      await new Promise((r) => setTimeout(r, 40));
      expect(idleResolved).toBe(false);

      // Now finish Turn 2 legitimately -> waitForIdle resolves cleanly
      speakCalls[1]?.opts?.onDone?.();
      await waiting;
      expect(idleResolved).toBe(true);
    } finally {
      speakSpy.mockRestore();
      stopSpy.mockRestore();
      isSpeakingSpy.mockRestore();
    }
  });

  it('recovers automatically when Turn 2 hardware recorder fails once on prepareToRecordAsync', async () => {
    const expoAudio = require('expo-audio');
    let prepareAttempts = 0;
    const origRecorder = expoAudio.AudioModule.AudioRecorder;
    expoAudio.AudioModule.AudioRecorder = jest.fn(() => {
      prepareAttempts += 1;
      const attemptNo = prepareAttempts;
      return {
        prepareToRecordAsync: jest.fn(async () => {
          if (attemptNo === 2) {
            throw new Error('Transient MediaRecorder busy from Turn 1');
          }
        }),
        record: jest.fn(),
        stop: jest.fn(async () => {}),
        release: jest.fn(),
        getStatus: jest.fn(() => ({ isRecording: true, canRecord: true, metering: -24 })),
        uri: `file:///turn-${attemptNo}.m4a`,
      };
    });

    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ transcript: 'Check my balance' }),
    } as Response);

    try {
      const provider = new ExpoAudioRecordingSTTProvider({
        transcribeEndpointUrl: 'https://example.invalid/functions/v1/stt-transcribe',
        getAccessToken: async () => 'jwt_123',
      });

      // Turn 1 works cleanly
      let t1 = '';
      await provider.startListening('en-NG', {
        onFinalResult: (txt) => {
          t1 = txt;
        },
        onError: () => {},
      });
      await new Promise((r) => setTimeout(r, 290));
      await provider.stopListening();
      expect(t1).toBe('Check my balance');

      // Turn 2 hits transient error on prepareToRecordAsync -> recovers on automatic retry
      let t2 = '';
      let err2 = '';
      await provider.startListening('en-NG', {
        onFinalResult: (txt) => {
          t2 = txt;
        },
        onError: (msg) => {
          err2 = msg;
        },
      });
      await new Promise((r) => setTimeout(r, 290));
      await provider.stopListening();
      expect(err2).toBe('');
      expect(t2).toBe('Check my balance');
      expect(prepareAttempts).toBe(3);
    } finally {
      expoAudio.AudioModule.AudioRecorder = origRecorder;
      fetchMock.mockRestore();
    }
  });

  it('renders redesigned AssistantScreen with Mute/Unmute, End conversation, Switch to text, and typed isolation', async () => {
    let startCount = 0;
    const stt = {
      id: 'studio-test-stt',
      mode: 'audio_recording' as const,
      isAvailable: async () => true,
      getPermissionStatus: async () => 'granted' as const,
      requestPermission: async () => true,
      startListening: async (_lang: 'en-NG' | 'pcm-NG', cb: STTCallbacks) => {
        startCount += 1;
        cb.onListeningStart?.();
      },
      stopListening: async () => {},
      abort: async () => {},
    };

    const { getByLabelText, getByText } = await render(
      <FinSightProvider
        config={{
          bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
          ttsProvider: makeSilentTts(),
          sttProvider: stt,
          initialPreferences: { headphoneOnlyAudio: true },
        }}
      >
        <AssistantScreen />
      </FinSightProvider>,
    );

    expect(getByText(/For privacy, connect headphones/)).toBeTruthy();
    await waitFor(() => expect(getByText('Start voice conversation')).toBeTruthy());

    // Start continuous conversation -> shows Mute microphone & End conversation
    await fireEvent.press(getByText('Start voice conversation'));
    await waitFor(() => expect(startCount).toBe(1));
    await waitFor(() => expect(getByText('Mute microphone')).toBeTruthy());
    expect(getByText('End conversation')).toBeTruthy();

    // Mute -> transitions cleanly to Unmute microphone
    await fireEvent.press(getByText('Mute microphone'));
    await waitFor(() => expect(getByText('Unmute microphone')).toBeTruthy());

    // Switch to text & send typed command without activating microphone
    await fireEvent.press(getByText('Switch to text'));
    const textInput = getByLabelText('Type request to FinSight');
    await fireEvent.changeText(textInput, 'How much I get for my account?');
    await fireEvent.press(getByText('Send typed message'));
    await waitFor(() => expect(getByText(/You get one hundred/)).toBeTruthy());
    expect(startCount).toBe(1);

    // End conversation -> clean session_ended state
    await fireEvent.press(getByText('End conversation'));
    await waitFor(() => expect(getByText('Conversation ended.')).toBeTruthy());
    expect(getByText('Start new conversation')).toBeTruthy();
  });

  it('renders clean WelcomeScreen without persistent bottom assistant bar or developer diagnostics links', async () => {
    const { getByText, queryByLabelText, queryByText } = await render(
      <FinSightProvider
        config={{
          bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
          ttsProvider: makeSilentTts(),
        }}
      >
        <WelcomeScreen />
      </FinSightProvider>,
    );

    await waitFor(() => expect(getByText('Create an account')).toBeTruthy());
    expect(getByText('Sign in')).toBeTruthy();
    expect(getByText('Explore demo')).toBeTruthy();
    expect(queryByLabelText('Talk to FinSight')).toBeNull();
    expect(queryByText(/Voice diagnostics/i)).toBeNull();
  });

  it('recovers via audio recording fallback if native speech stalls after speechstart with no transcript', async () => {
    jest.useFakeTimers();
    const listeners = new Map<string, Array<(payload: unknown) => void>>();
    const mockNativeMod = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      getPermissionsAsync: async () => ({ granted: true, status: 'granted' }),
      start: jest.fn(() => {
        setTimeout(() => {
          listeners.get('start')?.forEach((fn) => fn({}));
          listeners.get('speechstart')?.forEach((fn) => fn({}));
        }, 10);
      }),
      stop: jest.fn(),
      abort: jest.fn(),
      addListener: (event: string, cb: (payload: unknown) => void) => {
        const list = listeners.get(event) ?? [];
        list.push(cb);
        listeners.set(event, list);
        return { remove: () => {} };
      },
    };

    const nativeProvider = new NativeSpeechRecognitionProvider(() => mockNativeMod);
    const fallbackMock = {
      id: 'mock-audio-fallback',
      mode: 'audio_recording' as const,
      isAvailable: async () => true,
      getPermissionStatus: async () => 'granted' as const,
      requestPermission: async () => true,
      startListening: jest.fn(async (_lang: 'en-NG' | 'pcm-NG', cb: STTCallbacks) => {
        cb.onListeningStart?.();
        cb.onFinalResult('Recovered transcript');
      }),
      stopListening: async () => {},
      abort: async () => {},
    };

    const adaptive = new AdaptiveSpeechRecognitionProvider({
      nativeProvider,
      audioFallbackProvider: fallbackMock as unknown as ExpoAudioRecordingSTTProvider,
      startupTimeoutMs: 500,
    });

    let finalText = '';
    try {
      await adaptive.startListening('en-NG', {
        onFinalResult: (txt) => {
          finalText = txt;
        },
        onError: () => {},
      });

      // Advance past start/speechstart (10ms) and post-speech stall watchdog (6500ms)
      await act(async () => {
        jest.advanceTimersByTime(6700);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(fallbackMock.startListening).toHaveBeenCalledTimes(1);
      expect(finalText).toBe('Recovered transcript');
    } finally {
      jest.useRealTimers();
    }
  });
});

test('incoming demo notification opens its own credit receipt, keeping the read state', async () => {
  const client = new QueryClient();
  const { getByLabelText } = await render(
    <QueryClientProvider client={client}>
      <FinSightProvider config={{ bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }), ttsProvider: makeSilentTts() }}>
        <NotificationsScreen />
      </FinSightProvider>
    </QueryClientProvider>,
  );
  await fireEvent.press(getByLabelText(/Unread Incoming transfer received/));
  await waitFor(() => expect(useAppStore.getState().selectedTransaction?.id).toBe('tx_demo_2'));
  expect(useAppStore.getState().selectedTransaction?.direction).toBe('credit');
  expect(useAppStore.getState().notifications.filter(n => !n.isRead)).toHaveLength(1);
  expect(mockRouter.push).toHaveBeenCalledWith('/transaction-detail');
  expect(getByLabelText(/Read Incoming transfer received/)).toBeTruthy();
  client.clear();
});

test('badge foreground stays legible on orange and deep teal', () => {
  expect(badgeForeground('#DD4F05')).toBe('#000000');
  expect(badgeForeground('#EF7D00')).toBe('#000000');
  expect(badgeForeground('#073B3A')).toBe('#FFFFFF');
});

test('failure simulation and biometric approval are labelled and available only in offline practice', async () => {
  const initial = useAppStore.getState().isDemoSession;
  const view = await render(
    <FinSightProvider config={{ bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }), ttsProvider: makeSilentTts() }}>
      <SecuritySettingsScreen />
    </FinSightProvider>,
  );
  try {
    await act(async () => { useAppStore.setState({ isDemoSession: true }); });
    expect(view.getByLabelText('Simulate next transfer failing')).toBeTruthy();
    expect(view.getByLabelText('Biometric quick authorisation')).toBeTruthy();
    await act(async () => { useAppStore.setState({ isDemoSession: false }); });
    expect(view.queryByLabelText('Simulate next transfer failing')).toBeNull();
    expect(view.queryByLabelText('Biometric quick authorisation')).toBeNull();
    expect(view.getByText(/Registered transfers require your transaction PIN/)).toBeTruthy();
  } finally {
    await act(async () => { useAppStore.setState({ isDemoSession: initial }); });
  }
});
