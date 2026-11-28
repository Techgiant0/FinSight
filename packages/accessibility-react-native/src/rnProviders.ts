import { Platform } from 'react-native';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import type { SupportedPrototypeLanguage } from '@finsight/shared-types';
import { LANGUAGE_REGISTRY } from '@finsight/voice-engine';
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

export interface ExpoSpeechRecognitionLike {
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  start: (opts: { lang: string; interimResults: boolean }) => void;
  stop: () => void;
  abort: () => void;
  addListener: (event: string, cb: (payload: unknown) => void) => { remove: () => void };
}

/**
 * Safely probes Expo's optional native module registry without throwing
 * `Cannot find native module 'ExpoSpeechRecognition'` inside Expo Go.
 */
export function probeOptionalNativeSpeechModule(): ExpoSpeechRecognitionLike | null {
  try {
    if (Platform.OS === 'web') {
      const hasWebSpeech =
        typeof globalThis !== 'undefined' &&
        ('SpeechRecognition' in globalThis || 'webkitSpeechRecognition' in globalThis);
      if (!hasWebSpeech) return null;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const webMod = require('expo-speech-recognition');
      return webMod?.ExpoSpeechRecognitionModule ?? null;
    }

    // Native (Android / iOS): NEVER call require('expo-speech-recognition') directly,
    // because its top-level import executes requireNativeModule() which throws in Expo Go!
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require('expo-modules-core') as {
      requireOptionalNativeModule?: <T>(name: string) => T | null;
    };
    if (typeof core?.requireOptionalNativeModule !== 'function') {
      return null;
    }
    const nativeMod = core.requireOptionalNativeModule<ExpoSpeechRecognitionLike>('ExpoSpeechRecognition');
    if (!nativeMod) {
      return null;
    }
    // Native module is genuinely compiled into this Dev Build / APK: safe to load JS wrapper
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-speech-recognition');
    return (mod?.ExpoSpeechRecognitionModule as ExpoSpeechRecognitionLike | undefined) ?? nativeMod;
  } catch {
    return null;
  }
}

export class ExpoTTSProvider implements TTSProvider {
  public readonly id = 'expo-speech';
  private playbackListeners = new Set<() => void>();
  private speakingFlag = false;

  public onPlaybackComplete(listener: () => void): () => void {
    this.playbackListeners.add(listener);
    return () => this.playbackListeners.delete(listener);
  }

  private notifyPlaybackDone(): void {
    this.speakingFlag = false;
    for (const cb of this.playbackListeners) {
      cb();
    }
  }

  public async speak(text: string, options?: TTSSpeakOptions): Promise<void> {
    await this.stop();
    return new Promise((resolve) => {
      let settled = false;
      const settleStart = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      // Resolve promptly so UI updates are never blocked by speech duration or headless audio
      const safetyTimer = setTimeout(settleStart, 150);
      try {
        this.speakingFlag = true;
        Speech.speak(text, {
          language: options?.language === 'pcm-NG' ? 'en-NG' : (options?.language ?? 'en-NG'),
          rate: options?.rate ?? 0.95,
          pitch: options?.pitch ?? 1.0,
          onStart: () => {
            options?.onStart?.();
            clearTimeout(safetyTimer);
            settleStart();
          },
          onDone: () => {
            options?.onDone?.();
            clearTimeout(safetyTimer);
            settleStart();
            this.notifyPlaybackDone();
          },
          onStopped: () => {
            options?.onStopped?.();
            clearTimeout(safetyTimer);
            settleStart();
            this.speakingFlag = false;
          },
          onError: (err) => {
            options?.onError?.(err);
            clearTimeout(safetyTimer);
            settleStart();
            this.speakingFlag = false;
          },
        });
      } catch {
        clearTimeout(safetyTimer);
        this.speakingFlag = false;
        settleStart();
      }
    });
  }

  public async stop(): Promise<void> {
    this.speakingFlag = false;
    try {
      await Speech.stop();
    } catch {
      // Ignore if speech module unavailable
    }
  }

  public async isSpeaking(): Promise<boolean> {
    if (this.speakingFlag) return true;
    try {
      return await Speech.isSpeakingAsync();
    } catch {
      return false;
    }
  }
}

export class ExpoHapticsProvider implements HapticsProvider {
  public async trigger(pattern: HapticPattern): Promise<void> {
    if (Platform.OS === 'web') return;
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
      // Haptics unavailable on emulator/unsupported hardware
    }
  }
}

/**
 * Adaptive Native STT Provider:
 * Uses `requireOptionalNativeModule('ExpoSpeechRecognition')` so Expo Go never crashes
 * with `Cannot find native module 'ExpoSpeechRecognition'`, while preserving full native
 * Android SpeechRecognizer support inside EAS Dev Builds and APKs.
 */
