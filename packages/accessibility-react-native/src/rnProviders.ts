import { Platform } from 'react-native';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import type { SupportedPrototypeLanguage } from '@finsight/shared-types';
import {
  LANGUAGE_REGISTRY,
  type HapticPattern,
  type HapticsProvider,
  type LLMProvider,
  type LLMRequestContext,
  type LLMResponse,
  type STTCallbacks,
  type STTListenOptions,
  type STTProvider,
  type TTSSpeakOptions,
  type TTSProvider,
  type TTSVoiceInfo,
  type TTSVoiceSummary,
} from '@finsight/voice-engine';

export interface ExpoSpeechRecognitionLike {
  isRecognitionAvailable?: () => boolean;
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  getPermissionsAsync?: () => Promise<{ granted: boolean; status?: string }>;
  start: (opts: { lang: string; interimResults: boolean; continuous?: boolean }) => void;
  stop: () => void;
  abort: () => void;
  addListener: (event: string, cb: (payload: unknown) => void) => { remove: () => void };
}

interface ExpoAudioRecorderLike {
  uri: string | null;
  isRecording: boolean;
  currentTime: number;
  prepareToRecordAsync: (opts?: Record<string, unknown>) => Promise<void>;
  record: (opts?: Record<string, unknown>) => void;
  stop: () => Promise<void>;
  getStatus: () => {
    canRecord?: boolean;
    isRecording?: boolean;
    durationMillis?: number;
    metering?: number;
    url?: string | null;
  };
}

interface ExpoAudioLike {
  AudioModule: {
    AudioRecorder: new (options: Record<string, unknown>) => ExpoAudioRecorderLike;
  };
  requestRecordingPermissionsAsync: () => Promise<{ granted: boolean; status?: string }>;
  getRecordingPermissionsAsync?: () => Promise<{ granted: boolean; status?: string }>;
  setAudioModeAsync?: (mode: Record<string, unknown>) => Promise<void>;
  createAudioPlayer?: (source: { uri: string }) => {
    play: () => void;
    remove?: () => void;
    volume?: number;
  };
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = i + 1 < bytes.length ? (bytes[i + 1] ?? 0) : 0;
    const b2 = i + 2 < bytes.length ? (bytes[i + 2] ?? 0) : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triple >> 18) & 63];
    out += BASE64_CHARS[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 63] : '=';
  }
  return out;
}

/**
 * Generates an in-memory 90ms warm two-tone WAV listening chime data URI.
 * Plays locally in <5ms when microphone capture genuinely starts.
 */
function buildListeningCueDataUri(): string {
  const sampleRate = 16000;
  const numSamples = Math.floor(sampleRate * 0.09);
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const freq = t < 0.045 ? 784 : 1046.5; // Gentle G5 -> C6 tactile cue
    const env = Math.sin((Math.PI * i) / numSamples);
    const sample = Math.round(Math.sin(2 * Math.PI * freq * t) * env * 0.25 * 32767);
    view.setInt16(44 + i * 2, sample, true);
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

let cachedListeningCueUri: string | null = null;

function loadOptionalExpoAudio(): ExpoAudioLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-audio') as Partial<ExpoAudioLike>;
    if (mod?.AudioModule?.AudioRecorder && typeof mod.requestRecordingPermissionsAsync === 'function') {
      return mod as ExpoAudioLike;
    }
    return null;
  } catch {
    return null;
  }
}

export async function playListeningCueSound(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const audio = loadOptionalExpoAudio();
    if (!audio?.createAudioPlayer) return;
    cachedListeningCueUri ??= buildListeningCueDataUri();
    const player = audio.createAudioPlayer({ uri: cachedListeningCueUri });
    player.volume = 0.65;
    player.play();
    setTimeout(() => {
      try {
        player.remove?.();
      } catch {
        // Ignore cleanup failures
      }
    }, 500);
  } catch {
    // Graceful no-op when audio playback unavailable
  }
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
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-speech-recognition');
    const resolved = (mod?.ExpoSpeechRecognitionModule as ExpoSpeechRecognitionLike | undefined) ?? nativeMod;
    if (typeof resolved.isRecognitionAvailable === 'function' && !resolved.isRecognitionAvailable()) {
      return null;
    }
    return resolved;
  } catch {
    return null;
  }
}

