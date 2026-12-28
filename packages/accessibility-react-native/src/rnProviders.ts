import { getPublicFinanceTopic, isPublicExplanation } from '@finsight/voice-engine';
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
  type STTDiagnosticInfo,
  type STTErrorCode,
  type STTListenOptions,
  type STTProvider,
  type TTSSpeakOptions,
  type TTSProvider,
  type TTSVoiceInfo,
  type TTSVoiceSummary,
} from '@finsight/voice-engine';

export interface ExpoSpeechRecognitionLike {
  isRecognitionAvailable?: () => boolean;
  getDefaultRecognitionService?: () => { packageName?: string };
  getSpeechRecognitionServices?: () => string[];
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  getPermissionsAsync?: () => Promise<{ granted: boolean; status?: string }>;
  start: (opts: {
    lang: string;
    interimResults: boolean;
    continuous?: boolean;
    androidIntentOptions?: Record<string, number>;
    volumeChangeEventOptions?: { enabled: boolean; intervalMillis?: number };
  }) => void;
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
  release?: () => void;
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
let activeCuePlayer: { remove?: () => void; pause?: () => void } | null = null;
let activeCueTimer: ReturnType<typeof setTimeout> | undefined;

function releaseListeningCuePlayer(): void {
  if (activeCueTimer) {
    clearTimeout(activeCueTimer);
    activeCueTimer = undefined;
  }
  if (activeCuePlayer) {
    try {
      activeCuePlayer.pause?.();
      activeCuePlayer.remove?.();
    } catch {
      // Ignore cleanup failures
    }
    activeCuePlayer = null;
  }
}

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
    releaseListeningCuePlayer();
    const audio = loadOptionalExpoAudio();
    if (!audio?.createAudioPlayer) return;
    cachedListeningCueUri ??= buildListeningCueDataUri();
    const player = audio.createAudioPlayer({ uri: cachedListeningCueUri });
    activeCuePlayer = player as { remove?: () => void; pause?: () => void };
    player.volume = 0.65;
    player.play();
    activeCueTimer = setTimeout(() => {
      if (activeCuePlayer === player) {
        releaseListeningCuePlayer();
      } else {
        try {
          player.remove?.();
        } catch {
          // Ignore cleanup failures
        }
      }
    }, 350);
    if (typeof (activeCueTimer as { unref?: () => void }).unref === 'function') {
      (activeCueTimer as { unref: () => void }).unref();
    }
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
  private speechGeneration = 0;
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

  private notifyPlaybackDone(expectedGen?: number): void {
    if (expectedGen !== undefined && expectedGen !== this.speechGeneration) {
      return;
    }
    this.speakingFlag = false;
    for (const cb of this.playbackListeners) {
      cb();
    }
  }