export class NativeSpeechRecognitionProvider implements STTProvider {
  public readonly id = 'expo-speech-recognition';
  private moduleRef: ExpoSpeechRecognitionLike | null = null;
  private probed = false;
  private probeFn: () => ExpoSpeechRecognitionLike | null;
  private subs: Array<{ remove: () => void }> = [];

  constructor(probeFn: () => ExpoSpeechRecognitionLike | null = probeOptionalNativeSpeechModule) {
    this.probeFn = probeFn;
  }

  private loadNativeModule(): ExpoSpeechRecognitionLike | null {
    if (this.probed) return this.moduleRef;
    this.probed = true;
    try {
      this.moduleRef = this.probeFn();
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
    try {
      const res = await mod.requestPermissionsAsync();
      return Boolean(res?.granted);
    } catch {
      return false;
    }
  }

  public async startListening(language: SupportedPrototypeLanguage, callbacks: STTCallbacks): Promise<void> {
    const mod = this.loadNativeModule();
    if (!mod) {
      callbacks.onError(
        'Live microphone recognition requires an Android development build or standalone APK (not supported in stock Expo Go). You can type your request or use the simulated sample phrases.',
        'UNAVAILABLE',
      );
      return;
    }

    this.clearListeners();

    try {
      this.subs.push(
        mod.addListener('result', (event: unknown) => {
          const e = event as { isFinal?: boolean; results?: Array<{ transcript?: string }> };
          const transcript = e.results?.[0]?.transcript ?? '';
          if (!transcript) return;
          if (e.isFinal) {
            this.clearListeners();
            callbacks.onFinalResult(transcript);
          } else {
            callbacks.onPartialResult?.(transcript);
          }
        }),
      );

      this.subs.push(
        mod.addListener('error', (event: unknown) => {
          const e = event as { error?: string; message?: string };
          this.clearListeners();
          callbacks.onError(
            e.message ?? 'Speech recognition could not hear clearly. Try again or type instead.',
            e.error === 'not-allowed' ? 'PERMISSION_DENIED' : 'NO_SPEECH',
          );
        }),
      );

      this.subs.push(mod.addListener('end', () => {
        this.clearListeners();
        callbacks.onError('No speech was captured. Try talking again or type your request.', 'NO_SPEECH');
      }));

      mod.start({
        lang: LANGUAGE_REGISTRY[language].sttLocale,
        interimResults: true,
      });
    } catch (err) {
      callbacks.onError(
        err instanceof Error ? err.message : 'Unable to start speech recognition.',
        'UNAVAILABLE',
      );
    }
  }

  public async stopListening(): Promise<void> {
    try {
      this.loadNativeModule()?.stop();
    } catch {
      // Ignore stop failures when not actively listening
    }
  }

  public async abort(): Promise<void> {
    this.clearListeners();
    try {
      this.loadNativeModule()?.abort();
    } catch {
      // Ignore abort errors
    }
  }

  private clearListeners(): void {
    for (const s of this.subs) {
      try {
        s.remove();
      } catch {
        // Ignore
      }
    }
    this.subs = [];
  }
}

export function getPublicFinanceTopic(utterance: string): string | undefined {
  const match = /^(?:(?:abeg,? )?(?:what (?:is|does)|wetin be|explain|define) )?(nuban|compound interest|inflation|deposit insurance)(?: mean)?[?.!]*$/i.exec(utterance.trim());
  return match?.[1]?.toLowerCase();
}

export class EdgeFunctionLLMProvider implements LLMProvider {
  public readonly id = 'supabase-gemini-edge';
  private endpointUrl: string;
  private getAccessToken: () => Promise<string | null>;
  private apiKey?: string;

  constructor(params: {
    endpointUrl: string;
    getAccessToken: () => Promise<string | null>;
    apiKey?: string;
  }) {
    this.endpointUrl = params.endpointUrl;
    this.getAccessToken = params.getAccessToken;
    this.apiKey = params.apiKey;
  }

  public async isAvailable(): Promise<boolean> {
    if (!this.endpointUrl) return false;
    const token = await this.getAccessToken();
    return Boolean(token);
  }

  public async interpret(context: LLMRequestContext): Promise<LLMResponse> {
    const started = Date.now();
    const topic = getPublicFinanceTopic(context.utterance);
    if (!topic) {
      return {
        replyText: 'Use local assistant commands for your account. I can also explain NUBAN, compound interest, inflation, or deposit insurance.',
        toolCalls: [],
        isFallback: true,
        providerLabel: 'Scripted Fallback (Private Command)',
        latencyMs: Date.now() - started,
      };
    }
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
          ...(this.apiKey ? { apikey: this.apiKey } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          topic,
          language: context.language,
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