function normalizeLocaleTag(locale: string): string {
  return locale.trim().replace('_', '-').toLowerCase();
}

function rankVoiceForNigeria(voice: TTSVoiceInfo): number {
  const loc = normalizeLocaleTag(voice.language || '');
  const id = (voice.identifier || '').toLowerCase();
  const isEnhanced = (voice.quality || '').toLowerCase() === 'enhanced' ? 5 : 0;
  if (loc === 'en-ng' || id.includes('en-ng')) return 100 + isEnhanced;
  if (loc === 'en-gh' || loc === 'en-ke' || loc === 'en-za') return 70 + isEnhanced;
  if (loc === 'en-gb') return 50 + isEnhanced;
  if (loc === 'en-us') return 35 + isEnhanced;
  if (loc.startsWith('en')) return 20 + isEnhanced;
  return 0;
}

export class ExpoTTSProvider implements TTSProvider {
  public readonly id = 'expo-speech';
  private playbackListeners = new Set<() => void>();
  private speakingFlag = false;
  private cachedVoices: TTSVoiceInfo[] | null = null;

  public async getAvailableVoices(): Promise<TTSVoiceInfo[]> {
    if (this.cachedVoices) return this.cachedVoices;
    try {
      if (typeof Speech.getAvailableVoicesAsync !== 'function') {
        return [];
      }
      const list = await Speech.getAvailableVoicesAsync();
      const normalized = (list ?? [])
        .map((v) => ({
          identifier: v.identifier,
          name: v.name || v.identifier,
          language: v.language || 'en-US',
          quality: v.quality,
        }))
        .sort((a, b) => rankVoiceForNigeria(b) - rankVoiceForNigeria(a));
      this.cachedVoices = normalized;
      return normalized;
    } catch {
      return [];
    }
  }

  public async getActiveVoiceSummary(preferredVoiceId?: string): Promise<TTSVoiceSummary> {
    const voices = await this.getAvailableVoices();
    const chosen = this.pickBestVoice(voices, preferredVoiceId);
    const chosenLocale = chosen?.language || 'en-NG';
    const normLoc = normalizeLocaleTag(chosenLocale);
    const hasGenuineNigerian = voices.some((v) => normalizeLocaleTag(v.language) === 'en-ng');
    const selectedIsNigerian = normLoc === 'en-ng';

    let recommendation =
      'Authentic device en-NG Nigerian English voice detected and selected.';
    if (!hasGenuineNigerian) {
      recommendation =
        'No Android en-NG voice pack is installed on this phone, so system TTS falls back to generic English (' +
        chosenLocale +
        '). On Android, open Settings > System > Languages & input > Text-to-speech output > Google Speech Services to install English (Nigeria), or enable optional cloud neural voices (Azure Ezinne/Abeo).';
    } else if (!selectedIsNigerian) {
      recommendation =
        `An en-NG voice is installed, though you currently selected ${chosen?.name ?? chosenLocale}. Select the en-NG voice below for Nigerian English intonation.`;
    }

    return {
      installedVoicesCount: voices.length,
      hasGenuineNigerianVoice: hasGenuineNigerian,
      selectedVoiceId: chosen?.identifier,
      selectedVoiceName: chosen?.name,
      selectedVoiceLocale: chosenLocale,
      recommendation,
    };
  }

  private pickBestVoice(voices: TTSVoiceInfo[], preferredVoiceId?: string): TTSVoiceInfo | undefined {
    if (voices.length === 0) return undefined;
    if (preferredVoiceId) {
      const explicit = voices.find((v) => v.identifier === preferredVoiceId);
      if (explicit) return explicit;
    }
    const sorted = [...voices].sort((a, b) => rankVoiceForNigeria(b) - rankVoiceForNigeria(a));
    return sorted[0] && rankVoiceForNigeria(sorted[0]) > 0 ? sorted[0] : undefined;
  }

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