  public async waitForIdle(timeoutMs = 15_000): Promise<void> {
    const generation = this.speechGeneration;
    if (!(await this.isSpeaking()) || generation !== this.speechGeneration) return;
    await new Promise<void>((resolve) => {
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
        if (generation === this.speechGeneration) void this.stop().finally(done);
        else done();
      }, timeoutMs);
      void this.isSpeaking().then(active => {
        if (!active || generation !== this.speechGeneration) done();
      });
      if (typeof (timer as { unref?: () => void }).unref === 'function') {
        (timer as { unref: () => void }).unref();
      }
    });
    // Allow Android AudioManager a brief settle window after Speech stops speaking
    await new Promise((r) => setTimeout(r, 120));
  }

  public async speak(text: string, options?: TTSSpeakOptions): Promise<void> {
    await this.stop();
    const gen = ++this.speechGeneration;
    const audio = loadOptionalExpoAudio();
    if (audio?.setAudioModeAsync) {
      try {
        await Promise.race([
          audio.setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }),
          new Promise<void>((r) => setTimeout(r, 80)),
        ]);
      } catch {
        // Ignore audio mode handoff failure
      }
    }
    if (gen !== this.speechGeneration) return;
    const voices = await this.getAvailableVoices();
    const chosenVoice = this.pickBestVoice(voices, options?.voiceId);
    const targetLocale =
      chosenVoice?.language || (options?.language === 'pcm-NG' ? 'en-NG' : (options?.language ?? 'en-NG'));
    if (gen !== this.speechGeneration) return;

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
            if (gen !== this.speechGeneration) return;
            options?.onStart?.();
            clearTimeout(safetyTimer);
            settleStart();
          },
          onDone: () => {
            clearTimeout(safetyTimer);
            settleStart();
            if (gen !== this.speechGeneration) return;
            options?.onDone?.();
            this.notifyPlaybackDone(gen);
          },
          onStopped: () => {
            clearTimeout(safetyTimer);
            settleStart();
            if (gen !== this.speechGeneration) return;
            options?.onStopped?.();
            this.notifyPlaybackDone(gen);
          },
          onError: (err) => {
            clearTimeout(safetyTimer);
            settleStart();
            if (gen !== this.speechGeneration) return;
            options?.onError?.(err);
            this.notifyPlaybackDone(gen);
          },
        });
      } catch {
        clearTimeout(safetyTimer);
        this.notifyPlaybackDone(gen);
        settleStart();
      }
    });
  }

  public async stop(): Promise<void> {
    const generation = ++this.speechGeneration;
    try {
      await Speech.stop();
    } catch {
      // Speech may be unavailable in the web preview.
    } finally {
      this.notifyPlaybackDone(generation);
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
  private noSpeechTimer: ReturnType<typeof setTimeout> | undefined;
  private postSpeechStallTimer: ReturnType<typeof setTimeout> | undefined;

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

  public async getDiagnosticInfo(): Promise<STTDiagnosticInfo> {
    const mod = this.loadNativeModule();
    if (!mod) {
      return {
        nativeAvailable: false,
        defaultService: 'none',
        services: [],
        selectedProviderId: this.id,
        mode: this.mode,
      };
    }
    let defaultService = 'unknown';
    let services: string[] = [];
    try {
      defaultService = mod.getDefaultRecognitionService?.()?.packageName || 'system-default';
    } catch {
      defaultService = 'unknown';
    }
    try {
      services = mod.getSpeechRecognitionServices?.() ?? [];
    } catch {
      services = [];
    }
    return {
      nativeAvailable: true,
      defaultService,
      services,
      selectedProviderId: this.id,
      mode: this.mode,
    };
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

  public async startListening(
    language: SupportedPrototypeLanguage,
    callbacks: STTCallbacks,
    options?: STTListenOptions,
  ): Promise<void> {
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
    let readyFired = false;
    let speechDetected = false;
    let hasPartialText = false;

    const resetPostSpeechTimer = (ms = 6500) => {
      if (this.postSpeechStallTimer) clearTimeout(this.postSpeechStallTimer);
      this.postSpeechStallTimer = setTimeout(() => {
        if (this.currentCallbacks !== callbacks || this.settled) return;
        const partial = this.lastPartial.trim();
        this.settled = true;
        this.clearListeners();
        try {
          mod.stop?.();
          mod.abort?.();
        } catch {
          // Ignore native cleanup errors on stall recovery
        }
        if (partial) {
          callbacks.onError('Speech stopped before completion. Please repeat.', 'NO_SPEECH');
        } else {
          callbacks.onError(
            'Native recognition stalled after hearing audio. Switching or retrying cleanly.',
            hasPartialText ? 'NO_SPEECH' : 'STARTUP_FAILED',
          );
        }
      }, ms);
      if (typeof (this.postSpeechStallTimer as { unref?: () => void }).unref === 'function') {
        (this.postSpeechStallTimer as { unref: () => void }).unref();
      }
    };

    const armNoSpeechTimer = () => {
      if (this.noSpeechTimer) clearTimeout(this.noSpeechTimer);
      this.noSpeechTimer = setTimeout(() => {
        if (this.currentCallbacks !== callbacks || this.settled || speechDetected) return;
        this.settled = true;
        this.clearListeners();
        try {
          mod.abort?.();
        } catch {
          // Ignore cleanup errors
        }
        callbacks.onError('I did not hear anything clearly. Tap to try again.', 'NO_SPEECH');
      }, 8500);
      if (typeof (this.noSpeechTimer as { unref?: () => void }).unref === 'function') {
        (this.noSpeechTimer as { unref: () => void }).unref();
      }
    };

    const confirmReady = () => {
      if (this.currentCallbacks !== callbacks || this.settled || readyFired) return;
      readyFired = true;
      armNoSpeechTimer();
      callbacks.onListeningStart?.();
    };

    try {
      this.subs.push(
        mod.addListener('start', () => {
          confirmReady();
        }),
      );

      this.subs.push(
        mod.addListener('audiostart', () => {
          confirmReady();
        }),
      );

      this.subs.push(
        mod.addListener('speechstart', () => {
          if (this.currentCallbacks !== callbacks || this.settled) return;
          confirmReady();
          speechDetected = true;
          if (this.noSpeechTimer) {
            clearTimeout(this.noSpeechTimer);
            this.noSpeechTimer = undefined;
          }
          resetPostSpeechTimer(6500);
          callbacks.onSpeechDetected?.();
        }),
      );

      this.subs.push(
        mod.addListener('volumechange', (event: unknown) => {
          if (this.currentCallbacks !== callbacks || this.settled) return;
          const val = (event as { value?: number })?.value;
          if (typeof val === 'number') {
            const norm = Math.max(0, Math.min(1, (val + 2) / 12));
            callbacks.onVolumeChange?.(norm);
          }
        }),
      );

      this.subs.push(
        mod.addListener('result', (event: unknown) => {
          if (this.currentCallbacks !== callbacks || this.settled) return;
          const e = event as { isFinal?: boolean; results?: Array<{ transcript?: string }> };
          const transcript = e.results?.[0]?.transcript?.trim() ?? '';
          if (!transcript) return;
          this.lastPartial = transcript;
          hasPartialText = true;
          speechDetected = true;
          if (this.noSpeechTimer) {
            clearTimeout(this.noSpeechTimer);
            this.noSpeechTimer = undefined;
          }
          if (e.isFinal) {
            this.settled = true;
            this.clearListeners();
            callbacks.onFinalResult(transcript);
          } else {
            confirmReady();
            resetPostSpeechTimer((options?.silenceMs ?? 3600) + 2000);
            callbacks.onSpeechDetected?.();
            callbacks.onPartialResult?.(transcript);
          }
        }),
      );

      this.subs.push(
        mod.addListener('error', (event: unknown) => {
          if (this.currentCallbacks !== callbacks || this.settled) return;
          const e = event as { error?: string; message?: string; code?: number };
          if ((e.error === 'no-speech' || e.error === 'speech-timeout') && this.lastPartial.trim()) {
            this.settled = true;
            this.clearListeners();
            callbacks.onError('Speech timed out. Please repeat.', 'NO_SPEECH');
            return;
          }
          this.settled = true;
          this.clearListeners();
          const errName = (e.error ?? '').toLowerCase();
          const code: STTErrorCode =
            errName === 'not-allowed'
              ? 'PERMISSION_DENIED'
              : errName === 'network'
                ? 'NETWORK_ERROR'
                : errName === 'service-not-allowed' ||
                    errName === 'language-not-supported' ||
                    errName === 'audio-capture' ||
                    errName === 'client' ||
                    errName === 'busy' ||
                    !readyFired
                  ? 'STARTUP_FAILED'
                  : 'NO_SPEECH';
          callbacks.onError(
            e.message ?? `Native speech error (${e.error ?? 'unknown'}).`,
            code,
          );
        }),
      );

      this.subs.push(
        mod.addListener('end', () => {
          if (this.currentCallbacks !== callbacks || this.settled) return;
          this.settled = true;
          const fallbackPartial = this.lastPartial.trim();
          this.clearListeners();
          if (fallbackPartial) {
            if (/\b(?:send|transfer|pay|give|to|via|using)\b|\d/i.test(fallbackPartial)) {
              callbacks.onError('Speech ended early. Please repeat.', 'NO_SPEECH');
            } else callbacks.onFinalResult(fallbackPartial);
          } else {
            callbacks.onError(
              readyFired
                ? 'I did not hear anything clearly. Tap to try again.'
                : 'Native recognition ended before audio capture started.',
              readyFired ? 'NO_SPEECH' : 'STARTUP_FAILED',
            );
          }
        }),
      );

      mod.start({
        lang: LANGUAGE_REGISTRY[language].sttLocale,
        interimResults: true,
        continuous: false,
        androidIntentOptions: {
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: options?.silenceMs ?? 3600,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: (options?.silenceMs ?? 3600) - 400,
        },
        volumeChangeEventOptions: { enabled: true, intervalMillis: 120 },
      });
    } catch (err) {
      this.settled = true;
      this.clearListeners();
      callbacks.onError(
        err instanceof Error ? err.message : 'Unable to start speech recognition.',
        'STARTUP_FAILED',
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
    if (this.noSpeechTimer) {
      clearTimeout(this.noSpeechTimer);
      this.noSpeechTimer = undefined;
    }
    if (this.postSpeechStallTimer) {
      clearTimeout(this.postSpeechStallTimer);
      this.postSpeechStallTimer = undefined;
    }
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
  private activeDiagnosticCb?: STTListenOptions['onDiagnostic'];
  private activeSession = 0;
  private stopping = false;
  private speechDetectedAtMs = 0;
  private lastVoiceActivityMs = 0;
  private startedAtMs = 0;
  private speechStreakCount = 0;
  private baselineSamples: number[] = [];
  private noiseFloorDb = -52;
  private peakSpeechDb = -60;
  private meterSampleCount = 0;
  private activeMeterSamples = 0;
  private pendingRequest?: AbortController;
  private opChain: Promise<unknown> = Promise.resolve();

  constructor(config: ExpoAudioSTTConfig) {
    this.config = config;
  }

  private enqueueHardwareOp<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.opChain.then(fn, fn);
    this.opChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async prepareAndStartRecorder(audio: ExpoAudioLike, expectedSession: number): Promise<ExpoAudioRecorderLike> {
    const createAndStart = async (): Promise<ExpoAudioRecorderLike> => {
      if (audio.setAudioModeAsync) {
        await audio.setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        if (Platform.OS === 'android') {
          await new Promise((r) => setTimeout(r, 120));
        }
      }
      if (expectedSession !== this.activeSession) {
        throw new Error('Recording cancelled while acquiring microphone.');
      }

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

      try {
        await recorder.prepareToRecordAsync();
        if (expectedSession !== this.activeSession) throw new Error('Recording cancelled before start.');
        recorder.record();
        for (let attempt = 0; attempt < 4 && expectedSession === this.activeSession; attempt++) {
          if (recorder.getStatus().isRecording === true) return recorder;
          await new Promise((r) => setTimeout(r, 90));
        }
        throw new Error('Audio recorder did not start capturing sound.');
      } catch (error) {
        await discardRecording(recorder);
        throw error;
      }
    };

    try {
      return await createAndStart();
    } catch (firstErr) {
      if (expectedSession !== this.activeSession) throw firstErr;
      // Clean transient Android AudioRecorder contention retry on Turn 2+
      await this.cleanupRecorder();
      await new Promise((r) => setTimeout(r, 180));
      if (expectedSession !== this.activeSession) throw firstErr;
      return await createAndStart();
    }
  }

  public async isAvailable(): Promise<boolean> {
    return Boolean(this.config.transcribeEndpointUrl && loadOptionalExpoAudio());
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

    this.pendingRequest?.abort();
    const session = ++this.activeSession;
    this.activeCallbacks = callbacks;
    this.activeLanguage = language;
    this.activePurpose = options?.purpose ?? 'standard';
    this.activeDiagnosticCb = options?.onDiagnostic;
    this.stopping = false;
    this.speechDetectedAtMs = 0;
    this.lastVoiceActivityMs = 0;
    this.speechStreakCount = 0;
    this.baselineSamples = [];
    this.noiseFloorDb = -52;
    this.peakSpeechDb = -60;
    this.meterSampleCount = 0;
    this.activeMeterSamples = 0;

    if (options?.playCue !== false) {
      void playListeningCueSound();
    }

    try {
      const recorder = await this.enqueueHardwareOp(async () => {
        await this.cleanupRecorder();
        if (session !== this.activeSession) {
          throw new Error('Recording aborted before initialization.');
        }
        return await this.prepareAndStartRecorder(audio, session);
      });

      if (session !== this.activeSession) {
        await discardRecording(recorder);
        return;
      }

      this.recorder = recorder;
      this.startedAtMs = Date.now();

      this.activeDiagnosticCb?.({
        selectedSpeechProvider: this.id,
        actualRecordingActive: true,
        meterSampleCount: 0,
        activeMeterSamples: 0,
        peakAmplitudeDb: -60,
        audioFileBytes: 0,
        nonEmptyAudioVerified: false,
      });
      callbacks.onListeningStart?.();

      this.meterTimer = setInterval(() => {
        if (session !== this.activeSession || this.stopping || !this.recorder) return;
        try {
          const st = this.recorder.getStatus();
          const now = Date.now();
          const elapsed = now - this.startedAtMs;
          if (elapsed > 1500 && st.isRecording === false) {
            this.clearMeterTimer();
            const cb = this.activeCallbacks;
            this.activeCallbacks = null;
            void this.enqueueHardwareOp(() => this.cleanupRecorder()).then(() => {
              cb?.onError('Microphone capture stopped unexpectedly. Please try again.', 'STARTUP_FAILED');
            });
            return;
          }

          this.meterSampleCount += 1;
          const db = typeof st.metering === 'number' ? st.metering : -55;
          if (db > this.peakSpeechDb) {
            this.peakSpeechDb = db;
          }
          const level = Math.max(0, Math.min(1, (db + 60) / 55));
          callbacks.onVolumeChange?.(level);

          // Ignore the initial 220ms before calibrating ambient room noise floor
          if (elapsed > 220 && elapsed <= 620 && this.baselineSamples.length < 4 && db < -28) {
            this.baselineSamples.push(db);
            const avgNoise = this.baselineSamples.reduce((a, b) => a + b, 0) / this.baselineSamples.length;
            this.noiseFloorDb = Math.max(-54, Math.min(-38, avgNoise));
          }

          const baseThresholdDb = Math.max(-40, this.noiseFloorDb + 11);
          const dynamicHoldDb =
            this.speechDetectedAtMs && this.peakSpeechDb > -32
              ? Math.min(-33, Math.max(baseThresholdDb, this.peakSpeechDb - 18))
              : baseThresholdDb;

          if (db > dynamicHoldDb) {
            this.speechStreakCount += 1;
            this.activeMeterSamples += 1;
            if (!this.speechDetectedAtMs && (this.speechStreakCount >= 2 || db > -34)) {
              this.speechDetectedAtMs = now;
              callbacks.onSpeechDetected?.();
            }
            if (this.speechDetectedAtMs || this.speechStreakCount >= 2) {
              this.lastVoiceActivityMs = now;
            }
          } else {
            this.speechStreakCount = 0;
          }

          if (this.meterSampleCount % 4 === 0) {
            this.activeDiagnosticCb?.({
              meterSampleCount: this.meterSampleCount,
              activeMeterSamples: this.activeMeterSamples,
              peakAmplitudeDb: Number(this.peakSpeechDb.toFixed(1)),
            });
          }

          // Allow natural mid-sentence pauses without letting room noise hold capture open endlessly
          if (this.speechDetectedAtMs && now - this.lastVoiceActivityMs >= (options?.silenceMs ?? 3600) && elapsed >= 1100) {
            void this.stopListening();
          } else if (!this.speechDetectedAtMs && elapsed >= 8500) {
            void this.cancelWithNoSpeech(session);
          } else if (
            (this.speechDetectedAtMs && now - this.speechDetectedAtMs >= 18_000) ||
            elapsed >= 22_000
          ) {
            void this.stopListening();
          }
        } catch {
          // Ignore transient status polling glitches
        }
      }, 100);
      if (typeof (this.meterTimer as { unref?: () => void }).unref === 'function') {
        (this.meterTimer as { unref: () => void }).unref();
      }
    } catch (err) {
      if (session !== this.activeSession) return;
      await this.enqueueHardwareOp(() => this.cleanupRecorder());
      callbacks.onError(
        err instanceof Error ? err.message : 'Microphone capture could not be started.',
        'STARTUP_FAILED',
      );
    }
  }

  private async cancelWithNoSpeech(session: number): Promise<void> {
    if (session !== this.activeSession || this.stopping) return;
    const cb = this.activeCallbacks;
    this.activeCallbacks = null;
    await this.enqueueHardwareOp(() => this.cleanupRecorder());
    cb?.onError('I didn\'t hear anything. Would you like to try again?', 'NO_SPEECH');
  }

  public async stopListening(): Promise<void> {
    if (this.stopping || !this.recorder) return;
    this.stopping = true;
    this.activeCallbacks?.onTranscribing?.();
    const stoppingSession = this.activeSession;

    const captured = await this.enqueueHardwareOp(async () => {
      if (stoppingSession !== this.activeSession) return null;
      this.clearMeterTimer();
      const session = this.activeSession;
      const cb = this.activeCallbacks;
      const recorder = this.recorder;
      const durationMs = this.startedAtMs ? Date.now() - this.startedAtMs : 0;
      this.recorder = null;
      this.activeCallbacks = null;

      if (!recorder) {
        return { session, cb, uri: null as string | null, durationMs };
      }

      try {
        await recorder.stop();
      } catch {
        // Ignore recorder stop exceptions cleanly
      }
      const uri = recorder.uri;
      try {
        recorder.release?.();
      } catch {
        // Ignore recorder release failures cleanly
      }
      const audio = loadOptionalExpoAudio();
      if (audio?.setAudioModeAsync) {
        try {
          await audio.setAudioModeAsync({
            allowsRecording: false,
            playsInSilentMode: true,
          });
        } catch {
          // Ignore audio mode reset failures
        }
      }
      return { session, cb, uri, durationMs };
    });

    if (!captured) return;
    const { session, cb, uri, durationMs } = captured;
    if (session === this.activeSession) this.stopping = false;
    let reqTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!cb || session !== this.activeSession) return;
      if (!uri || durationMs < 250) {
        cb.onError('I didn\'t hear anything. Would you like to try again?', 'NO_SPEECH');
        return;
      }

      if (!this.config.transcribeEndpointUrl) {
        cb.onError('Cloud speech transcription endpoint is not configured.', 'UNAVAILABLE');
        return;
      }

      const token = await this.config.getAccessToken();
      if (session !== this.activeSession) return;
      let onboardingToken: string | null = null;
      let requestPurpose: 'standard' | 'onboarding' = this.activePurpose;

      if (!token) {
        this.activeDiagnosticCb?.({ onboardingTokenStatus: 'requesting' });
        onboardingToken = (await this.config.getOnboardingToken?.()) ?? null;
        if (session !== this.activeSession) return;
        if (!onboardingToken) {
          this.activeDiagnosticCb?.({ onboardingTokenStatus: 'failed (missing or HTTP error)' });
          cb.onError(
            'Could not obtain an onboarding speech token. Check internet connection or type below.',
            'AUTH_REQUIRED',
          );
          return;
        }
        this.activeDiagnosticCb?.({ onboardingTokenStatus: 'granted' });
        requestPurpose = 'onboarding';
      } else {
        this.activeDiagnosticCb?.({ onboardingTokenStatus: 'authenticated_session' });
      }

      if (session !== this.activeSession) return;
      this.activeDiagnosticCb?.({ transcriptionRequestStatus: 'reading_audio' });
      const audioPayload = await readAudioUriAsBase64WithSize(uri);
      if (session !== this.activeSession) return;
      if (!audioPayload || !audioPayload.base64) {
        this.activeDiagnosticCb?.({
          transcriptionRequestStatus: 'failed (unreadable file)',
          audioFileBytes: 0,
          nonEmptyAudioVerified: false,
        });
        cb.onError('Recorded audio could not be read. Please try again.', 'UNAVAILABLE');
        return;
      }
      const base64Audio = audioPayload.base64;
      const nonEmptyVerified = audioPayload.byteLength > 256 && (this.meterSampleCount > 0 || durationMs >= 300);
      this.activeDiagnosticCb?.({
        meterSampleCount: this.meterSampleCount,
        activeMeterSamples: this.activeMeterSamples,
        peakAmplitudeDb: Number(this.peakSpeechDb.toFixed(1)),
        audioFileBytes: audioPayload.byteLength,
        nonEmptyAudioVerified: nonEmptyVerified,
      });

      const controller = new AbortController();
      this.pendingRequest = controller;
      reqTimer = setTimeout(() => controller.abort(), 16_000);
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

      this.activeDiagnosticCb?.({ transcriptionRequestStatus: `sending (${mimeType})` });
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


      if (session !== this.activeSession) return;

      if (resp.status === 401) {
        this.activeDiagnosticCb?.({ transcriptionRequestStatus: 'failed (HTTP 401)' });
        cb.onError('Your cloud session or onboarding token expired. Tap Retry or type your request.', 'AUTH_REQUIRED');
        return;
      }
      if (!resp.ok) {
        this.activeDiagnosticCb?.({ transcriptionRequestStatus: `failed (HTTP ${resp.status})` });
        cb.onError(
          `Speech transcription service returned HTTP ${resp.status}. Please try again or type your request.`,
          'NETWORK_ERROR',
        );
        return;
      }

      const payload = (await resp.json()) as { transcript?: string };
      if (session !== this.activeSession) return;
      const transcript = typeof payload.transcript === 'string' ? payload.transcript.trim() : '';
      if (!transcript || transcript === 'NO_AUDIBLE_SPEECH') {
        this.activeDiagnosticCb?.({ transcriptionRequestStatus: 'completed (no audible speech)' });
        cb.onError('I did not hear anything clearly. Tap to try again.', 'NO_SPEECH');
        return;
      }

      this.activeDiagnosticCb?.({
        transcriptionRequestStatus: 'succeeded (HTTP 200)',
        transcriptionResultSnippet: 'Speech received',
      });
      cb.onFinalResult(transcript);
    } catch (err) {
      if (!cb || session !== this.activeSession) return;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      cb.onError(
        isAbort
          ? 'Speech transcription timed out. Check your internet connection and try again.'
          : 'Your internet connection appears to be unavailable. You can still use supported offline features.',
        'NETWORK_ERROR',
      );
    } finally {
      if (reqTimer) clearTimeout(reqTimer);
      if (session === this.activeSession) this.pendingRequest = undefined;
      deleteCapture(uri);
    }
  }

  public async abort(): Promise<void> {
    this.activeSession += 1;
    this.pendingRequest?.abort();
    this.pendingRequest = undefined;
    this.stopping = false;
    this.activeCallbacks = null;
    releaseListeningCuePlayer();
    await this.enqueueHardwareOp(() => this.cleanupRecorder());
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
      await discardRecording(rec);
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

function deleteCapture(uri?: string | null): void {
  if (!uri) return;
  try {
    if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
    if (uri.startsWith('file:')) {
      const { File } = require('expo-file-system') as { File: new (path: string) => { delete: () => void } };
      new File(uri).delete();
    }
  } catch {
    // Best effort if the OS already removed the recording from cache.
  }
}

async function discardRecording(recorder: ExpoAudioRecorderLike): Promise<void> {
  try { await recorder.stop(); } catch { /* may not have started */ }
  try { deleteCapture(recorder.uri); } catch { /* unavailable after failed prepare */ }
  try { recorder.release?.(); } catch { /* already released */ }
}

async function readAudioUriAsBase64WithSize(uri: string): Promise<{ base64: string; byteLength: number } | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('expo-file-system') as {
      File?: new (u: string) => { arrayBuffer: () => Promise<ArrayBuffer> };
    };
    if (fs?.File) {
      const f = new fs.File(uri);
      const ab = await f.arrayBuffer();
      return { base64: arrayBufferToBase64(ab), byteLength: ab.byteLength };
    }
  } catch {
    // Fallback to fetch().arrayBuffer() on web or blob URIs
  }
  try {
    const resp = await fetch(uri);
    const ab = await resp.arrayBuffer();
    return { base64: arrayBufferToBase64(ab), byteLength: ab.byteLength };
  } catch {
    return null;
  }
}

async function readAudioUriAsBase64(uri: string): Promise<string | null> {
  const res = await readAudioUriAsBase64WithSize(uri);
  return res ? res.base64 : null;
}

/**
 * Runtime-selecting STT Provider with automatic runtime fallback:
 * 1. Uses native Android/iOS `ExpoSpeechRecognition` when compiled & functional.
 * 2. Automatically falls back to `ExpoAudioRecordingSTTProvider` (`expo-audio` -> `stt-transcribe`)
 *    whenever native speech recognition is missing, unavailable, times out during startup, or fails before capture starts.
 */
export class AdaptiveSpeechRecognitionProvider implements STTProvider {
  public id = 'adaptive-speech-provider';
  public mode: 'native_streaming' | 'audio_recording' | 'unavailable' = 'unavailable';
  private nativeProvider: NativeSpeechRecognitionProvider;
  private audioFallbackProvider: ExpoAudioRecordingSTTProvider | null;
  private activeProvider: STTProvider | null = null;
  private captureGeneration = 0;
  private capturing = false;
  private forcedMode: 'auto' | 'native_streaming' | 'audio_recording' = 'auto';
  private startupFallbackTimer: ReturnType<typeof setTimeout> | undefined;
  private startupTimeoutMs: number;

  constructor(params?: {
    nativeProvider?: NativeSpeechRecognitionProvider;
    audioFallbackConfig?: ExpoAudioSTTConfig;
    audioFallbackProvider?: ExpoAudioRecordingSTTProvider;
    startupTimeoutMs?: number;
  }) {
    this.nativeProvider = params?.nativeProvider ?? new NativeSpeechRecognitionProvider();
    this.audioFallbackProvider =
      params?.audioFallbackProvider ??
      (params?.audioFallbackConfig ? new ExpoAudioRecordingSTTProvider(params.audioFallbackConfig) : null);
    this.startupTimeoutMs = params?.startupTimeoutMs ?? 2500;
  }

  public setForcedMode(mode: 'auto' | 'native_streaming' | 'audio_recording'): void {
    this.forcedMode = mode;
    if (!this.capturing) this.activeProvider = null;
  }

  public getForcedMode(): 'auto' | 'native_streaming' | 'audio_recording' {
    return this.forcedMode;
  }

  private async resolveProvider(): Promise<STTProvider | null> {
    // Capability polling during an active fallback must not redirect Stop to the native recognizer.
    if (this.capturing) return this.activeProvider;
    const generation = this.captureGeneration;
    let provider: STTProvider | null = null;
    if (this.forcedMode !== 'audio_recording' && await this.nativeProvider.isAvailable()) {
      provider = this.nativeProvider;
    } else if (this.forcedMode !== 'native_streaming' && await this.audioFallbackProvider?.isAvailable()) {
      provider = this.audioFallbackProvider;
    }
    if (generation !== this.captureGeneration || this.capturing) return this.activeProvider;
    this.activeProvider = provider;
    this.id = provider?.id ?? 'unavailable';
    this.mode = provider === this.nativeProvider ? 'native_streaming' : provider ? 'audio_recording' : 'unavailable';
    return provider;
  }

  public async getDiagnosticInfo(): Promise<STTDiagnosticInfo> {
    const p = await this.resolveProvider();
    const nativeDiag = await this.nativeProvider.getDiagnosticInfo();
    return {
      ...nativeDiag,
      selectedProviderId: p?.id ?? 'none',
      mode: this.mode,
    };
  }

  public async isAvailable(): Promise<boolean> {
    return Boolean(await this.resolveProvider());
  }

  public async getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
    const p = await this.resolveProvider();
    if (!p?.getPermissionStatus) return 'undetermined';
    const st = await p.getPermissionStatus();
    if (st === 'granted') return 'granted';
    if (this.audioFallbackProvider?.getPermissionStatus) {
      const fbSt = await this.audioFallbackProvider.getPermissionStatus();
      if (fbSt === 'granted') return 'granted';
    }
    return st;
  }

  public async requestPermission(): Promise<boolean> {
    const p = await this.resolveProvider();
    if (!p) return false;
    const granted = await p.requestPermission();
    if (granted) return true;
    if (p !== this.audioFallbackProvider && this.audioFallbackProvider) {
      return await this.audioFallbackProvider.requestPermission();
    }
    return false;
  }

  public async prewarm(): Promise<void> {
    const p = await this.resolveProvider();
    await p?.prewarm?.();
    await this.audioFallbackProvider?.prewarm?.();
  }

  private clearStartupTimer(): void {
    if (this.startupFallbackTimer) {
      clearTimeout(this.startupFallbackTimer);
      this.startupFallbackTimer = undefined;
    }
  }

  public async startListening(
    language: SupportedPrototypeLanguage,
    callbacks: STTCallbacks,
    options?: STTListenOptions,
  ): Promise<void> {
    const generation = ++this.captureGeneration;
    this.clearStartupTimer();
    if (this.capturing) {
      this.capturing = false;
      await Promise.all([this.nativeProvider.abort(), this.audioFallbackProvider?.abort()]);
      if (generation !== this.captureGeneration) return;
    }
    const p = await this.resolveProvider();
    if (generation !== this.captureGeneration) return;
    if (!p) {
      callbacks.onError(
        'Voice recognition is currently unavailable. You can type your request or try again.',
        'UNAVAILABLE',
      );
      return;
    }

    this.capturing = true;
    if (p !== this.nativeProvider || !this.audioFallbackProvider || this.forcedMode === 'native_streaming') {
      options?.onDiagnostic?.({ selectedSpeechProvider: p.id, providerFallbackReason: null });
      await p.startListening(language, callbacks, options);
      return;
    }

    // Native provider selected: wrap callbacks so ANY pre-capture startup failure or stall
    // automatically fails over to ExpoAudioRecordingSTTProvider within the SAME voice session!
    let captureConfirmed = false;
    let speechTextReceived = false;
    let handedOffToFallback = false;
    let startupFallback: Promise<void> | undefined;

    const triggerFallback = async (reason: string, forceAfterCapture = false) => {
      if (generation !== this.captureGeneration || handedOffToFallback || (captureConfirmed && !forceAfterCapture) || speechTextReceived) return;
      handedOffToFallback = true;
      this.clearStartupTimer();
      options?.onDiagnostic?.({ recordingStartResult: 'pending', actualRecordingActive: false });
      await this.nativeProvider.abort();
      if (generation !== this.captureGeneration) return;
      const available = await this.audioFallbackProvider?.isAvailable().catch(() => false);
      if (generation !== this.captureGeneration) return;
      if (!this.audioFallbackProvider || !available) {
        callbacks.onError(reason, 'STARTUP_FAILED');
        return;
      }
      this.activeProvider = this.audioFallbackProvider;
      this.id = this.audioFallbackProvider.id;
      this.mode = 'audio_recording';
      options?.onDiagnostic?.({
        selectedSpeechProvider: this.audioFallbackProvider.id,
        providerFallbackReason: reason,
        recordingStartResult: 'pending',
      });
      try {
        await this.audioFallbackProvider.startListening(language, callbacks, options);
      } catch {
        if (generation === this.captureGeneration) callbacks.onError('Audio fallback failed to start.', 'STARTUP_FAILED');
      }
    };

    this.startupFallbackTimer = setTimeout(() => {
      if (!captureConfirmed && !handedOffToFallback) {
        void triggerFallback(`Native recognition did not start within ${this.startupTimeoutMs}ms; switched to audio recording.`);
      }
    }, this.startupTimeoutMs);
    if (typeof (this.startupFallbackTimer as { unref?: () => void }).unref === 'function') {
      (this.startupFallbackTimer as { unref: () => void }).unref();
    }

    options?.onDiagnostic?.({ selectedSpeechProvider: this.nativeProvider.id, providerFallbackReason: null });

    await this.nativeProvider.startListening(
      language,
      {
        onListeningStart: () => {
          if (generation !== this.captureGeneration || handedOffToFallback) return;
          captureConfirmed = true;
          this.clearStartupTimer();
          callbacks.onListeningStart?.();
        },
        onSpeechDetected: () => {
          if (generation !== this.captureGeneration || handedOffToFallback) return;
          captureConfirmed = true;
          this.clearStartupTimer();
          callbacks.onSpeechDetected?.();
        },
        onVolumeChange: (level) => {
          if (generation === this.captureGeneration && !handedOffToFallback) callbacks.onVolumeChange?.(level);
        },
        onTranscribing: () => {
          if (generation === this.captureGeneration && !handedOffToFallback) callbacks.onTranscribing?.();
        },
        onPartialResult: (text) => {
          if (generation !== this.captureGeneration || handedOffToFallback) return;
          captureConfirmed = true;
          speechTextReceived = true;
          this.clearStartupTimer();
          callbacks.onPartialResult?.(text);
        },
        onFinalResult: (text) => {
          if (generation !== this.captureGeneration || handedOffToFallback) return;
          captureConfirmed = true;
          speechTextReceived = true;
          this.clearStartupTimer();
          callbacks.onFinalResult(text);
        },
        onError: (msg, code) => {
          if (generation !== this.captureGeneration || handedOffToFallback) return;
          this.clearStartupTimer();
          const canRecoverViaAudioFallback =
            !speechTextReceived &&
            code !== 'PERMISSION_DENIED' &&
            Boolean(this.audioFallbackProvider) &&
            (!captureConfirmed || code === 'STARTUP_FAILED' || code === 'NETWORK_ERROR' || code === 'UNAVAILABLE');
          if (canRecoverViaAudioFallback) {
            startupFallback = triggerFallback(`Native STT failed (${code ?? 'error'}: ${msg}); switched to audio recording.`, true);
            return;
          }
          callbacks.onError(msg, code);
        },
      },
      options,
    );
    // A synchronous native startup error owns this attempt until fallback has actually started.
    await startupFallback;
  }

  public async stopListening(): Promise<void> {
    this.clearStartupTimer();
    await this.activeProvider?.stopListening();
  }

  public async abort(): Promise<void> {
    this.captureGeneration++;
    this.capturing = false;
    this.clearStartupTimer();
    await Promise.all([this.nativeProvider.abort(), this.audioFallbackProvider?.abort()]);
  }
}

export { getPublicFinanceTopic };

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
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data: unknown = await resp.json();
      if (!data || typeof data !== 'object' || !('toolCalls' in data) ||
          !Array.isArray(data.toolCalls) || data.toolCalls.length !== 0 ||
          !('replyText' in data) || !isPublicExplanation(data.replyText) ||
          !('isFallback' in data) || typeof data.isFallback !== 'boolean') {
        throw new Error('Unexpected public finance response');
      }
      return {
        replyText: data.replyText.trim(), toolCalls: [], isFallback: data.isFallback,
        providerLabel: data.isFallback ? 'Local fallback' : 'Financial education',
        latencyMs: Date.now() - started,
      };
    } catch {
      return {
        replyText: 'AI service could not be reached. Local commands remain available.',
        toolCalls: [],
        isFallback: true,
        providerLabel: 'Scripted Fallback (Network Error)',
        latencyMs: Date.now() - started,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
