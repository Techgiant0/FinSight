import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import type { SupportedPrototypeLanguage } from '@finsight/shared-types';
import type {
  HapticPattern,
  HapticsProvider,
  LLMProvider,
  LLMRequestContext,
  LLMResponse,
  STTCallbacks,
  STTProvider,
  TTSSpeakOptions,
  TTSProvider,
} from '@finsight/voice-engine';

export class ExpoTTSProvider implements TTSProvider {
  public readonly id = 'expo-speech';

  public async speak(text: string, options?: TTSSpeakOptions): Promise<void> {
    await this.stop();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      // Resolve promptly so UI updates are never blocked by speech duration or headless web audio
      const safetyTimer = setTimeout(done, 150);
      try {
        Speech.speak(text, {
          language: options?.language === 'pcm-NG' ? 'en-NG' : (options?.language ?? 'en-NG'),
          rate: options?.rate ?? 0.95,
          pitch: options?.pitch ?? 1.0,
          onStart: () => {
            options?.onStart?.();
            clearTimeout(safetyTimer);
            done();
          },
          onDone: () => {
            options?.onDone?.();
            clearTimeout(safetyTimer);
            done();
          },
          onStopped: () => {
            options?.onStopped?.();
            clearTimeout(safetyTimer);
            done();
          },
          onError: (err) => {
            options?.onError?.(err);
            clearTimeout(safetyTimer);
            done();
          },
        });
      } catch {
        clearTimeout(safetyTimer);
        done();
      }
    });
  }

  public async stop(): Promise<void> {
    try {
      await Speech.stop();
    } catch {
      // Ignore if nothing speaking
    }
  }

  public async isSpeaking(): Promise<boolean> {
    try {
      return await Speech.isSpeakingAsync();
    } catch {
      return false;
    }
  }
}

export class ExpoHapticsProvider implements HapticsProvider {
  public async trigger(pattern: HapticPattern): Promise<void> {
    try {
      switch (pattern) {
        case 'listening_start':
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          break;
        case 'confirmation':
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          break;
        case 'success':
        case 'completed':
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          break;
        case 'error':
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          break;
      }
    } catch {
      // Haptics unavailable on emulator/web
    }
  }
}

/**
 * Adaptive Native STT Provider:
 * Uses `expo-speech-recognition` when compiled into an Android Dev Build / APK.
 * Fails gracefully with a clear message when running inside stock Expo Go.
 */
export class NativeSpeechRecognitionProvider implements STTProvider {
  public readonly id = 'expo-speech-recognition';
  private moduleRef: {
    requestPermissionsAsync: () => Promise<{ granted: boolean }>;
    start: (opts: { lang: string; interimResults: boolean }) => void;
    stop: () => void;
    abort: () => void;
    addListener: (event: string, cb: (payload: unknown) => void) => { remove: () => void };
  } | null = null;
  private subs: Array<{ remove: () => void }> = [];

  private loadNativeModule() {
    if (this.moduleRef) return this.moduleRef;
    try {
      // Dynamic require so Expo Go does not crash on boot when native module is absent
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('expo-speech-recognition');
      if (mod?.ExpoSpeechRecognitionModule) {
        this.moduleRef = mod.ExpoSpeechRecognitionModule;
      }
    } catch {
      this.moduleRef = null;
    }
    return this.moduleRef;
  }

  public async isAvailable(): Promise<boolean> {
    return Boolean(this.loadNativeModule());
  }

  public async requestPermission(): Promise<boolean> {
    const mod = this.loadNativeModule();
    if (!mod) return false;
    const res = await mod.requestPermissionsAsync();
    return res.granted;
  }

  public async startListening(language: SupportedPrototypeLanguage, callbacks: STTCallbacks): Promise<void> {
    const mod = this.loadNativeModule();
    if (!mod) {
      callbacks.onError(
        'Native speech recognition requires an Android Dev Build / APK. Use the text box or demo voice command below.',
        'UNAVAILABLE',
      );
      return;
    }

    this.clearListeners();

    this.subs.push(
      mod.addListener('result', (event: unknown) => {
        const e = event as { isFinal?: boolean; results?: Array<{ transcript?: string }> };
        const transcript = e.results?.[0]?.transcript ?? '';
        if (!transcript) return;
        if (e.isFinal) {
          callbacks.onFinalResult(transcript);
        } else {
          callbacks.onPartialResult?.(transcript);
        }
      }),
    );

    this.subs.push(
      mod.addListener('error', (event: unknown) => {
        const e = event as { error?: string; message?: string };
        callbacks.onError(e.message ?? 'Speech recognition failed', e.error === 'not-allowed' ? 'PERMISSION_DENIED' : 'NO_SPEECH');
      }),
    );

    mod.start({
      lang: language === 'pcm-NG' ? 'en-NG' : 'en-NG',
      interimResults: true,
    });
  }

  public async stopListening(): Promise<void> {
    this.loadNativeModule()?.stop();
  }

  public async abort(): Promise<void> {
    this.loadNativeModule()?.abort();
    this.clearListeners();
  }

  private clearListeners(): void {
    for (const s of this.subs) {
      s.remove();
    }
    this.subs = [];
  }
}

export class EdgeFunctionLLMProvider implements LLMProvider {
  public readonly id = 'supabase-gemini-edge';
  private endpointUrl: string;
  private getAccessToken: () => Promise<string | null>;

  constructor(params: { endpointUrl: string; getAccessToken: () => Promise<string | null> }) {
    this.endpointUrl = params.endpointUrl;
    this.getAccessToken = params.getAccessToken;
  }

  public async isAvailable(): Promise<boolean> {
    if (!this.endpointUrl) return false;
    const token = await this.getAccessToken();
    return Boolean(token);
  }

  public async interpret(context: LLMRequestContext): Promise<LLMResponse> {
    const started = Date.now();
    const token = await this.getAccessToken();
    if (!token || !this.endpointUrl) {
      return {
        replyText: 'Offline scripted fallback active (no backend session).',
        toolCalls: [],
        isFallback: true,
        providerLabel: 'Offline Fallback',
        latencyMs: Date.now() - started,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const resp = await fetch(this.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          utterance: context.utterance,
          language: context.language,
          currentScreenId: context.currentScreenId,
          currentScreenTitle: context.currentScreenTitle,
          availableScreenActions: context.availableScreenActions,
          supportedCapabilities: context.supportedCapabilities,
        }),
      });
      clearTimeout(timer);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      return (await resp.json()) as LLMResponse;
    } catch {
      clearTimeout(timer);
      return {
        replyText: 'AI service could not be reached. Local commands remain available.',
        toolCalls: [],
        isFallback: true,
        providerLabel: 'Scripted Fallback (Network Error)',
        latencyMs: Date.now() - started,
      };
    }
  }
}