  public async waitForIdle(timeoutMs = 15_000): Promise<void> {
    if (!(await this.isSpeaking())) return;
    return new Promise((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        unsub();
        resolve();
      };
      const unsub = this.onPlaybackComplete(done);
      const timer = setTimeout(() => {
        this.speakingFlag = false;
        done();
      }, timeoutMs);
    });
  }

  public async speak(text: string, options?: TTSSpeakOptions): Promise<void> {
    await this.stop();
    const voices = await this.getAvailableVoices();
    const chosenVoice = this.pickBestVoice(voices, options?.voiceId);
    const targetLocale =
      chosenVoice?.language || (options?.language === 'pcm-NG' ? 'en-NG' : (options?.language ?? 'en-NG'));

    return new Promise((resolve) => {
      let settled = false;
      const settleStart = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const safetyTimer = setTimeout(settleStart, 180);
      try {
        this.speakingFlag = true;
        Speech.speak(text, {
          language: targetLocale,
          ...(chosenVoice?.identifier ? { voice: chosenVoice.identifier } : {}),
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
            this.notifyPlaybackDone();
          },
          onError: (err) => {
            options?.onError?.(err);
            clearTimeout(safetyTimer);
            settleStart();
            this.notifyPlaybackDone();
          },
        });
      } catch {
        clearTimeout(safetyTimer);
        this.notifyPlaybackDone();
        settleStart();
      }
    });
  }

  public async stop(): Promise<void> {
    this.notifyPlaybackDone();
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
 * Adaptive Native STT Provider for Android Development Builds / APKs.
 * Uses `requireOptionalNativeModule('ExpoSpeechRecognition')` so Expo Go never crashes,
 * tracks partial results robustly across manual `stop()`, and emits metering & lifecycle events.
 */
export class NativeSpeechRecognitionProvider implements STTProvider {
  public readonly id = 'expo-speech-recognition';
  public readonly mode = 'native_streaming' as const;
  private moduleRef: ExpoSpeechRecognitionLike | null = null;
  private probed = false;
  private probeFn: () => ExpoSpeechRecognitionLike | null;
  private subs: Array<{ remove: () => void }> = [];
  private currentCallbacks: STTCallbacks | null = null;
  private lastPartial = '';
  private settled = false;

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

  public async getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
    const mod = this.loadNativeModule();
    if (!mod) return 'denied';
    try {
      const res = await mod.getPermissionsAsync?.();
      if (!res) return 'undetermined';
      return res.granted ? 'granted' : res.status === 'denied' ? 'denied' : 'undetermined';
    } catch {
      return 'undetermined';
    }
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
        'Native Android speech recognition requires an Android development build in this runtime.',
        'UNAVAILABLE',
      );
      return;
    }

    this.clearListeners();
    this.currentCallbacks = callbacks;
    this.lastPartial = '';
    this.settled = false;

    try {
      this.subs.push(
        mod.addListener('start', () => {
          callbacks.onListeningStart?.();
        }),
      );

      this.subs.push(
        mod.addListener('speechstart', () => {
          callbacks.onSpeechDetected?.();
        }),
      );

      this.subs.push(
        mod.addListener('volumechange', (event: unknown) => {
          const val = (event as { value?: number })?.value;
          if (typeof val === 'number') {
            const norm = Math.max(0, Math.min(1, (val + 2) / 12));
            callbacks.onVolumeChange?.(norm);
          }
        }),
      );

      this.subs.push(
        mod.addListener('result', (event: unknown) => {
          if (this.settled) return;
          const e = event as { isFinal?: boolean; results?: Array<{ transcript?: string }> };
          const transcript = e.results?.[0]?.transcript?.trim() ?? '';
          if (!transcript) return;
          this.lastPartial = transcript;
          if (e.isFinal) {
            this.settled = true;
            this.clearListeners();
            callbacks.onFinalResult(transcript);
          } else {
            callbacks.onSpeechDetected?.();
            callbacks.onPartialResult?.(transcript);
          }
        }),
      );

      this.subs.push(
        mod.addListener('error', (event: unknown) => {
          if (this.settled) return;
          const e = event as { error?: string; message?: string };
          if ((e.error === 'no-speech' || e.error === 'speech-timeout') && this.lastPartial.trim()) {
            this.settled = true;
            const text = this.lastPartial.trim();
            this.clearListeners();
            callbacks.onFinalResult(text);
            return;
          }
          this.settled = true;
          this.clearListeners();
          const code =
            e.error === 'not-allowed' || e.error === 'service-not-allowed'
              ? 'PERMISSION_DENIED'
              : e.error === 'network'
                ? 'NETWORK_ERROR'
                : 'NO_SPEECH';
          callbacks.onError(
            e.message ?? 'I did not hear that clearly. Would you like to try again?',
            code,
          );
        }),
      );

      this.subs.push(
        mod.addListener('end', () => {
          if (this.settled) return;
          this.settled = true;
          const fallbackPartial = this.lastPartial.trim();
          this.clearListeners();
          if (fallbackPartial) {
            callbacks.onFinalResult(fallbackPartial);
          } else {
            callbacks.onError('I didn\'t hear anything. Would you like to try again?', 'NO_SPEECH');
          }
        }),
      );

      mod.start({
        lang: LANGUAGE_REGISTRY[language].sttLocale,
        interimResults: true,
        continuous: false,
      });
    } catch (err) {
      this.settled = true;
      this.clearListeners();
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
    this.settled = true;
    this.currentCallbacks = null;
    this.lastPartial = '';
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

export interface ExpoAudioSTTConfig {
  transcribeEndpointUrl: string;
  getAccessToken: () => Promise<string | null>;
  getOnboardingToken?: () => Promise<string | null>;
  apiKey?: string;
}

/**
 * Expo Go-compatible Audio Recording + Supabase/Gemini Cloud Transcription STT Provider.
 * Records real hardware microphone audio via `expo-audio`, streams live amplitude metering,
 * detects end-of-speech silence cleanly, and sends transient base64 `.m4a` to `stt-transcribe`.
 */
export class ExpoAudioRecordingSTTProvider implements STTProvider {
  public readonly id = 'expo-audio-stt-transcribe';
  public readonly mode = 'audio_recording' as const;
  private config: ExpoAudioSTTConfig;
  private recorder: ExpoAudioRecorderLike | null = null;
  private meterTimer: ReturnType<typeof setInterval> | undefined;
  private activeCallbacks: STTCallbacks | null = null;
  private activeLanguage: SupportedPrototypeLanguage = 'en-NG';
  private activePurpose: 'standard' | 'onboarding' = 'standard';
  private activeSession = 0;
  private stopping = false;
  private speechDetectedAtMs = 0;
  private lastVoiceActivityMs = 0;
  private startedAtMs = 0;

  constructor(config: ExpoAudioSTTConfig) {
    this.config = config;
  }

  public async isAvailable(): Promise<boolean> {
    return Boolean(loadOptionalExpoAudio());
  }

  public async getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
    const audio = loadOptionalExpoAudio();
    if (!audio?.getRecordingPermissionsAsync) return 'undetermined';
    try {
      const res = await audio.getRecordingPermissionsAsync();
      return res.granted ? 'granted' : res.status === 'denied' ? 'denied' : 'undetermined';
    } catch {
      return 'undetermined';
    }
  }

  public async requestPermission(): Promise<boolean> {
    const audio = loadOptionalExpoAudio();
    if (!audio) return false;
    try {
      const res = await audio.requestRecordingPermissionsAsync();
      return Boolean(res?.granted);
    } catch {
      return false;
    }
  }

  public async prewarm(): Promise<void> {
    const audio = loadOptionalExpoAudio();
    if (!audio?.setAudioModeAsync) return;
    try {
      await audio.setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
    } catch {
      // Ignore prewarm failures cleanly
    }
  }

  public async startListening(
    language: SupportedPrototypeLanguage,
    callbacks: STTCallbacks,
    options?: STTListenOptions,
  ): Promise<void> {
    const audio = loadOptionalExpoAudio();
    if (!audio) {
      callbacks.onError('Audio recording module is unavailable on this device.', 'UNAVAILABLE');
      return;
    }

    await this.cleanupRecorder();
    const session = ++this.activeSession;
    this.activeCallbacks = callbacks;
    this.activeLanguage = language;
    this.activePurpose = options?.purpose ?? 'standard';
    this.stopping = false;
    this.speechDetectedAtMs = 0;
    this.lastVoiceActivityMs = 0;

    try {
      if (audio.setAudioModeAsync) {
        await audio.setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
      }
      if (session !== this.activeSession) return;

      const recorder = new audio.AudioModule.AudioRecorder({
        extension: '.m4a',
        sampleRate: 16000,
        numberOfChannels: 1,
        bitRate: 64000,
        isMeteringEnabled: true,
        android: {
          extension: '.m4a',
          outputFormat: 'mpeg4',
          audioEncoder: 'aac',
        },
        ios: {
          extension: '.m4a',
          audioQuality: 64,
        },
        web: {
          mimeType: 'audio/webm',
          bitsPerSecond: 64000,
        },
      });

      await recorder.prepareToRecordAsync();
      if (session !== this.activeSession) return;

      this.recorder = recorder;
      this.startedAtMs = Date.now();
      recorder.record();
      if (options?.playCue !== false) {
        void playListeningCueSound();
      }
      callbacks.onListeningStart?.();

      this.meterTimer = setInterval(() => {
        if (session !== this.activeSession || this.stopping || !this.recorder) return;
        try {
          const st = this.recorder.getStatus();
          const db = typeof st.metering === 'number' ? st.metering : -55;
          const level = Math.max(0, Math.min(1, (db + 60) / 55));
          callbacks.onVolumeChange?.(level);

          const now = Date.now();
          if (db > -40) {
            if (!this.speechDetectedAtMs) {
              this.speechDetectedAtMs = now;
              callbacks.onSpeechDetected?.();
            }
            this.lastVoiceActivityMs = now;
          }

          const elapsed = now - this.startedAtMs;
          // Auto-stop after 1.8s silence following speech, or 8s total silence, or 18s max capture
          if (this.speechDetectedAtMs && now - this.lastVoiceActivityMs >= 1800 && elapsed >= 1200) {
            void this.stopListening();
          } else if (!this.speechDetectedAtMs && elapsed >= 8000) {
            void this.cancelWithNoSpeech(session);
          } else if (elapsed >= 18000) {
            void this.stopListening();
          }
        } catch {
          // Ignore transient status polling glitches
        }
      }, 100);
    } catch (err) {
      await this.cleanupRecorder();
      callbacks.onError(
        err instanceof Error ? err.message : 'Microphone capture could not be started.',
        'UNAVAILABLE',
      );
    }
  }

  private async cancelWithNoSpeech(session: number): Promise<void> {
    if (session !== this.activeSession || this.stopping) return;
    const cb = this.activeCallbacks;
    await this.cleanupRecorder();
    cb?.onError('I didn\'t hear anything. Would you like to try again?', 'NO_SPEECH');
  }

  public async stopListening(): Promise<void> {
    const session = this.activeSession;
    const cb = this.activeCallbacks;
    const recorder = this.recorder;
    if (!recorder || this.stopping) return;

    this.stopping = true;
    this.clearMeterTimer();
    const durationMs = Date.now() - this.startedAtMs;

    try {
      await recorder.stop();
      const audio = loadOptionalExpoAudio();
      if (audio?.setAudioModeAsync) {
        await audio.setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
      }
      const uri = recorder.uri;
      this.recorder = null;
      this.activeCallbacks = null;

      if (session !== this.activeSession) return;
      if (!uri || durationMs < 250) {
        cb?.onError('I didn\'t hear anything. Would you like to try again?', 'NO_SPEECH');
        return;
      }

      if (!this.config.transcribeEndpointUrl) {
        cb?.onError('Cloud speech transcription endpoint is not configured.', 'UNAVAILABLE');
        return;
      }

      const token = await this.config.getAccessToken();
      let onboardingToken: string | null = null;
      let requestPurpose: 'standard' | 'onboarding' = this.activePurpose;

      if (!token) {
        onboardingToken = (await this.config.getOnboardingToken?.()) ?? null;
        if (!onboardingToken) {
          cb?.onError(
            'Sign in to your FinSight cloud account to transcribe microphone audio in Expo Go, or type your request below.',
            'AUTH_REQUIRED',
          );
          return;
        }
        requestPurpose = 'onboarding';
      }

      cb?.onTranscribing?.();
      const base64Audio = await readAudioUriAsBase64(uri);
      if (!base64Audio) {
        cb?.onError('Recorded audio could not be read. Please try again.', 'UNAVAILABLE');
        return;
      }

      const controller = new AbortController();
      const reqTimer = setTimeout(() => controller.abort(), 14_000);
      const mimeType = uri.endsWith('.webm') ? 'audio/webm' : uri.endsWith('.3gp') ? 'audio/3gpp' : 'audio/m4a';
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(this.config.apiKey ? { apikey: this.config.apiKey } : {}),
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      } else if (onboardingToken) {
        headers['x-finsight-onboarding-token'] = onboardingToken;
      }

      const resp = await fetch(this.config.transcribeEndpointUrl, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          audioBase64: base64Audio,
          mimeType,
          language: this.activeLanguage,
          purpose: requestPurpose,
        }),
      });
      clearTimeout(reqTimer);

      if (session !== this.activeSession) return;

      if (resp.status === 401) {
        cb?.onError('Your cloud session expired. Sign in again or type your request.', 'AUTH_REQUIRED');
        return;
      }
      if (!resp.ok) {
        cb?.onError(
          'Speech transcription service returned an error. Please try again or type your request.',
          'NETWORK_ERROR',
        );
        return;
      }

      const payload = (await resp.json()) as { transcript?: string };
      const transcript = (payload.transcript ?? '').trim();
      if (!transcript) {
        cb?.onError('I didn\'t hear anything clearly. Would you like to try again?', 'NO_SPEECH');
        return;
      }

      cb?.onFinalResult(transcript);
    } catch (err) {
      if (session !== this.activeSession) return;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      cb?.onError(
        isAbort
          ? 'Speech transcription timed out. Check your internet connection and try again.'
          : 'Your internet connection appears to be unavailable. You can still use supported offline features.',
        'NETWORK_ERROR',
      );
    } finally {
      this.stopping = false;
    }
  }

  public async abort(): Promise<void> {
    this.activeSession += 1;
    this.stopping = false;
    this.activeCallbacks = null;
    await this.cleanupRecorder();
  }

  private clearMeterTimer(): void {
    if (this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = undefined;
    }
  }

  private async cleanupRecorder(): Promise<void> {
    this.clearMeterTimer();
    const rec = this.recorder;
    this.recorder = null;
    if (rec) {
      try {
        await rec.stop();
      } catch {
        // Ignore stop error on aborted recorder
      }
      try {
        const audio = loadOptionalExpoAudio();
        if (audio?.setAudioModeAsync) {
          await audio.setAudioModeAsync({
            allowsRecording: false,
            playsInSilentMode: true,
          });
        }
      } catch {
        // Ignore
      }
    }
  }
}

