import React from 'react';
import { Text } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import {
  AccessibleAmountText,
  AccessibleButton,
  AdaptiveSpeechRecognitionProvider,
  EdgeFunctionLLMProvider,
  FinSightProvider,
  FirstLaunchAccessibilityCard,
  NativeSpeechRecognitionProvider,
  PersistentAssistantBar,
  VoiceOrbVisualizer,
  useFinSight,
  useScreenContext,
} from '@finsight/accessibility-react-native';
import { FinSightBankingSimulator } from '@finsight/banking-simulator';
import { nairaToKobo } from '@finsight/shared-types';

describe('FinSight Accessibility RN Components', () => {
  it('clears assistant replies and pending reviews on a session change while keeping preferences', async () => {
    const config = {
      bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
      ttsProvider: {
        id: 'session-test',
        speak: async () => {},
        stop: async () => {},
        isSpeaking: async () => false,
      },
    };
    function SessionProbe() {
      const { lastTurn, pendingReview, preferences, sendUtterance, updatePreferences } = useFinSight();
      return (
        <>
          <AccessibleButton label="Prepare demo transfer" onPress={async () => {
            updatePreferences({ preferredLanguage: 'pcm-NG', speakSensitiveInfo: true });
            await sendUtterance('Send five thousand to Amina', false);
          }} />
          <Text>{lastTurn ? 'Prior reply exists' : 'No prior reply'}</Text>
          <Text>{pendingReview ? 'Transfer ready' : 'No pending transfer'}</Text>
          <Text>{preferences.preferredLanguage}</Text>
          <Text>{preferences.speakSensitiveInfo ? 'Spoken details enabled' : 'Spoken details private'}</Text>
        </>
      );
    }
    const view = await render(<FinSightProvider config={config} sessionKey={1}><SessionProbe /></FinSightProvider>);
    await fireEvent.press(view.getByLabelText('Prepare demo transfer'));
    await waitFor(() => expect(view.getByText('Transfer ready')).toBeTruthy());
    expect(view.getByText('Spoken details enabled')).toBeTruthy();
    await view.rerender(<FinSightProvider config={config} sessionKey={2}><SessionProbe /></FinSightProvider>);
    expect(view.getByText('No prior reply')).toBeTruthy();
    expect(view.getByText('No pending transfer')).toBeTruthy();
    expect(view.getByText('pcm-NG')).toBeTruthy();
    expect(view.getByText('Spoken details private')).toBeTruthy();
  });

  it('keeps free text and banking context out of the cloud explanation request', async () => {
    const provider = new EdgeFunctionLLMProvider({
      endpointUrl: 'https://example.invalid/assistant',
      getAccessToken: async () => 'test-session',
    });
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ replyText: 'Public explanation', toolCalls: [], isFallback: false }),
    } as Response);
    try {
      const context = {
        language: 'pcm-NG' as const,
        currentScreenId: 'home',
        currentScreenTitle: 'Private dashboard',
        availableScreenActions: [],
        supportedCapabilities: [],
        recentTurns: [{ role: 'assistant' as const, text: 'Private balance' }],
        pendingDraft: { recipientName: 'Private recipient' },
      };
      const fallback = await provider.interpret({ ...context, utterance: 'Private unstructured request' });
      expect(fallback.isFallback).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();
      await provider.interpret({ ...context, utterance: 'Wetin be NUBAN?' });
      expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ topic: 'nuban', language: 'pcm-NG' }));
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('announces exact spoken Naira label on AccessibleAmountText and hides when masked', async () => {
    const sim = new FinSightBankingSimulator({ preset: 'acceptance' });
    const spoken: string[] = [];
    const config = {
      bankingAdapter: sim,
      ttsProvider: {
        id: 'jest-tts',
        speak: async (text: string) => {
          spoken.push(text);
        },
        stop: async () => {},
        isSpeaking: async () => false,
      },
    };

    const { getByTestId, rerender } = await render(
      <FinSightProvider config={config}>
        <AccessibleAmountText testID="amt" kobo={nairaToKobo('75500')} />
      </FinSightProvider>,
    );

    expect(getByTestId('amt').props.accessibilityLabel).toBe('seventy-five thousand, five hundred naira');

    await rerender(
      <FinSightProvider config={config}>
        <AccessibleAmountText testID="amt" kobo={nairaToKobo('75500')} hidden />
      </FinSightProvider>,
    );
    expect(getByTestId('amt').props.accessibilityLabel).toBe('Amount hidden');
  });

  it('enforces button accessibility role, label, and disabled state', async () => {
    const sim = new FinSightBankingSimulator({ preset: 'demo' });
    const onPress = jest.fn();
    const config = {
      bankingAdapter: sim,
      ttsProvider: {
        id: 'jest-tts',
        speak: async () => {},
        stop: async () => {},
        isSpeaking: async () => false,
      },
    };

    const { getByTestId } = await render(
      <FinSightProvider config={config}>
        <AccessibleButton testID="btn" label="Send money" onPress={onPress} />
      </FinSightProvider>,
    );

    const btn = getByTestId('btn');
    expect(btn.props.accessibilityRole).toBe('button');
    expect(btn.props.accessibilityLabel).toBe('Send money');

    fireEvent.press(btn);
    await waitFor(() => expect(onPress).toHaveBeenCalledTimes(1));
  });

  it('degrades NativeSpeechRecognitionProvider safely when ExpoSpeechRecognition native module is absent', async () => {
    const nullProvider = new NativeSpeechRecognitionProvider(() => null);
    expect(await nullProvider.isAvailable()).toBe(false);
    expect(await nullProvider.requestPermission()).toBe(false);

    let capturedCode: string | undefined;
    let capturedMsg = '';
    await nullProvider.startListening('en-NG', {
      onFinalResult: () => {},
      onError: (msg, code) => {
        capturedMsg = msg;
        capturedCode = code;
      },
    });
    expect(capturedCode).toBe('UNAVAILABLE');
    expect(capturedMsg).toContain('development build');

    const throwingProbeProvider = new NativeSpeechRecognitionProvider(() => {
      throw new Error("Cannot find native module 'ExpoSpeechRecognition'");
    });
    expect(await throwingProbeProvider.isAvailable()).toBe(false);
    expect(await throwingProbeProvider.requestPermission()).toBe(false);
  });

  it('renders FirstLaunchAccessibilityCard and switches interaction mode before registration', async () => {
    const sim = new FinSightBankingSimulator({ preset: 'demo' });
    const selectedModes: string[] = [];
    const config = {
      bankingAdapter: sim,
      ttsProvider: {
        id: 'jest-tts',
        speak: async () => {},
        stop: async () => {},
        isSpeaking: async () => false,
      },
      sttProvider: new NativeSpeechRecognitionProvider(() => null),
    };

    const { getByLabelText, getByText } = await render(
      <FinSightProvider config={config}>
        <FirstLaunchAccessibilityCard
          onModeSelected={(m) => selectedModes.push(m)}
          onStartVoiceGuidedSetup={() => {}}
          onContinueStandard={() => {}}
          onOpenAccessibilitySettings={() => {}}
        />
      </FinSightProvider>,
    );

    expect(getByText(/Screen reader detected|Choose how FinSight works for you/)).toBeTruthy();
    expect(getByLabelText('Start voice-guided setup')).toBeTruthy();
    expect(getByLabelText('Continue with standard setup')).toBeTruthy();
    expect(getByLabelText('Accessibility preferences')).toBeTruthy();
    expect(getByLabelText('Help')).toBeTruthy();
    fireEvent.press(getByLabelText(/Voice-first/));
    await waitFor(() => expect(selectedModes).toEqual(['voice_first']));
  });

  it('handles Help and typed commands inside PersistentAssistantBar using current screen context', async () => {
    const sim = new FinSightBankingSimulator({ preset: 'acceptance' });
    const config = {
      bankingAdapter: sim,
      ttsProvider: {
        id: 'jest-tts',
        speak: async () => {},
        stop: async () => {},
        isSpeaking: async () => false,
      },
      sttProvider: new NativeSpeechRecognitionProvider(() => null),
    };

    function MockHomeScreen() {
      useScreenContext({
        screenId: 'home',
        title: 'Test Home',
        summary: 'Available balance is ₦75,500.00.',
        availableActions: ['Hear balance', 'Send money'],
        nextStepHint: 'Tap Send money to start a transfer.',
      });
      return <PersistentAssistantBar />;
    }

    const { getByLabelText, getByText } = await render(
      <FinSightProvider config={config}>
        <MockHomeScreen />
      </FinSightProvider>,
    );

    await fireEvent.press(getByLabelText('Help on this screen'));
    await waitFor(() => expect(getByText(/On Test Home/)).toBeTruthy());

    const input = getByLabelText('Type a command for FinSight assistant');
    await fireEvent.changeText(input, 'Read my balance');
    await fireEvent.press(getByLabelText('Send command'));
    await waitFor(() => expect(getByText(/seventy-five thousand, five hundred naira/)).toBeTruthy());
  });

  it('hides PersistentAssistantBar on sensitive requiresAuth screens', async () => {
    const config = {
      bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
      ttsProvider: {
        id: 'jest-tts',
        speak: async () => {},
        stop: async () => {},
        isSpeaking: async () => false,
      },
      sttProvider: new NativeSpeechRecognitionProvider(() => null),
    };

    function SensitivePinScreen() {
      useScreenContext({
        screenId: 'transfer_pin',
        title: 'Enter PIN',
        summary: 'Sensitive PIN screen',
        availableActions: ['Enter PIN'],
        requiresAuth: true,
      });
      return <PersistentAssistantBar />;
    }

    const { queryByLabelText } = await render(
      <FinSightProvider config={config}>
        <SensitivePinScreen />
      </FinSightProvider>,
    );

    await waitFor(() => expect(queryByLabelText('Talk to FinSight')).toBeNull());
  });

  it('renders VoiceOrbVisualizer states and NativeSpeechRecognitionProvider preserves lastPartial on end', async () => {
    const listeners: Record<string, Array<(payload: unknown) => void>> = {};
    const mockNative = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      start: () => {
        listeners.start?.forEach((cb) => cb({}));
      },
      stop: () => {
        listeners.result?.forEach((cb) => cb({ isFinal: false, results: [{ transcript: 'Check my balance' }] }));
        listeners.end?.forEach((cb) => cb({}));
      },
      abort: () => {},
      addListener: (event: string, cb: (payload: unknown) => void) => {
        listeners[event] = [...(listeners[event] ?? []), cb];
        return { remove: () => {} };
      },
    };

    const stt = new NativeSpeechRecognitionProvider(() => mockNative);
    expect(await stt.isAvailable()).toBe(true);

    let capturedFinal = '';
    let capturedError = '';
    await stt.startListening('en-NG', {
      onPartialResult: () => {},
      onFinalResult: (txt) => {
        capturedFinal = txt;
      },
      onError: (msg) => {
        capturedError = msg;
      },
    });
    await stt.stopListening();
    expect(capturedFinal).toBe('Check my balance');
    expect(capturedError).toBe('');

    const adaptiveUnavailable = new AdaptiveSpeechRecognitionProvider({ nativeProvider: new NativeSpeechRecognitionProvider(() => null) });
    expect(adaptiveUnavailable.mode).toBe('unavailable');

    const config = {
      bankingAdapter: new FinSightBankingSimulator({ preset: 'demo' }),
      ttsProvider: {
        id: 'jest-tts',
        speak: async () => {},
        stop: async () => {},
        isSpeaking: async () => false,
      },
      sttProvider: stt,
    };

    const { getByText, getByLabelText } = await render(
      <FinSightProvider config={config}>
        <VoiceOrbVisualizer
          state="listening"
          amplitude={0.6}
          onPress={() => {}}
          accessibilityLabel="Listening orb"
        >
          <Text>MIC</Text>
        </VoiceOrbVisualizer>
      </FinSightProvider>,
    );

    expect(getByLabelText('Listening orb')).toBeTruthy();
    expect(getByText(/listening/i)).toBeTruthy();
  });
});