async function readAudioUriAsBase64(uri: string): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('expo-file-system') as {
      File?: new (u: string) => { arrayBuffer: () => Promise<ArrayBuffer> };
    };
    if (fs?.File) {
      const f = new fs.File(uri);
      const ab = await f.arrayBuffer();
      return arrayBufferToBase64(ab);
    }
  } catch {
    // Fallback to fetch().arrayBuffer() on web or blob URIs
  }
  try {
    const resp = await fetch(uri);
    const ab = await resp.arrayBuffer();
    return arrayBufferToBase64(ab);
  } catch {
    return null;
  }
}

/**
 * Runtime-selecting STT Provider:
 * 1. Uses native Android/iOS `ExpoSpeechRecognition` when compiled (Android Dev Build / APK).
 * 2. Automatically uses `ExpoAudioRecordingSTTProvider` (`expo-audio` -> `stt-transcribe`) inside Expo Go!
 */
export class AdaptiveSpeechRecognitionProvider implements STTProvider {
  public id = 'adaptive-speech-provider';
  public mode: 'native_streaming' | 'audio_recording' | 'unavailable' = 'unavailable';
  private nativeProvider: NativeSpeechRecognitionProvider;
  private audioFallbackProvider: ExpoAudioRecordingSTTProvider | null;
  private activeProvider: STTProvider | null = null;
  private resolved = false;

  constructor(params?: {
    nativeProvider?: NativeSpeechRecognitionProvider;
    audioFallbackConfig?: ExpoAudioSTTConfig;
  }) {
    this.nativeProvider = params?.nativeProvider ?? new NativeSpeechRecognitionProvider();
    this.audioFallbackProvider = params?.audioFallbackConfig
      ? new ExpoAudioRecordingSTTProvider(params.audioFallbackConfig)
      : null;
  }

  private async resolveProvider(): Promise<STTProvider | null> {
    if (this.resolved) return this.activeProvider;
    this.resolved = true;
    if (await this.nativeProvider.isAvailable()) {
      this.activeProvider = this.nativeProvider;
      this.id = this.nativeProvider.id;
      this.mode = 'native_streaming';
      return this.activeProvider;
    }
    if (this.audioFallbackProvider && (await this.audioFallbackProvider.isAvailable())) {
      this.activeProvider = this.audioFallbackProvider;
      this.id = this.audioFallbackProvider.id;
      this.mode = 'audio_recording';
      return this.activeProvider;
    }
    this.activeProvider = null;
    this.id = 'unavailable';
    this.mode = 'unavailable';
    return null;
  }

  public async isAvailable(): Promise<boolean> {
    return Boolean(await this.resolveProvider());
  }