describe('Android partial speech regression', () => {
  it.each(['end', 'no-speech', 'speech-timeout', 'stall', 'final'])('keeps the last usable transcript exactly once on %s', async (terminal) => {
    jest.useFakeTimers();
    try {
      const handlers = new Map<string, (payload: unknown) => void>();
      const provider = new NativeSpeechRecognitionProvider(() => ({
        isRecognitionAvailable: () => true,
        requestPermissionsAsync: async () => ({ granted: true }),
        start: () => handlers.get('start')?.({}), stop: jest.fn(), abort: jest.fn(),
        addListener(event, cb) { handlers.set(event, cb); return { remove: () => {} }; },
      }));
      for (const speech of ['I want to make a transfer', 'I want to log in', 'Send money to somebody', '0678912345']) {
        const done = jest.fn();
        const error = jest.fn();
        await provider.startListening('en-NG', {
          onPartialResult: jest.fn(), onFinalResult: done, onError: error,
        });
        const result = handlers.get('result')!;
        const end = handlers.get('end')!;
        result({ isFinal: false, results: [{ transcript: 'I want' }] });
        result({ isFinal: false, results: [{ transcript: speech }] });
        if (terminal === 'stall') jest.advanceTimersByTime(8000);
        else if (terminal === 'final') result({ isFinal: true, results: [{ transcript: speech + ' please' }] });
        else if (terminal === 'end') end({});
        else handlers.get('error')!({ error: terminal });
        end({});
        result({ isFinal: true, results: [{ transcript: 'late callback' }] });
        expect(done).toHaveBeenCalledTimes(1);
        expect(done).toHaveBeenCalledWith(terminal === 'final' ? speech + ' please' : speech);
        expect(error).not.toHaveBeenCalled();
      }
    } finally {
      jest.useRealTimers();
    }
  });
});