  public async getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
    const p = await this.resolveProvider();
    if (!p?.getPermissionStatus) return 'undetermined';
    return await p.getPermissionStatus();
  }

  public async requestPermission(): Promise<boolean> {
    const p = await this.resolveProvider();
    if (!p) return false;
    return await p.requestPermission();
  }

  public async prewarm(): Promise<void> {
    const p = await this.resolveProvider();
    await p?.prewarm?.();
  }

  public async startListening(
    language: SupportedPrototypeLanguage,
    callbacks: STTCallbacks,
    options?: STTListenOptions,
  ): Promise<void> {
    const p = await this.resolveProvider();
    if (!p) {
      callbacks.onError(
        'Voice recognition is currently unavailable. You can type your request or try again.',
        'UNAVAILABLE',
      );
      return;
    }
    await p.startListening(language, callbacks, options);
  }

  public async stopListening(): Promise<void> {
    await this.activeProvider?.stopListening();
  }

  public async abort(): Promise<void> {
    await this.activeProvider?.abort();
  }
}

export function getPublicFinanceTopic(utterance: string): string | undefined {
  const match =
    /^(?:(?:abeg,? )?(?:what (?:is|does)|wetin be|explain|define) )?(nuban|compound interest|inflation|deposit insurance)(?: mean)?[?.!]*$/i.exec(
      utterance.trim(),
    );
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
        replyText:
          'Use local assistant commands for your account. I can also explain NUBAN, compound interest, inflation, or deposit insurance.',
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
    const timer = setTimeout(() => controller.abort(), 9500);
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
