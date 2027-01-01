import type {
  BankingAdapter,
  BankingCapability,
  Beneficiary,
  Transaction,
  TransferPreview,
  TransferResult,
} from '@finsight/banking-contracts';
import {
  type AccessibilityPreferences,
  DEFAULT_ACCESSIBILITY_PREFERENCES,
  FinSightError,
  type KoboAmount,
  formatNaira,
  koboToSpokenNaira,
} from '@finsight/shared-types';
import {
  type AIToolCall,
  type AnalyticsProvider,
  AnnouncementCoordinator,
  type HapticsProvider,
  type LLMProvider,
  type STTProvider,
  type TTSProvider,
  type TTSVoiceInfo,
  type TTSVoiceSummary,
  type VoiceRuntimeSnapshot,
  type VoiceState,
  VoiceStateMachine,
  detectNigerianPidgin,
  accountDigits,
  requestsNewRecipient,
  extractAccountNumber,
  extractNigerianBank,
  getPublicFinanceTopic,
  isPublicExplanation,
  parseDeterministicCommand,
  parseSpokenNairaAmount,
} from '@finsight/voice-engine';
import { getFirstLaunchAnnouncement } from './OnboardingGuide.ts';

export const FINSIGHT_SDK_VERSION = '1.1.0-alpha.1';

export interface ScreenContext {
  screenId: string;
  title: string;
  summary: string;
  availableActions: string[];
  nextStepHint?: string;
  validationError?: string;
  requiresAuth?: boolean;
  selectedTransaction?: Transaction;
}

export interface NavigationBridge {
  navigate(screenTarget: string, params?: Record<string, string>): void;
  goBack(): void;
  goHome(): void;
}

export interface FinSightSDKConfig {
  bankingAdapter: BankingAdapter;
  ttsProvider: TTSProvider;
  sttProvider?: STTProvider;
  llmProvider?: LLMProvider;
  hapticsProvider?: HapticsProvider;
  analyticsProvider?: AnalyticsProvider;
  navigation?: NavigationBridge;
  initialPreferences?: Partial<AccessibilityPreferences>;
  screenReaderAnnounceFn?: (text: string) => void;
}

export type FinSightSDKEvent =
  | { type: 'voice_state_changed'; state: VoiceState }
  | { type: 'voice_amplitude_changed'; amplitude: number }
  | { type: 'assistant_reply'; replyText: string; isFallback: boolean; providerLabel: string; latencyMs: number }
  | { type: 'transfer_review_ready'; preview: TransferPreview }
  | { type: 'transfer_auth_requested'; preview: TransferPreview }
  | { type: 'preferences_updated'; preferences: AccessibilityPreferences }
  | { type: 'error'; error: FinSightError };

interface PendingTransferDraft {
  beneficiary?: Beneficiary;
  candidateMatches?: Beneficiary[];
  pendingNewRecipientName?: string;
  accountNumber?: string;
  bankCode?: string;
  bankName?: string;
  amountKobo?: KoboAmount;
  narration?: string;
  preview?: TransferPreview;
  awaitingNewAccountDetails?: boolean;
  accountPrefix?: string;
  confirmOPay?: boolean;
}

export interface AssistantTurnResult {
  transcript?: string;
  replyText: string;
  voiceState: VoiceState;
  isFallback: boolean;
  providerLabel: string;
  latencyMs: number;
  shouldContinueListening: boolean;
  containsSensitiveInfo?: boolean;
  preview?: TransferPreview;
  clarificationOptions?: Beneficiary[];
  transactions?: Transaction[];
}

function nigerianTransactionDateRange(timeframe: 'today' | 'yesterday' | 'week' | 'all' | undefined) {
  if (!timeframe || timeframe === 'all') return {};
  const dayMs = 86_400_000;
  const lagosOffsetMs = 3_600_000;
  const midnight = Math.floor((Date.now() + lagosOffsetMs) / dayMs) * dayMs - lagosOffsetMs;
  const daysAgo = timeframe === 'week' ? 7 : timeframe === 'yesterday' ? 1 : 0;
  const end = timeframe === 'today' ? midnight + dayMs : midnight;
  return { fromIso: new Date(midnight - daysAgo * dayMs).toISOString(), toIso: new Date(end - 1).toISOString() };
}

const FINANCIAL_TERMS: Record<string, string> = {
  'available balance':
    'Available balance is the money you can spend or send right now. Ledger balance includes pending amounts that have not yet cleared.',
  'ledger balance':
    'Ledger balance is your total recorded account balance before pending holds are subtracted.',
  'nuban':
    'NUBAN stands for Nigeria Uniform Bank Account Number, the standard 10-digit account number used across Nigerian banks.',
  'idempotency':
    'Idempotency protects you from accidental double charges if you tap confirm twice or your network drops.',
};

export class FinSightSDK {
  public readonly version = FINSIGHT_SDK_VERSION;
  public readonly banking: BankingAdapter;
  public readonly voiceStateMachine = new VoiceStateMachine();
  public readonly coordinator: AnnouncementCoordinator;

  private preferences: AccessibilityPreferences;
  private stt?: STTProvider;
  private tts?: TTSProvider;
  private llm?: LLMProvider;
  private analytics?: AnalyticsProvider;
  private navigation?: NavigationBridge;
  private screenContext: ScreenContext = {
    screenId: 'home',
    title: 'Home Dashboard',
    summary: 'View your account balance, recent activity, and quick actions.',
    availableActions: ['Check balance', 'Send money', 'Receive money', 'Open transactions', 'Talk to FinSight'],
    nextStepHint: 'You can ask for your balance, say "Send money", or open recent transactions.',
  };
  private listeners = new Set<(event: FinSightSDKEvent) => void>();
  private draft: PendingTransferDraft | null = null;
  private lastCompletedTransfer: TransferResult | null = null;
  private lastReply = '';
  private lastReplyIsSensitive = false;
  private listeningGeneration = 0;
  private disposed = false;
  private conversationActive = false;
  private conversationMuted = false;
  private conversationGeneration = 0;
  private conversationTurnInFlight = false;
  private unfinished?: { generation: number; text: string };
  private conversationFollowUpTimer: ReturnType<typeof setTimeout> | undefined;
  private consecutiveRecoveryErrors = 0;
  private sessionTurnCount = 0;
  private recentTurns: Array<{ role: 'user' | 'assistant'; text: string }> = [];
  private activeConversationParams?: {
    source?: string;
    purpose?: 'standard' | 'onboarding';
    openingPrompt?: string;
    onPartial?: (text: string) => void;
    onTurn?: (res: AssistantTurnResult) => void;
    onCustomTranscript?: (transcript: string) => Promise<{
      replyText?: string;
      continueListening?: boolean;
      pause?: boolean;
    } | void>;
    onError?: (error: FinSightError) => void;
    onRecoveryNote?: (message: string) => void;
  };

  private constructor(config: FinSightSDKConfig) {
    if (!config.bankingAdapter) {
      throw new FinSightError({ code: 'INVALID_INPUT', message: 'bankingAdapter is required to initialise FinSightSDK' });
    }
    this.banking = config.bankingAdapter;
    this.stt = config.sttProvider;
    this.tts = config.ttsProvider;
    this.llm = config.llmProvider;
    this.analytics = config.analyticsProvider;
    this.navigation = config.navigation;
    this.preferences = { ...DEFAULT_ACCESSIBILITY_PREFERENCES, ...config.initialPreferences };
    this.coordinator = new AnnouncementCoordinator({
      tts: config.ttsProvider,
      haptics: config.hapticsProvider,
      preferences: this.preferences,
      screenReaderAnnounceFn: config.screenReaderAnnounceFn,
    });
    this.voiceStateMachine.subscribe((state) => {
      this.emit({ type: 'voice_state_changed', state });
    });
  }

  public static init(config: FinSightSDKConfig): FinSightSDK {
    return new FinSightSDK(config);
  }

  public subscribe(listener: (event: FinSightSDKEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: FinSightSDKEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  public getFirstLaunchIntro(screenReaderActive: boolean): string {
    return getFirstLaunchAnnouncement(this.banking.institutionName.replace(/\s*\(Simulated.*\)/i, ''), screenReaderActive);
  }

  public getPreferences(): AccessibilityPreferences {
    return { ...this.preferences };
  }

  public updatePreferences(patch: Partial<AccessibilityPreferences>): AccessibilityPreferences {
    this.preferences = { ...this.preferences, ...patch };
    this.coordinator.updatePreferences(this.preferences);
    this.emit({ type: 'preferences_updated', preferences: this.getPreferences() });
    return this.getPreferences();
  }

  public registerScreenContext(context: ScreenContext): void {
    this.screenContext = context;
    this.voiceStateMachine.updateRuntimeSnapshot({
      currentScreen: `${context.screenId} (${context.title})`,
    });
  }

  public getScreenContext(): ScreenContext {
    return this.screenContext;
  }

  public getVoiceRuntimeSnapshot(): VoiceRuntimeSnapshot {
    return this.voiceStateMachine.getRuntimeSnapshot();
  }

  public subscribeVoiceSnapshot(listener: (snapshot: VoiceRuntimeSnapshot) => void): () => void {
    return this.voiceStateMachine.subscribeSnapshot(listener);
  }

  public async probeSpeechDiagnostics(): Promise<VoiceRuntimeSnapshot> {
    const diag = (await this.stt?.getDiagnosticInfo?.()) ?? {
      nativeAvailable: false,
      defaultService: 'unknown',
      services: [],
      selectedProviderId: this.stt?.id ?? 'none',
      mode: this.stt?.mode ?? 'unavailable',
    };
    const perm = (await this.stt?.getPermissionStatus?.()) ?? 'undetermined';
    const ttsSummary = await this.getActiveTTSSummary().catch(() => null);
    this.voiceStateMachine.updateRuntimeSnapshot({
      micPermissionStatus: perm,
      nativeRecognitionAvailable: diag.nativeAvailable,
      nativeRecognitionServices: diag.services ?? [],
      defaultRecognitionService: diag.defaultService ?? 'unknown',
      selectedSpeechProvider: diag.selectedProviderId ?? this.stt?.id ?? 'none',
      ttsLocale: ttsSummary?.selectedVoiceLocale ?? this.preferences.preferredLanguage,
    });
    return this.voiceStateMachine.getRuntimeSnapshot();
  }

  public getSupportedCapabilities(): BankingCapability[] {
    return (Object.keys(this.banking.capabilities) as BankingCapability[]).filter(
      (cap) => this.banking.capabilities[cap],
    );
  }

  public async isNativeSpeechAvailable(): Promise<boolean> {
    if (!this.stt) return false;
    return await this.stt.isAvailable();
  }

  public async getSpeechCapability(): Promise<{
    available: boolean;
    mode: 'native_streaming' | 'audio_recording' | 'unavailable';
    providerId: string;
  }> {
    if (!this.stt) {
      return { available: false, mode: 'unavailable', providerId: 'none' };
    }
    const available = await this.stt.isAvailable();
    const mode = available ? (this.stt.mode ?? 'native_streaming') : 'unavailable';
    return {
      available,
      mode,
      providerId: this.stt.id,
    };
  }

  public async prewarmSpeech(): Promise<void> {
    await this.stt?.prewarm?.();
  }

  public getVoiceDiagnostics() {
    return this.voiceStateMachine.getDiagnostics();
  }

  public async getAvailableTTSVoices(): Promise<TTSVoiceInfo[]> {
    return (await this.tts?.getAvailableVoices?.()) ?? [];
  }

  public async getActiveTTSSummary(): Promise<TTSVoiceSummary | null> {
    if (!this.tts?.getActiveVoiceSummary) return null;
    return await this.tts.getActiveVoiceSummary(this.preferences.preferredVoiceId);
  }

  public async notifyTransferOutcome(result: TransferResult): Promise<void> {
    this.lastCompletedTransfer = result;
    this.draft = null;
    this.voiceStateMachine.transition('completed');
    await this.coordinator.triggerHaptic('completed');
    const msg = `Your simulated transfer of ${koboToSpokenNaira(result.transaction.amountKobo)} to ${result.transaction.counterpartyName} was successful. Would you like to hear your remaining balance or review your receipt?`;
    this.lastReply = msg;
    this.lastReplyIsSensitive = true;
    await this.coordinator.announce({ text: msg, priority: 'interrupt', containsSensitiveInfo: true });
  }

  private assertCapability(capability: BankingCapability, friendlyAction: string): void {
    if (!this.banking.capabilities[capability]) {
      throw new FinSightError({
        code: 'CAPABILITY_UNSUPPORTED',
        message: `${this.banking.institutionName} does not support capability "${capability}"`,
        userMessage: `${this.banking.institutionName} does not support ${friendlyAction} in this integration.`,
      });
    }
  }

  public async stopSpeaking(): Promise<void> {
    await this.coordinator.stopAllSpeech();
    if (this.voiceStateMachine.getState() === 'speaking') {
      this.voiceStateMachine.transition('idle');
    }
    this.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'idle' });
  }

  private mapSTTError(msg: string, code?: string): FinSightError {
    const userMessage =
      code === 'PERMISSION_DENIED'
        ? 'FinSight needs microphone permission to hear you. Tap Retry Permission, enable microphone in phone Settings, or type your request.'
        : code === 'NETWORK_ERROR'
          ? 'Your internet connection appears to be unavailable. Check your connection or type your request.'
          : code === 'AUTH_REQUIRED'
            ? 'Cloud voice transcription requires an active session or onboarding token. Check Voice Diagnostics or type your request.'
            : code === 'STARTUP_FAILED' || code === 'UNAVAILABLE'
              ? msg || 'Microphone capture could not start on this device. Please try again or type below.'
              : msg || "I didn't hear anything clearly. Tap to try again or type below.";
    return new FinSightError({
      code:
        code === 'PERMISSION_DENIED'
          ? 'SPEECH_PERMISSION_DENIED'
          : code === 'NETWORK_ERROR'
            ? 'NETWORK_TIMEOUT'
            : 'SPEECH_RECOGNITION_FAILED',
      message: msg,
      userMessage,
    });
  }

  /**
   * Shared, single-source-of-truth voice capture routine used across all screens
   * (assistant studio, persistent bar, guided signup, and sign-in email assistance).
   * Always blocks sensitive `requiresAuth` steps, handles permission prompts without losing
   * intent, tracks live amplitude/duration/provider telemetry, and avoids faking `'listening'`
   * before a provider confirms actual capture started.
   */
  public async captureSpeechInput(params: {
    source?: string;
    purpose?: 'standard' | 'onboarding';
    onPartial?: (text: string) => void;
    onTranscript: (transcript: string) => Promise<void> | void;
    onError?: (error: FinSightError) => void;
  }): Promise<void> {
    if (this.disposed) return;
    const source = params.source ?? this.screenContext.screenId;
    this.voiceStateMachine.updateRuntimeSnapshot({
      lastActivationAtIso: new Date().toISOString(),
      lastActivationSource: source,
      lastError: null,
      recordingStartResult: 'pending',
      actualRecordingActive: false,
      recordingDurationMs: 0,
      liveAmplitude: 0,
      transcriptionRequestStatus: 'idle',
      transcriptionResultSnippet: '',
    });

    if (this.screenContext.requiresAuth) {
      const err = new FinSightError({
        code: 'FORBIDDEN',
        message: 'Microphone blocked on sensitive authentication step',
        userMessage: 'Voice recording is paused on password, PIN, and verification code fields for your security.',
      });
      this.voiceStateMachine.recordDiagnostic({ state: 'paused', event: 'mic_blocked_auth_screen' });
      this.voiceStateMachine.updateRuntimeSnapshot({
        recordingStartResult: 'failed',
        lastError: err.userMessage,
      });
      params.onError?.(err);
      return;
    }

    const pressStartMs = Date.now();
    const generation = ++this.listeningGeneration;
    const sessionId = this.voiceStateMachine.beginSession();

    this.voiceStateMachine.transition('initializing', {
      providerId: this.stt?.id ?? 'none',
      event: `mic_pressed:${source}`,
    });

    if (!this.stt || !(await this.stt.isAvailable())) {
      if (generation !== this.listeningGeneration) return;
      this.voiceStateMachine.updateRuntimeSnapshot({
        nativeRecognitionAvailable: false,
        selectedSpeechProvider: 'none',
        recordingStartResult: 'failed',
        lastError: 'No speech recognition or recording provider available.',
      });
      this.voiceStateMachine.transition('unavailable', { providerId: this.stt?.id ?? 'none' });
      const err = new FinSightError({
        code: 'SPEECH_RECOGNITION_FAILED',
        message: 'Speech recognition unavailable in this environment',
        userMessage: 'Voice recognition is currently unavailable. You can type your request or open Voice Diagnostics.',
      });
      params.onError?.(err);
      throw err;
    }

    if (generation !== this.listeningGeneration) return;
    const diag = await this.stt.getDiagnosticInfo?.().catch(() => null);
    if (generation !== this.listeningGeneration) return;
    if (diag) {
      this.voiceStateMachine.updateRuntimeSnapshot({
        nativeRecognitionAvailable: diag.nativeAvailable,
        nativeRecognitionServices: diag.services ?? [],
        defaultRecognitionService: diag.defaultService ?? 'unknown',
        selectedSpeechProvider: diag.selectedProviderId ?? this.stt.id,
      });
    }

    await this.stt?.abort();
    if (generation !== this.listeningGeneration) return;
    await this.stopSpeaking();
    if (generation !== this.listeningGeneration) return;

    const currentPermStatus = (await this.stt.getPermissionStatus?.().catch(() => 'undetermined')) ?? 'undetermined';
    if (generation !== this.listeningGeneration) return;
    let granted = currentPermStatus === 'granted';
    if (!granted) {
      this.voiceStateMachine.transition('requesting_permission', { providerId: this.stt.id });
      this.voiceStateMachine.updateRuntimeSnapshot({ micPermissionStatus: 'requesting' });
      granted = await this.stt.requestPermission();
      if (generation !== this.listeningGeneration) return;
    } else {
      this.voiceStateMachine.transition('connecting', { providerId: this.stt.id, detail: 'permission_cached' });
    }

    if (!granted) {
      this.voiceStateMachine.updateRuntimeSnapshot({
        micPermissionStatus: 'denied',
        recordingStartResult: 'failed',
        actualRecordingActive: false,
        lastError: 'Microphone permission denied by Android or user.',
      });
      this.voiceStateMachine.transition('error', { providerId: this.stt.id, event: 'permission_denied' });
      const err = new FinSightError({
        code: 'SPEECH_PERMISSION_DENIED',
        message: 'Microphone permission denied',
        userMessage:
          'FinSight needs microphone permission to hear you. Allow Microphone in Android Settings and tap Speak again.',
      });
      this.emit({ type: 'error', error: err });
      params.onError?.(err);
      throw err;
    }

    this.voiceStateMachine.updateRuntimeSnapshot({
      micPermissionStatus: 'granted',
      meterSampleCount: 0,
      activeMeterSamples: 0,
      peakAmplitudeDb: -60,
      audioFileBytes: 0,
      nonEmptyAudioVerified: false,
    });

    // Timeout protection so no STT failure can leave UI stuck in listening/transcribing
    this.voiceStateMachine.setTimeoutWatchdog(40_000, sessionId, () => {
      if (generation !== this.listeningGeneration) return;
      this.listeningGeneration += 1;
      void this.stt?.abort();
      this.emit({ type: 'voice_amplitude_changed', amplitude: 0 });
      this.voiceStateMachine.updateRuntimeSnapshot({
        actualRecordingActive: false,
        liveAmplitude: 0,
        lastError: 'Voice session timed out after 40s.',
      });
      this.voiceStateMachine.transition('error', { providerId: this.stt?.id, event: 'capture_timeout' });
      params.onError?.(
        new FinSightError({
          code: 'SPEECH_RECOGNITION_FAILED',
          message: 'Voice session timed out',
          userMessage: 'I stopped listening because nothing came through in time. Tap the microphone to try again.',
        }),
      );
    });

    let settled = false;
    let transcribing = false;
    let captureAnnounced = false;
    let captureStartedAtMs = 0;
    const ensureListeningState = () => {
      if (settled || transcribing || captureAnnounced || generation !== this.listeningGeneration) return;
      captureAnnounced = true;
      void this.coordinator.triggerHaptic('listening_start');
      captureStartedAtMs = Date.now();
      this.voiceStateMachine.updateRuntimeSnapshot({
        recordingStartResult: this.stt?.mode === 'audio_recording' ? 'fallback_started' : 'started',
        actualRecordingActive: true,
        selectedSpeechProvider: this.stt?.id ?? 'unknown',
      });
      this.voiceStateMachine.transition('listening', {
        providerId: this.stt?.id,
        event: 'capture_started',
        latencyMs: Date.now() - pressStartMs,
      });
    };

    await this.stt.startListening(
      this.preferences.preferredLanguage,
      {
        onListeningStart: () => {
          ensureListeningState();
        },
        onSpeechDetected: () => {
          if (settled || generation !== this.listeningGeneration) return;
          if (transcribing) return;
          ensureListeningState();
          if (this.voiceStateMachine.getState() !== 'speech_detected') {
            this.voiceStateMachine.transition('speech_detected', { providerId: this.stt?.id });
          }
        },
        onVolumeChange: (level) => {
          if (!settled && generation === this.listeningGeneration) {
            this.emit({ type: 'voice_amplitude_changed', amplitude: level });
            this.voiceStateMachine.updateRuntimeSnapshot({
              liveAmplitude: Number(level.toFixed(3)),
              recordingDurationMs: captureStartedAtMs ? Date.now() - captureStartedAtMs : 0,
            });
          }
        },
        onTranscribing: () => {
          if (settled || generation !== this.listeningGeneration) return;
          transcribing = true;
          this.emit({ type: 'voice_amplitude_changed', amplitude: 0 });
          this.voiceStateMachine.updateRuntimeSnapshot({
            actualRecordingActive: false,
            liveAmplitude: 0,
          });
          this.voiceStateMachine.transition('transcribing', { providerId: this.stt?.id });
        },
        onPartialResult: (text) => {
          if (settled || generation !== this.listeningGeneration) return;
          ensureListeningState();
          params.onPartial?.(text);
        },
        onFinalResult: async (transcript) => {
          if (settled || generation !== this.listeningGeneration) return;
          settled = true;
          this.voiceStateMachine.clearTimeoutWatchdog();
          this.emit({ type: 'voice_amplitude_changed', amplitude: 0 });
          this.voiceStateMachine.updateRuntimeSnapshot({
            actualRecordingActive: false,
            liveAmplitude: 0,
            recordingDurationMs: captureStartedAtMs ? Date.now() - captureStartedAtMs : 0,
            transcriptionResultSnippet: 'Speech received',
          });
          this.voiceStateMachine.transition('idle');
          try {
            await this.stt?.abort();
            if (generation !== this.listeningGeneration) return;
            await params.onTranscript(transcript);
          } catch {
            if (generation !== this.listeningGeneration) return;
            this.voiceStateMachine.transition('error');
            params.onError?.(new FinSightError({
              code: 'SPEECH_RECOGNITION_FAILED', message: 'Could not process voice input',
              userMessage: 'Please try again or type your request.',
            }));
          }
        },
        onError: (msg, code) => {
          if (settled || generation !== this.listeningGeneration) return;
          settled = true;
          this.voiceStateMachine.clearTimeoutWatchdog();
          this.emit({ type: 'voice_amplitude_changed', amplitude: 0 });
          const nextState = code === 'UNAVAILABLE' ? 'unavailable' : 'error';
          const err = this.mapSTTError(msg, code);
          this.voiceStateMachine.updateRuntimeSnapshot({
            recordingStartResult: captureAnnounced ? this.voiceStateMachine.getRuntimeSnapshot().recordingStartResult : 'failed',
            actualRecordingActive: false,
            liveAmplitude: 0,
            lastError: `[${code ?? 'ERROR'}] ${err.message}`,
          });
          this.voiceStateMachine.transition(nextState, { providerId: this.stt?.id, detail: code ?? err.message });
          void this.coordinator.triggerHaptic('error');
          this.emit({ type: 'error', error: err });
          params.onError?.(err);
        },
      },
      {
        silenceMs: this.preferences.longerSpeechPauses || this.draft?.awaitingNewAccountDetails ? 5000 : 3600,
        playCue: this.preferences.listeningSoundsEnabled,
        purpose: params.purpose ?? 'standard',
        onDiagnostic: (patch) => {
          if (!settled && generation === this.listeningGeneration) {
            if (patch.recordingStartResult === 'pending') {
              captureAnnounced = false;
              transcribing = false;
              this.voiceStateMachine.transition('connecting');
            }
            this.voiceStateMachine.updateRuntimeSnapshot(patch);
          }
        },
      },
    );
  }

  public async startVoiceListening(
    onPartial?: (text: string) => void,
    onResult?: (res: AssistantTurnResult) => void,
    onError?: (error: FinSightError) => void,
    source?: string,
  ): Promise<void> {
    const generation = this.listeningGeneration + 1;
    await this.captureSpeechInput({
      source: source ?? this.screenContext.screenId,
      purpose: 'standard',
      onPartial,
      onError,
      onTranscript: async (transcript) => {
        if (generation !== this.listeningGeneration) return;
        const result = await this.processUserUtterance(transcript, { speakReply: false });
        if (generation !== this.listeningGeneration) return;
        this.voiceStateMachine.transition('speaking', { providerId: this.coordinator ? 'tts' : undefined });
        this.voiceStateMachine.updateRuntimeSnapshot({
          ttsStatus: 'speaking',
          ttsLocale: this.preferences.preferredLanguage,
        });
        await this.coordinator.announce({
          text: result.replyText,
          priority: 'interrupt',
          containsSensitiveInfo: result.containsSensitiveInfo,
        });
        if (result.shouldContinueListening && this.tts?.waitForIdle) {
          this.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'waiting_idle' });
          await this.tts.waitForIdle(14_000);
        }
        if (generation !== this.listeningGeneration) return;
        this.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'completed' });
        if (result.shouldContinueListening) {
          this.voiceStateMachine.transition('awaiting_follow_up');
        } else {
          this.voiceStateMachine.transition(result.voiceState);
        }
        onResult?.(result);
      },
    });
  }

  public async stopVoiceListening(): Promise<void> {
    this.emit({ type: 'voice_amplitude_changed', amplitude: 0 });
    await this.stt?.stopListening();
  }

  public async suspendVoiceInteraction(): Promise<void> {
    this.listeningGeneration++;
    this.conversationGeneration++;
    this.conversationActive = false;
    this.conversationMuted = false;
    this.conversationTurnInFlight = false;
    this.consecutiveRecoveryErrors = 0;
    if (this.conversationFollowUpTimer) {
      clearTimeout(this.conversationFollowUpTimer);
      this.conversationFollowUpTimer = undefined;
    }
    this.voiceStateMachine.clearTimeoutWatchdog();
    this.emit({ type: 'voice_amplitude_changed', amplitude: 0 });
    this.voiceStateMachine.updateRuntimeSnapshot({
      conversationActive: false,
      isMuted: false,
      actualRecordingActive: false,
      liveAmplitude: 0,
      ttsStatus: 'idle',
    });
    await this.stt?.abort();
    await this.stopSpeaking();
    const st = this.voiceStateMachine.getState();
    if (
      st === 'listening' ||
      st === 'connecting' ||
      st === 'requesting_permission' ||
      st === 'initializing' ||
      st === 'speech_detected' ||
      st === 'transcribing' ||
      st === 'recovering'
    ) {
      this.voiceStateMachine.transition('idle');
    }
  }

  public isConversationActive(): boolean {
    return this.conversationActive;
  }

  public isConversationMuted(): boolean {
    return this.conversationMuted;
  }

  public async startConversation(params?: {
    source?: string;
    purpose?: 'standard' | 'onboarding';
    openingPrompt?: string;
    onPartial?: (text: string) => void;
    onTurn?: (res: AssistantTurnResult) => void;
    onCustomTranscript?: (transcript: string) => Promise<{
      replyText?: string;
      continueListening?: boolean;
      pause?: boolean;
    } | void>;
    onError?: (error: FinSightError) => void;
    onRecoveryNote?: (message: string) => void;
  }): Promise<void> {
    if (this.disposed) return;
    if (this.conversationActive && !this.conversationMuted && this.conversationTurnInFlight) {
      return;
    }
    if (this.screenContext.requiresAuth) return;
    this.activeConversationParams = params ?? {};
    this.conversationActive = true;
    this.conversationMuted = false;
    this.conversationTurnInFlight = false;
    this.consecutiveRecoveryErrors = 0;
    this.sessionTurnCount = 0;
    if (this.conversationFollowUpTimer) {
      clearTimeout(this.conversationFollowUpTimer);
      this.conversationFollowUpTimer = undefined;
    }
    const convGen = ++this.conversationGeneration;
    this.voiceStateMachine.updateRuntimeSnapshot({
      conversationActive: true,
      isMuted: false,
      sessionTurnCount: 0,
      consecutiveErrorCount: 0,
    });
    if (params?.openingPrompt && !this.screenContext.requiresAuth) {
      this.voiceStateMachine.transition('speaking', { providerId: this.tts?.id ?? 'tts' });
      this.voiceStateMachine.updateRuntimeSnapshot({
        ttsStatus: 'speaking',
        ttsLocale: this.preferences.preferredLanguage,
      });
      await this.coordinator.announce({ text: params.openingPrompt, priority: 'interrupt' });
      if (this.tts?.waitForIdle) {
        this.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'waiting_idle' });
        await this.tts.waitForIdle(12_000);
      }
      if (convGen !== this.conversationGeneration || this.disposed || !this.conversationActive || this.conversationMuted) {
        return;
      }
      this.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'completed' });
    }
    await this.runConversationTurn(convGen);
  }

  public async muteConversation(): Promise<void> {
    if (this.disposed) return;
    const generation = ++this.conversationGeneration;
    this.conversationMuted = true;
    this.conversationTurnInFlight = false;
    this.listeningGeneration++;
    if (this.conversationFollowUpTimer) {
      clearTimeout(this.conversationFollowUpTimer);
      this.conversationFollowUpTimer = undefined;
    }
    this.voiceStateMachine.clearTimeoutWatchdog();
    this.emit({ type: 'voice_amplitude_changed', amplitude: 0 });
    await this.stt?.abort();
    if (generation !== this.conversationGeneration) return;
    await this.stopSpeaking();
    if (generation !== this.conversationGeneration) return;
    this.voiceStateMachine.updateRuntimeSnapshot({
      isMuted: true,
      actualRecordingActive: false,
      liveAmplitude: 0,
      ttsStatus: 'idle',
    });
    this.voiceStateMachine.transition('paused', { event: 'conversation_muted' });
  }

  public async unmuteConversation(): Promise<void> {
    if (this.disposed || this.screenContext.requiresAuth) return;
    if (!this.conversationActive) {
      await this.startConversation(this.activeConversationParams);
      return;
    }
    this.conversationMuted = false;
    this.conversationTurnInFlight = false;
    this.consecutiveRecoveryErrors = 0;
    const convGen = ++this.conversationGeneration;
    this.voiceStateMachine.updateRuntimeSnapshot({
      isMuted: false,
      consecutiveErrorCount: 0,
    });
    await this.runConversationTurn(convGen);
  }

  public async interruptConversation(): Promise<void> {
    if (this.disposed || this.screenContext.requiresAuth) return;
    if (this.conversationFollowUpTimer) {
      clearTimeout(this.conversationFollowUpTimer);
      this.conversationFollowUpTimer = undefined;
    }
    this.listeningGeneration++;
    this.conversationTurnInFlight = false;
    await this.stt?.abort();
    await this.stopSpeaking();
    this.voiceStateMachine.transition('interrupted', { event: 'user_interrupt' });
    if (this.conversationActive && !this.conversationMuted) {
      const convGen = ++this.conversationGeneration;
      await this.runConversationTurn(convGen);
    }
  }

  public async endConversation(): Promise<void> {
    this.listeningGeneration++;
    this.conversationGeneration++;
    this.conversationActive = false;
    this.conversationMuted = false;
    this.conversationTurnInFlight = false;
    this.consecutiveRecoveryErrors = 0;
    if (this.conversationFollowUpTimer) {
      clearTimeout(this.conversationFollowUpTimer);
      this.conversationFollowUpTimer = undefined;
    }
    this.voiceStateMachine.clearTimeoutWatchdog();
    this.emit({ type: 'voice_amplitude_changed', amplitude: 0 });
    await this.stt?.abort();
    await this.stopSpeaking();
    this.voiceStateMachine.updateRuntimeSnapshot({
      conversationActive: false,
      isMuted: false,
      actualRecordingActive: false,
      liveAmplitude: 0,
      ttsStatus: 'idle',
    });
    this.voiceStateMachine.transition('session_ended', { event: 'conversation_ended' });
  }

  private scheduleNextConversationTurn(convGen: number, delayMs: number): void {
    if (this.conversationFollowUpTimer) {
      clearTimeout(this.conversationFollowUpTimer);
    }
    this.conversationFollowUpTimer = setTimeout(() => {
      if (convGen !== this.conversationGeneration) return;
      void this.runConversationTurn(convGen);
    }, delayMs);
    if (typeof (this.conversationFollowUpTimer as { unref?: () => void }).unref === 'function') {
      (this.conversationFollowUpTimer as { unref: () => void }).unref();
    }
  }

  private async runConversationTurn(convGen: number): Promise<void> {
    if (
      convGen !== this.conversationGeneration ||
      this.disposed ||
      !this.conversationActive ||
      this.conversationMuted ||
      this.conversationTurnInFlight ||
      this.screenContext.requiresAuth
    ) {
      return;
    }

    this.conversationTurnInFlight = true;
    const params = this.activeConversationParams;

    try {
      // Guarantee TTS finishes and releases Android audio focus before mic opens
      if (this.tts?.isSpeaking && (await this.tts.isSpeaking())) {
        await this.tts.waitForIdle?.(15_000);
        await new Promise((r) => setTimeout(r, 140));
      }
      if (convGen !== this.conversationGeneration || !this.conversationActive || this.conversationMuted || this.disposed) {
        return;
      }

      const captureGen = this.listeningGeneration + 1;
      await this.captureSpeechInput({
        source: params?.source ?? this.screenContext.screenId,
        purpose: params?.purpose ?? 'standard',
        onPartial: (partial) => {
          if (convGen === this.conversationGeneration) {
            params?.onPartial?.(partial);
          }
        },
        onError: async (err) => {
          if (convGen !== this.conversationGeneration) return;
          this.conversationTurnInFlight = false;
          if (!this.conversationActive || this.conversationMuted || this.disposed) return;

          if (err.code === 'SPEECH_PERMISSION_DENIED' || err.code === 'FORBIDDEN') {
            this.conversationActive = false;
            this.voiceStateMachine.updateRuntimeSnapshot({ conversationActive: false });
            params?.onError?.(err);
            return;
          }

          this.unfinished = undefined;
          this.consecutiveRecoveryErrors += 1;
          this.voiceStateMachine.updateRuntimeSnapshot({
            consecutiveErrorCount: this.consecutiveRecoveryErrors,
          });

          if (this.consecutiveRecoveryErrors <= 2 && !this.screenContext.requiresAuth) {
            this.voiceStateMachine.transition('recovering', {
              detail: `${err.code} recovery attempt ${this.consecutiveRecoveryErrors}`,
            });
            const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
            const recoveryText =
              err.code === 'NETWORK_TIMEOUT'
                ? pidgin
                  ? 'Network slow small. Make I try hear you again.'
                  : 'Connection hiccup — retrying microphone now.'
                : pidgin
                  ? 'I still dey here. Talk wetin you wan do.'
                  : 'I’ll listen again.';
            // A quiet pause should not start a conversation with the recovery prompt.
            // Re-arm silently once before offering spoken help.
            if (this.consecutiveRecoveryErrors === 1 && err.code === 'SPEECH_RECOGNITION_FAILED') {
              this.scheduleNextConversationTurn(convGen, 320);
              return;
            }
            params?.onRecoveryNote?.(recoveryText);
            await this.coordinator.announce({ text: recoveryText, priority: 'interrupt' });
            if (this.tts?.waitForIdle) {
              await this.tts.waitForIdle(6_000);
            }
            if (convGen === this.conversationGeneration && this.conversationActive && !this.conversationMuted) {
              this.scheduleNextConversationTurn(convGen, 320);
            }
            return;
          }

          // Cap recovery retries cleanly so there is never an infinite loop
          this.conversationMuted = true;
          this.voiceStateMachine.updateRuntimeSnapshot({
            isMuted: true,
            lastError: err.userMessage,
          });
          this.voiceStateMachine.transition('paused', { detail: 'max_recovery_attempts_reached' });
          await this.coordinator.announce({
            text: "I paused the microphone because I didn't hear clearly. Tap Unmute or Type when you're ready.",
            priority: 'interrupt',
          });
          params?.onError?.(err);
        },
        onTranscript: async (transcript) => {
          if (convGen !== this.conversationGeneration || captureGen !== this.listeningGeneration) {
            return;
          }
          this.consecutiveRecoveryErrors = 0;
          // Some Android services finalise a turn even after a short hesitation.
          // Reopen silently once for a dangling preposition, never on credential routes.
          const prefix = this.unfinished;
          this.unfinished = undefined;
          if (!params?.onCustomTranscript && this.preferences.autoContinueListening) {
            if (prefix?.generation === convGen) {
              if (!/\b(?:cancel|stop|pause|start again|send|pay|transfer|balance|never mind)\b/i.test(transcript))
                transcript = prefix.text + ' ' + transcript;
            } else if (/\b(send|pay|transfer)\b.*\b(to|give|at|via|using)[,.!? ]*$/i.test(transcript)) {
              this.unfinished = { generation: convGen, text: transcript.replace(/[,.!? ]+$/, '') };
              this.conversationTurnInFlight = false;
              this.voiceStateMachine.transition('awaiting_follow_up');
              this.scheduleNextConversationTurn(convGen, 180);
              return;
            }
          }
          this.sessionTurnCount += 1;
          this.voiceStateMachine.updateRuntimeSnapshot({
            consecutiveErrorCount: 0,
            sessionTurnCount: this.sessionTurnCount,
          });

          if (params?.onCustomTranscript) {
            const customOutcome = await params.onCustomTranscript(transcript);
            if (convGen !== this.conversationGeneration || this.disposed) {
              return;
            }
            if (customOutcome?.replyText) {
              this.voiceStateMachine.transition('speaking', { providerId: this.tts?.id ?? 'tts' });
              this.voiceStateMachine.updateRuntimeSnapshot({
                ttsStatus: 'speaking',
                ttsLocale: this.preferences.preferredLanguage,
              });
              await this.coordinator.announce({
                text: customOutcome.replyText,
                priority: 'interrupt',
              });
              if (this.tts?.waitForIdle) {
                this.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'waiting_idle' });
                await this.tts.waitForIdle(15_000);
              }
            }
            if (convGen !== this.conversationGeneration || this.disposed) {
              return;
            }
            this.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'completed' });
            this.conversationTurnInFlight = false;
            if (customOutcome?.pause) {
              this.conversationMuted = true;
              this.voiceStateMachine.updateRuntimeSnapshot({ isMuted: true });
              this.voiceStateMachine.transition('paused');
              return;
            }
            if (
              this.conversationActive &&
              !this.conversationMuted &&
              !this.screenContext.requiresAuth &&
              customOutcome?.continueListening !== false
            ) {
              this.voiceStateMachine.transition('awaiting_follow_up');
              this.scheduleNextConversationTurn(convGen, 240);
            } else {
              this.voiceStateMachine.transition('idle');
            }
            return;
          }

          const result = await this.processUserUtterance(transcript, { speakReply: false });
          if (convGen !== this.conversationGeneration || this.disposed) {
            return;
          }

          this.voiceStateMachine.transition('speaking', { providerId: this.tts?.id ?? 'tts' });
          this.voiceStateMachine.updateRuntimeSnapshot({
            ttsStatus: 'speaking',
            ttsLocale: this.preferences.preferredLanguage,
          });
          const privateReply = result.containsSensitiveInfo && !this.preferences.speakSensitiveInfo;
          await this.coordinator.announce({
            text: privateReply
              ? result.clarificationOptions?.length
                ? 'More than one recipient matches. Say the full name or turn on spoken financial details to hear the choices.'
                : result.preview
                  ? 'Your transfer is ready for review. Select Review transfer or say cancel.'
                  : this.draft?.beneficiary && !this.draft.amountKobo && result.voiceState === 'awaiting_clarification'
                    ? 'Account found. How much would you like to send? Check the recipient before confirming.'
                    : 'Your answer is on screen. To hear it, allow spoken financial details and ask me to repeat.'
              : result.replyText,
            priority: 'interrupt',
            containsSensitiveInfo: !privateReply && result.containsSensitiveInfo,
          });
          if (this.tts?.waitForIdle) {
            this.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'waiting_idle' });
            await this.tts.waitForIdle(15_000);
          }
          if (convGen !== this.conversationGeneration || this.disposed) {
            return;
          }
          this.voiceStateMachine.updateRuntimeSnapshot({ ttsStatus: 'completed' });
          this.conversationTurnInFlight = false;
          params?.onTurn?.({ ...result, transcript });

          if (result.voiceState === 'paused') {
            this.conversationMuted = true;
            this.voiceStateMachine.updateRuntimeSnapshot({ isMuted: true });
            this.voiceStateMachine.transition('paused');
            return;
          }
          if (result.voiceState === 'session_ended') {
            this.conversationActive = false;
            this.conversationMuted = false;
            this.voiceStateMachine.updateRuntimeSnapshot({ conversationActive: false, isMuted: false });
            this.voiceStateMachine.transition('session_ended');
            return;
          }

          if (
            this.conversationActive &&
            !this.conversationMuted &&
            !this.screenContext.requiresAuth &&
            result.shouldContinueListening
          ) {
            this.voiceStateMachine.transition('awaiting_follow_up');
            this.scheduleNextConversationTurn(convGen, 220);
          } else {
            this.conversationMuted = true;
            this.voiceStateMachine.updateRuntimeSnapshot({ isMuted: true });
            this.voiceStateMachine.transition(result.voiceState);
          }
        },
      });
    } catch (err) {
      if (convGen !== this.conversationGeneration || !this.conversationTurnInFlight) return;
      this.conversationTurnInFlight = false;
      this.voiceStateMachine.clearTimeoutWatchdog();
      this.voiceStateMachine.transition('error');
      this.conversationMuted = true;
      this.voiceStateMachine.updateRuntimeSnapshot({ isMuted: true, actualRecordingActive: false });
      const fErr =
        err instanceof FinSightError
          ? err
          : new FinSightError({
              code: 'SPEECH_RECOGNITION_FAILED',
              message: err instanceof Error ? err.message : 'Unable to start voice conversation',
              userMessage: 'Could not start the microphone. Tap Retry or Type instead.',
            });
      if (fErr.code === 'SPEECH_PERMISSION_DENIED') {
        this.conversationActive = false;
        this.voiceStateMachine.updateRuntimeSnapshot({ conversationActive: false });
      }
      params?.onError?.(fErr);
    }
  }

  public async dispose(): Promise<void> {
    this.disposed = true;
    this.draft = null;
    this.lastCompletedTransfer = null;
    this.lastReply = '';
    this.listeners.clear();
    await this.suspendVoiceInteraction();
  }

  private async clearTransferDraft(): Promise<void> {
    if (this.draft?.preview && this.banking.invalidateConfirmation) {
      await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
    }
    this.draft = null;
  }

  public async cancelCurrentInteraction(): Promise<void> {
    await this.suspendVoiceInteraction();
    await this.clearTransferDraft();
    this.voiceStateMachine.transition('cancelled');
  }

  public async processUserUtterance(
    utterance: string,
    options?: { speakReply?: boolean },
  ): Promise<AssistantTurnResult> {
    const startMs = Date.now();
    if (this.disposed) return this.endedSessionResult();
    const trimmed = utterance.trim();
    if (!trimmed) {
      this.voiceStateMachine.transition('idle');
      return {
        replyText: 'Tell me what you would like to do, or ask "What can I do here?"',
        voiceState: 'idle',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        latencyMs: Date.now() - startMs,
        shouldContinueListening: false,
      };
    }

    await this.coordinator.stopAllSpeech();
    if (this.disposed) return this.endedSessionResult();
    this.voiceStateMachine.transition('processing');

    try {
      const intent = parseDeterministicCommand(trimmed, this.preferences.preferredLanguage);
      if (intent.type !== 'unknown' && ['cancel_or_stop', 'start_again', 'repeat_last', 'update_draft_amount', 'update_draft_recipient'].includes(intent.type)) {
        return await this.handleDeterministicIntent(intent, trimmed, startMs, options?.speakReply ?? true);
      }
      // A new payee must never fall through to a similarly named saved contact.
      if (requestsNewRecipient(trimmed) && intent.type !== 'initiate_transfer' &&
          (this.draft || /send|transfer|pay/i.test(trimmed))) {
        const amountKobo = this.draft?.amountKobo;
        await this.clearTransferDraft();
        this.draft = { amountKobo, awaitingNewAccountDetails: true };
        return this.advanceNewBeneficiaryDraft(startMs, options?.speakReply ?? true);
      }
      // 1. Handle active ambiguity pick (e.g. "David Adeyemi" or "1")
      if (this.draft?.candidateMatches && this.draft.candidateMatches.length > 1) {
        const picked = this.matchClarificationChoice(trimmed, this.draft.candidateMatches);
        if (picked) {
          this.draft = {
            ...this.draft,
            beneficiary: picked,
            candidateMatches: undefined,
          };
          return await this.advanceTransferDraft(startMs, options?.speakReply ?? true);
        }
      }

      // UPI is ambiguous. Only suggest OPay while collecting transfer details.
      if (this.draft && !this.draft.beneficiary && !this.draft.preview && !this.draft.candidateMatches) {
        const answer = trimmed.toLowerCase().replace(/[.,!?-]+/g, ' ').trim();
        if (/^(?:(?:it is|it's|na|the bank is|please)\s+)?u\s*p\s*i(?:\s+bank)?(?:\s+please)?$/.test(answer)) {
          this.draft.confirmOPay = true;
          return this.finishTurn({
            utterance: '', replyText: 'Did you mean OPay? Say yes or tell me another bank.',
            nextState: 'awaiting_clarification', isFallback: false,
            providerLabel: 'Deterministic Core', startMs, speakReply: options?.speakReply ?? true,
          });
        }
        if (this.draft.confirmOPay) {
          this.draft.confirmOPay = false;
          this.draft.awaitingNewAccountDetails = true;
          if (/^(yes|yeah|yes please|correct|na so)$/.test(answer)) {
            Object.assign(this.draft, extractNigerianBank('OPay'));
            return this.advanceNewBeneficiaryDraft(startMs, options?.speakReply ?? true);
          }
        }
      }

      // 2. Handle active new-beneficiary bank / account number capture across turns
      if (this.draft?.awaitingNewAccountDetails) {
        const bank = extractNigerianBank(trimmed);
        if (bank) Object.assign(this.draft, bank);
        const fragment = accountDigits(trimmed);
        const combined = fragment && fragment.length < 10
          ? (this.draft.accountPrefix ?? '') + fragment : fragment;
        if (combined && combined.length !== 10) {
          this.draft.accountPrefix = combined.length < 10 ? combined : undefined;
          return this.finishTurn({
            utterance: '', replyText: combined.length < 10
              ? `I have ${combined.length} digits. Please continue or repeat all ten.`
              : 'Too many digits. Please repeat all ten.',
            nextState: 'awaiting_clarification', isFallback: false,
            providerLabel: 'Deterministic Core', startMs, speakReply: options?.speakReply ?? true,
          });
        }
        const acc = combined ?? extractAccountNumber(trimmed);
        if (acc) this.draft.accountPrefix = undefined;
        if (acc || bank || (!this.draft.bankCode && intent.type === 'unknown')) {
          if (acc) this.draft.accountNumber = acc;
          return await this.advanceNewBeneficiaryDraft(startMs, options?.speakReply ?? true);
        }
      }

      // 3. Handle active draft missing amount (e.g. user replies "Five thousand")
      if ((this.draft?.beneficiary || (this.draft?.accountNumber && this.draft?.bankCode)) && !this.draft.amountKobo) {
        const parsed = parseSpokenNairaAmount(trimmed);
        if (parsed.amountKobo) {
          this.draft.amountKobo = parsed.amountKobo;
          return await this.advanceTransferDraft(startMs, options?.speakReply ?? true, parsed.confusableWarning);
        }
      }

      // 4. Deterministic Nigerian English & Pidgin NLU (0ms network latency)
      if (intent.type === 'unknown' && this.draft && !this.draft.beneficiary &&
          !this.draft.candidateMatches && !this.draft.awaitingNewAccountDetails && /^[\p{L} '-]{2,50}[.!?]?$/u.test(trimmed)) {
        const name = trimmed.replace(/[.!?]$/, '').replace(/^(?:to|give|it is|it's|his name is|her name is|the recipient is|na)\s+/i, '');
        return await this.resolveRecipientIntoDraft(name, startMs, options?.speakReply ?? true);
      }
      if (
        this.preferences.autoDetectLanguage &&
        intent.type !== 'switch_language' &&
        detectNigerianPidgin(trimmed) &&
        this.preferences.preferredLanguage !== 'pcm-NG'
      ) {
        this.updatePreferences({ preferredLanguage: 'pcm-NG' });
      }
      if (intent.type !== 'unknown') {
        return await this.handleDeterministicIntent(intent, trimmed, startMs, options?.speakReply ?? true);
      }

      // 5. Optional LLMProvider (e.g., Gemini Edge Function) with strict schema validation
      if (this.llm && (await this.llm.isAvailable())) {
        const llmRes = await this.llm.interpret({
          utterance: trimmed,
          language: this.preferences.preferredLanguage,
          currentScreenId: this.screenContext.screenId,
          currentScreenTitle: this.screenContext.title,
          availableScreenActions: this.screenContext.availableActions,
          supportedCapabilities: this.getSupportedCapabilities(),
          recentTurns: this.recentTurns.slice(-6),
          pendingDraft: this.draft
            ? {
                recipientName: this.draft.beneficiary?.name ?? this.draft.pendingNewRecipientName,
                amountNaira: this.draft.amountKobo ? formatNaira(this.draft.amountKobo) : undefined,
                bankName: this.draft.beneficiary?.bankName ?? this.draft.bankName,
              }
            : undefined,
        });
        if (this.disposed) return this.endedSessionResult();
        return await this.handleValidatedLLMTools(llmRes, trimmed, startMs, options?.speakReply ?? true);
      }

      // 6. Explicit scripted fallback when AI service is unavailable
      const fallbackText =
        'Scripted assistant fallback is active (live AI unavailable). You can ask for your balance, say "Abeg send two thousand give David", check recent transactions, or ask "What can I do here?".';
      return await this.finishTurn({
        utterance: trimmed,
        replyText: fallbackText,
        nextState: 'completed',
        isFallback: true,
        providerLabel: 'Scripted Offline Fallback',
        startMs,
        speakReply: options?.speakReply ?? true,
      });
    } catch (err) {
      if (this.disposed) return this.endedSessionResult();
      const fErr =
        err instanceof FinSightError
          ? err
          : new FinSightError({
              code: 'INTERNAL_ERROR',
              message: err instanceof Error ? err.message : 'Assistant error',
              userMessage: 'Something went wrong while handling that request. Please try again.',
            });
      await this.coordinator.triggerHaptic('error');
      this.voiceStateMachine.transition('error');
      this.emit({ type: 'error', error: fErr });
      return {
        replyText: fErr.userMessage,
        voiceState: 'error',
        isFallback: true,
        providerLabel: 'Error Recovery',
        latencyMs: Date.now() - startMs,
        shouldContinueListening: false,
      };
    }
  }

  private async handleDeterministicIntent(
    intent: Exclude<ReturnType<typeof parseDeterministicCommand>, { type: 'unknown' }>,
    utterance: string,
    startMs: number,
    speakReply: boolean,
  ): Promise<AssistantTurnResult> {
    switch (intent.type) {
      case 'stop_speaking': {
        await this.stopSpeaking();
        return await this.finishTurn({
          utterance,
          replyText: 'Speech stopped.',
          nextState: 'interrupted',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply: false,
        });
      }
      case 'pause_conversation': {
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        return await this.finishTurn({
          utterance,
          replyText: pidgin
            ? 'No wahala, I don mute microphone. Tap Unmute whenever you ready.'
            : 'Microphone paused. Tap Unmute whenever you are ready.',
          nextState: 'paused',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'resume_conversation': {
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        return await this.finishTurn({
          utterance,
          replyText: pidgin ? 'I dey listen now. Wetin you wan do?' : 'Resuming listening. How can I help?',
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'end_conversation': {
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        return await this.finishTurn({
          utterance,
          replyText: pidgin ? 'Alright, we go talk later. Take care!' : 'Goodbye! Tap Start conversation anytime you need me.',
          nextState: 'session_ended',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'greeting_or_smalltalk': {
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG' || detectNigerianPidgin(utterance);
        const replyText =
          intent.kind === 'thanks'
            ? pidgin
              ? 'You welcome! Anything else you wan do?'
              : "You're welcome! Anything else I can help with?"
            : pidgin
              ? 'I dey fine! Wetin you wan do today? Balance, transfer, or transactions?'
              : 'Hello! I am ready. Would you like to check your balance, send money, or hear recent activity?';
        return await this.finishTurn({
          utterance,
          replyText,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'follow_up_remaining_balance': {
        this.assertCapability('balance_enquiry', 'balance enquiries');
        const accounts = await this.banking.getAccounts();
        const primary = accounts[0];
        if (!primary) throw new FinSightError({ code: 'NOT_FOUND', message: 'No account available' });
        const bal = await this.banking.getBalance(primary.id);
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        if (this.draft?.preview) {
          const remainingKobo = Math.max(0, bal.availableBalanceKobo - this.draft.preview.totalDebitKobo);
          const replyText = pidgin
            ? `After dis transfer, ${koboToSpokenNaira(remainingKobo)} go remain for your account. Make we continue?`
            : `After this transfer, your remaining balance will be ${koboToSpokenNaira(remainingKobo)}. Would you like to continue?`;
          return await this.finishTurn({
            utterance,
            replyText,
            nextState: 'awaiting_confirmation',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
            containsSensitiveInfo: true,
            preview: this.draft.preview,
          });
        }
        const reply = pidgin
          ? `You get ${koboToSpokenNaira(bal.availableBalanceKobo)} for your account right now.`
          : `Your current available balance is ${koboToSpokenNaira(bal.availableBalanceKobo)}.`;
        return await this.finishTurn({
          utterance,
          replyText: reply,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
          containsSensitiveInfo: true,
        });
      }
      case 'reject_or_correct': {
        if (this.draft?.preview && this.banking.invalidateConfirmation) {
          await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
        }
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        if (this.draft?.beneficiary && !this.draft.candidateMatches) {
          const amountNote = this.draft.amountKobo ? ` for ${koboToSpokenNaira(this.draft.amountKobo)}` : '';
          this.draft = { amountKobo: this.draft.amountKobo };
          return await this.finishTurn({
            utterance,
            replyText: pidgin
              ? `Okay, who you wan send money to${amountNote}?`
              : `No problem. Who would you like to send money to${amountNote}?`,
            nextState: 'awaiting_clarification',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        this.draft = null;
        return await this.finishTurn({
          utterance,
          replyText: pidgin ? 'Okay, make we change am. Tell me who or how much you mean.' : 'Got it. Tell me what you meant instead.',
          nextState: 'awaiting_clarification',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'cancel_or_stop': {
        if (this.conversationActive) {
          await this.clearTransferDraft();
        } else {
          await this.cancelCurrentInteraction();
        }
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG' || detectNigerianPidgin(utterance);
        return await this.finishTurn({
          utterance,
          replyText: this.conversationActive
            ? pidgin
              ? 'Okay, I don cancel am. Wetin else you wan do?'
              : 'Okay, cancelled that. What would you like to do next?'
            : pidgin
              ? 'Okay, I don cancel am. Na you get control.'
              : 'Action cancelled. You are still in control.',
          nextState: 'cancelled',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'start_again': {
        if (this.draft?.preview && this.banking.invalidateConfirmation) {
          await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
        }
        this.draft = null;
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        return await this.finishTurn({
          utterance,
          replyText: pidgin
            ? 'Okay, make we start afresh. Tell me wetin you wan do, like checking balance or sending money.'
            : 'Starting fresh. Tell me what you would like to do, such as checking your balance or sending money.',
          nextState: 'idle',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'repeat_last': {
        const text = this.lastReply || this.screenContext.summary;
        return await this.finishTurn({
          utterance,
          replyText: text,
          containsSensitiveInfo: this.lastReplyIsSensitive,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'speak_slower': {
        const nextRate = Math.max(0.65, Number((this.preferences.speechRate - 0.15).toFixed(2)));
        this.updatePreferences({ speechRate: nextRate });
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        return await this.finishTurn({
          utterance,
          replyText: pidgin
            ? `Okay, I go talk slow small now. Speech speed don reach ${Math.round(nextRate * 100)} percent.`
            : `I will speak slower now. Speech speed set to ${Math.round(nextRate * 100)} percent.`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'switch_language': {
        this.updatePreferences({ preferredLanguage: intent.language });
        const replyText =
          intent.language === 'pcm-NG'
            ? 'No wahala, I go dey respond for Nigerian Pidgin now. Wetin you wan do?'
            : 'Switched to Nigerian English. How can I help you today?';
        return await this.finishTurn({
          utterance,
          replyText,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'update_preference': {
        this.updatePreferences(intent.patch);
        return await this.finishTurn({
          utterance,
          replyText: intent.confirmationText,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'where_am_i': {
        return await this.finishTurn({
          utterance,
          replyText: `You are on ${this.screenContext.title}. ${this.screenContext.summary}`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'what_can_i_do': {
        return await this.finishTurn({
          utterance,
          replyText: `On ${this.screenContext.title}, you can: ${this.screenContext.availableActions.join(', ')}.`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'what_next': {
        const hint =
          this.screenContext.validationError
            ? `First, fix this issue: ${this.screenContext.validationError}`
            : this.screenContext.nextStepHint ??
              `You can ${this.screenContext.availableActions[0] ?? 'choose an action on this screen'}.`;
        return await this.finishTurn({
          utterance,
          replyText: hint,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'read_screen': {
        const errPart = this.screenContext.validationError ? ` Notice: ${this.screenContext.validationError}.` : '';
        return await this.finishTurn({
          utterance,
          replyText: `${this.screenContext.title}. ${this.screenContext.summary}.${errPart} Available actions: ${this.screenContext.availableActions.join(', ')}.`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'navigate_back': {
        this.navigation?.goBack();
        return await this.finishTurn({
          utterance,
          replyText: 'Going back to the previous screen.',
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'navigate_home': {
        this.navigation?.goHome();
        return await this.finishTurn({
          utterance,
          replyText: 'Taking you to the home dashboard. From here you can check your balance, send money, or view recent activity.',
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'navigate_screen': {
        if (intent.target === 'budgets') this.assertCapability('budgeting', 'budgeting');
        if (intent.target === 'insights') this.assertCapability('insights', 'spending insights');
        if (intent.target === 'airtime') this.assertCapability('airtime', 'airtime purchases');
        if (intent.target === 'bills') this.assertCapability('bill_payment', 'bill payments');
        if (intent.target === 'beneficiaries') this.assertCapability('beneficiaries', 'saved beneficiaries');
        this.navigation?.navigate(intent.target);
        return await this.finishTurn({
          utterance,
          replyText: `Opening ${intent.target}. Ask "What can I do here?" anytime for guidance.`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'check_balance': {
        this.assertCapability('balance_enquiry', 'balance enquiries');
        const accounts = await this.banking.getAccounts();
        const primary = accounts[0];
        if (!primary) {
          throw new FinSightError({ code: 'NOT_FOUND', message: 'No account available' });
        }
        const bal = await this.banking.getBalance(primary.id);
        const isPidgin = this.preferences.preferredLanguage === 'pcm-NG' || /\b(abeg|dey|wetin|remain)\b/i.test(utterance);
        const reply = isPidgin
          ? `You get ${koboToSpokenNaira(bal.availableBalanceKobo)} for your account. Wetin you wan do?`
          : `Your balance is ${koboToSpokenNaira(bal.availableBalanceKobo)}. What would you like to do?`;
        return await this.finishTurn({
          utterance,
          replyText: reply,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
          containsSensitiveInfo: true,
        });
      }
      case 'read_account_number': {
        this.assertCapability('balance_enquiry', 'account details');
        const accounts = await this.banking.getAccounts();
        const primary = accounts[0];
        if (!primary) {
          throw new FinSightError({ code: 'NOT_FOUND', message: 'No account available' });
        }
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        const reply = pidgin
          ? `Your FinSight simulated account number na ${primary.accountNumber}. Note say dis account na demo only, no be real bank account.`
          : `Your simulated FinSight account number is ${primary.accountNumber}. Reminder: this is a demo account not connected to real banking networks.`;
        return await this.finishTurn({
          utterance,
          replyText: reply,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
          containsSensitiveInfo: true,
        });
      }
      case 'hear_receipt': {
        if (this.lastCompletedTransfer) {
          return await this.finishTurn({
            utterance,
            replyText: this.lastCompletedTransfer.receiptSummaryText,
          containsSensitiveInfo: true,
            nextState: 'completed',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        const latest = (await this.banking.getTransactions({ limit: 1 }))[0];
        const msg = latest
          ? `Latest transaction receipt: ${latest.direction === 'credit' ? 'Received' : 'Sent'} ${koboToSpokenNaira(latest.amountKobo)} ${latest.direction === 'credit' ? 'from' : 'to'} ${latest.counterpartyName}. Reference ${latest.reference}. Status ${latest.state}.`
          : 'No transaction receipt is available yet.';
        return await this.finishTurn({
          utterance,
          replyText: msg,
          containsSensitiveInfo: true,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'transaction_history': {
        this.assertCapability('transaction_history', 'transaction history');
        const txs = await this.banking.getTransactions({
          direction: intent.direction ?? 'all',
          limit: intent.limit ?? 5,
          searchQuery: intent.query,
          ...nigerianTransactionDateRange(intent.timeframe),
        });
        if (txs.length === 0) {
          return await this.finishTurn({
            utterance,
            replyText: 'I found no matching transactions in your recent history.',
            nextState: 'completed',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        const shown = txs.slice(0, intent.limit ?? 3);
        const summaryLines = shown.map(
          (t) =>
            `${t.direction === 'credit' ? 'Received' : 'Sent'} ${koboToSpokenNaira(t.amountKobo)} ${t.direction === 'credit' ? 'from' : 'to'} ${t.counterpartyName}`,
        );
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        const intro =
          shown.length === 1
            ? pidgin
              ? `Your last transaction: ${summaryLines[0]}.`
              : `Your latest transaction: ${summaryLines[0]}.`
            : pidgin
              ? `Your recent transactions: ${summaryLines.join('. ')}.`
              : `Recent transactions: ${summaryLines.join('. ')}.`;
        return await this.finishTurn({
          utterance,
          replyText: intro,
          containsSensitiveInfo: true,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
          transactions: txs,
        });
      }
      case 'spending_summary': {
        this.assertCapability('insights', 'spending summaries');
        if (!this.banking.getSpendingSummary) {
          throw new FinSightError({ code: 'CAPABILITY_UNSUPPORTED', message: 'Spending summary unavailable' });
        }
        const summary = await this.banking.getSpendingSummary(intent.period ?? 'monthly');
        const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
        let reply = pidgin
          ? `Make I check ${summary.periodLabel.toLowerCase()}: you don spend ${koboToSpokenNaira(summary.totalSpentKobo)}.`
          : summary.narrativeSummary;
        if (intent.askBiggest && summary.highestCategory) {
          reply = pidgin
            ? `Wetin chop pass ${summary.periodLabel.toLowerCase()} na ${summary.highestCategory.category} at ${koboToSpokenNaira(summary.highestCategory.amountKobo)}, ${summary.highestCategory.percentage} percent of your spending.`
            : `Your biggest expense ${summary.periodLabel.toLowerCase()} is ${summary.highestCategory.category} at ${koboToSpokenNaira(summary.highestCategory.amountKobo)}, which is ${summary.highestCategory.percentage} percent of your total spending.`;
        } else if (intent.category) {
          const catMatch = summary.categories.find((c) => c.category.toLowerCase().includes(intent.category!.toLowerCase()));
          reply = catMatch
            ? pidgin
              ? `You don spend ${koboToSpokenNaira(catMatch.amountKobo)} for ${catMatch.category} (${catMatch.percentage} percent ${summary.periodLabel.toLowerCase()}).`
              : `You spent ${koboToSpokenNaira(catMatch.amountKobo)} on ${catMatch.category} (${catMatch.percentage} percent of your spending ${summary.periodLabel.toLowerCase()}).`
            : pidgin
              ? `No spending record dey for ${intent.category} ${summary.periodLabel.toLowerCase()}.`
              : `You have no recorded spending on ${intent.category} ${summary.periodLabel.toLowerCase()}.`;
        }
        return await this.finishTurn({
          utterance,
          replyText: reply,
          containsSensitiveInfo: true,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'savings_status': {
        this.assertCapability('budgeting', 'savings goals');
        if (!this.banking.getSavingsGoals) {
          throw new FinSightError({ code: 'CAPABILITY_UNSUPPORTED', message: 'Savings goals unavailable' });
        }
        const goals = await this.banking.getSavingsGoals();
        const totalSaved = goals.reduce((acc, g) => acc + g.savedKobo, 0);
        const goalSummary = goals.map((g) => `${g.title}: ${koboToSpokenNaira(g.savedKobo)} of ${koboToSpokenNaira(g.targetKobo)}`).join('. ');
        return await this.finishTurn({
          utterance,
          replyText: `You have saved ${koboToSpokenNaira(totalSaved)} across ${goals.length} goals. ${goalSummary}.`,
          nextState: 'completed',
          containsSensitiveInfo: true,
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'budget_status': {
        this.assertCapability('budgeting', 'budgets');
        if (!this.banking.getBudgets) {
          throw new FinSightError({ code: 'CAPABILITY_UNSUPPORTED', message: 'Budgets unavailable' });
        }
        const budgets = await this.banking.getBudgets();
        const alerts = budgets
          .map((b) => ({ ...b, pct: Math.round((b.spentKobo / b.limitKobo) * 100) }))
          .filter((b) => b.pct >= b.alertThresholdPercent);
        const msg =
          alerts.length > 0
            ? `Budget alert: ${alerts.map((a) => `You have used ${a.pct} percent of your ${a.category} budget`).join('. ')}.`
            : `All ${budgets.length} monthly budgets are currently below your alert thresholds.`;
        return await this.finishTurn({
          utterance,
          replyText: msg,
          containsSensitiveInfo: true,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'explain_transaction': {
        const tx = this.screenContext.selectedTransaction ?? (await this.banking.getTransactions({ limit: 1 }))[0];
        if (!tx) {
          return await this.finishTurn({
            utterance,
            replyText: 'There is no transaction selected to explain yet.',
            nextState: 'completed',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        const verb = tx.direction === 'credit' ? 'received from' : 'sent to';
        const reply = `This transaction is ${koboToSpokenNaira(tx.amountKobo)} ${verb} ${tx.counterpartyName} for ${tx.narration}. Its status is ${tx.state} with reference ${tx.reference}.`;
        return await this.finishTurn({
          utterance,
          replyText: reply,
          containsSensitiveInfo: true,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'explain_term': {
        const low = intent.term.toLowerCase();
        const key = Object.keys(FINANCIAL_TERMS).find((k) => low.includes(k));
        const explanation =
          (key ? FINANCIAL_TERMS[key] : undefined) ??
          'Available balance is what you can spend immediately, while saved beneficiaries are trusted recipients you have stored.';
        return await this.finishTurn({
          utterance,
          replyText: explanation,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'buy_airtime': {
        this.assertCapability('airtime', 'airtime purchases');
        this.navigation?.navigate('airtime', {
          amountKobo: intent.amountKobo ? String(intent.amountKobo) : '',
          network: intent.network ?? '',
        });
        return await this.finishTurn({
          utterance,
          replyText: 'Opening airtime purchase. Choose your network, phone number, and amount to review.',
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'update_draft_amount': {
        this.assertCapability('transfer', 'money transfers');
        if (!this.draft) {
          return await this.finishTurn({
            utterance,
            replyText: 'There is no active transfer draft to update. Say who you want to send money to.',
            nextState: 'awaiting_clarification',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        if (this.draft.preview && this.banking.invalidateConfirmation) {
          await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
        }
        this.draft.preview = undefined;
        this.draft.amountKobo = intent.amountKobo;
        const matches = this.draft.candidateMatches;
        if (matches && matches.length > 1) {
          const choices = matches.map((m, i) => [i + 1, m.name, m.bankName].join(' ')).join(', ');
          const amount = koboToSpokenNaira(intent.amountKobo);
          return this.finishTurn({
            utterance, replyText: this.preferences.preferredLanguage === 'pcm-NG'
              ? 'Okay, na ' + amount + '. Which person? ' + choices
              : 'Amount updated to ' + amount + '. Which recipient? ' + choices,
            nextState: 'awaiting_clarification', clarificationOptions: matches,
            containsSensitiveInfo: true, isFallback: false, providerLabel: 'Deterministic Core', startMs, speakReply,
          });
        }
        return await this.advanceTransferDraft(startMs, speakReply, intent.confusableWarning);
      }
      case 'update_draft_recipient': {
        this.assertCapability('transfer', 'money transfers');
        if (this.draft?.preview && this.banking.invalidateConfirmation) {
          await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
        }
        this.draft = { amountKobo: this.draft?.amountKobo };
        return await this.resolveRecipientIntoDraft(intent.recipientQuery, startMs, speakReply);
      }
      case 'provide_account_details': {
        this.assertCapability('transfer', 'money transfers');
        this.draft = this.draft ?? {};
        if (intent.accountNumber) this.draft.accountNumber = intent.accountNumber;
        if (intent.bankCode) {
          this.draft.bankCode = intent.bankCode;
          this.draft.bankName = intent.bankName;
        }
        this.draft.awaitingNewAccountDetails = true;
        return await this.advanceNewBeneficiaryDraft(startMs, speakReply);
      }
      case 'initiate_transfer': {
        this.assertCapability('transfer', 'money transfers');
        if (this.draft?.preview && this.banking.invalidateConfirmation) {
          await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
        }
        this.draft = {
          amountKobo: intent.amountKobo,
          accountNumber: intent.accountNumber,
          bankCode: intent.bankCode,
          bankName: intent.bankName,
        };
        if (requestsNewRecipient(utterance) || intent.accountNumber || (intent.bankCode && !intent.recipientQuery)) {
          this.draft.awaitingNewAccountDetails = true;
          return await this.advanceNewBeneficiaryDraft(startMs, speakReply, intent.confusableWarning);
        }
        if (!intent.recipientQuery) {
          return await this.finishTurn({
            utterance,
            replyText: 'Who would you like to send money to? Say their name, or say new recipient and I’ll ask for their bank.',
            nextState: 'awaiting_clarification',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        return await this.resolveRecipientIntoDraft(
          intent.recipientQuery,
          startMs,
          speakReply,
          intent.confusableWarning,
        );
      }
      case 'confirm_action': {
        if (this.draft?.preview) {
          this.emit({ type: 'transfer_review_ready', preview: this.draft.preview });
          this.emit({ type: 'transfer_auth_requested', preview: this.draft.preview });
          return await this.finishTurn({
            utterance,
            replyText: 'Select Review transfer to check the details. Enter your PIN only on the secure keypad.',
            pauseAfterReply: true,
            nextState: 'awaiting_confirmation',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
            preview: this.draft.preview,
          });
        }
        return await this.finishTurn({
          utterance,
          replyText: 'There is nothing waiting for confirmation right now.',
          nextState: 'idle',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
    }
  }

  private async resolveRecipientIntoDraft(
    query: string,
    startMs: number,
    speakReply: boolean,
    confusableWarning?: string,
  ): Promise<AssistantTurnResult> {
    const beneficiaries = await this.banking.getBeneficiaries();
    const q = query.trim().toLowerCase();
    if (!q) return this.advanceTransferDraft(startMs, speakReply);
    const requestedBank = this.draft?.bankCode;
    const matches = beneficiaries.filter(
      (b) => (!requestedBank || b.bankCode === requestedBank) && (
        b.name.toLowerCase().includes(q) || (b.alias?.toLowerCase().includes(q) ?? false)),
    );

    if (matches.length === 0) {
      // Complete conversational new-beneficiary flow instead of forcing visual screen hunting
      this.draft = {
        ...this.draft,
        candidateMatches: undefined,
        beneficiary: undefined,
        pendingNewRecipientName: query,
        awaitingNewAccountDetails: true,
      };
      return await this.finishTurn({
        utterance: query,
        replyText: `I did not find "${query}" in your saved beneficiaries. To pay a new recipient, tell me their Nigerian bank and 10-digit account number.`,
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
      });
    }

    if (matches.length > 1) {
      this.draft = { ...this.draft, candidateMatches: matches };
      const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
      const optionsText = matches
        .map((m, idx) => `${idx + 1}: ${m.name} at ${m.bankName}`)
        .join(', or ');
      const amountLead =
        pidgin && this.draft?.amountKobo
          ? `You wan send ${koboToSpokenNaira(this.draft.amountKobo)} give ${query}. Which ${query}? `
          : pidgin
            ? `I found ${matches.length} people named ${query}. `
            : `I found ${matches.length} people named ${query}. `;
      const ending = pidgin ? 'Talk the full name or number.' : 'Which one?';
      return await this.finishTurn({
        utterance: query,
        replyText: `${amountLead}${optionsText}. ${ending}`,
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
        clarificationOptions: matches,
        containsSensitiveInfo: true,
      });
    }

    this.draft = { ...this.draft, beneficiary: matches[0], candidateMatches: undefined };
    return await this.advanceTransferDraft(startMs, speakReply, confusableWarning);
  }

  private async advanceNewBeneficiaryDraft(
    startMs: number,
    speakReply: boolean,
    confusableWarning?: string,
  ): Promise<AssistantTurnResult> {
    if (!this.draft?.bankCode) {
      return await this.finishTurn({
        utterance: '',
        replyText: 'Which bank? Say FinSight, OPay, Kuda, GTBank, Access Bank, FirstBank, UBA or Zenith Bank.',
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
      });
    }
    if (!this.draft?.accountNumber) {
      return await this.finishTurn({
        utterance: '',
        replyText: `Got ${this.draft.bankName}. What is their 10-digit account number?`,
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
      });
    }

    const resolved = await this.banking.resolveBeneficiary({
      accountNumber: this.draft.accountNumber,
      bankCode: this.draft.bankCode,
    });
    this.draft.awaitingNewAccountDetails = false;
    this.draft.beneficiary = {
      id: resolved.beneficiaryId ?? `new_${resolved.accountNumber}`,
      name: resolved.accountName,
      accountNumber: resolved.accountNumber,
      bankCode: resolved.bankCode,
      bankName: resolved.bankName,
      isTrusted: resolved.isKnownBeneficiary,
    };

    return await this.advanceTransferDraft(startMs, speakReply, confusableWarning);
  }

  private async advanceTransferDraft(
    startMs: number,
    speakReply: boolean,
    confusableWarning?: string,
  ): Promise<AssistantTurnResult> {
    const ben = this.draft?.beneficiary;
    if (!ben) {
      return await this.finishTurn({
        utterance: '',
        replyText: 'Who would you like to send money to?',
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
      });
    }

    if (!this.draft?.amountKobo) {
      return await this.finishTurn({
        utterance: '',
        containsSensitiveInfo: true,
        replyText: `Verified ${ben.name} at ${ben.bankName}. How much would you like to send?`,
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
      });
    }

    const accounts = await this.banking.getAccounts();
    const sender = accounts[0];
    if (!sender) {
      throw new FinSightError({ code: 'NOT_FOUND', message: 'No sender account found' });
    }

    const preview = await this.banking.prepareTransfer({
      senderAccountId: sender.id,
      recipientAccountNumber: ben.accountNumber,
      recipientBankCode: ben.bankCode,
      recipientName: ben.name,
      amountKobo: this.draft.amountKobo,
      narration: this.draft.narration ?? 'Transfer',
    });

    this.draft.preview = preview;
    this.emit({ type: 'transfer_review_ready', preview });
    await this.coordinator.triggerHaptic('confirmation');

    const pidgin = this.preferences.preferredLanguage === 'pcm-NG';
    const confusableNotice = confusableWarning ? ` Please check well: ${confusableWarning}.` : '';
    const warningText =
      preview.warnings.length > 0 ? ` Safety notice: ${preview.warnings[0]?.message}` : '';

    const replyText = pidgin
      ? `Okay. You wan send ${koboToSpokenNaira(preview.amountKobo)} give ${preview.recipientName} at ${preview.recipientBankName}. ` +
        `The transfer charge na ${koboToSpokenNaira(preview.feeKobo)}, total ${koboToSpokenNaira(preview.totalDebitKobo)}.` +
        `${confusableNotice}${warningText} Make we continue?`
      : `Okay. You're sending ${koboToSpokenNaira(preview.amountKobo)} to ${preview.recipientName} at ${preview.recipientBankName}. ` +
        `The transfer fee is ${koboToSpokenNaira(preview.feeKobo)}, total ${koboToSpokenNaira(preview.totalDebitKobo)}.` +
        `${confusableNotice}${warningText} Would you like to continue?`;

    return await this.finishTurn({
      utterance: '',
      replyText,
      nextState: 'awaiting_confirmation',
      isFallback: false,
      providerLabel: 'Deterministic Core',
      startMs,
      speakReply,
      preview,
      containsSensitiveInfo: true,
    });
  }

  private matchClarificationChoice(utterance: string, candidates: Beneficiary[]): Beneficiary | undefined {
    const low = utterance.toLowerCase().trim().replace(/[.!?,]+$/, '');
    const choice = low.match(/^(?:(?:the|number|option) )?(first|one|second|two|[1-9]\d?)(?: one)?$/)?.[1];
    if (choice) {
      const index = ['first', 'one'].includes(choice) ? 0 : ['second', 'two'].includes(choice) ? 1 : Number(choice) - 1;
      return candidates[index];
    }
    const full = candidates.filter(c => low === c.name.toLowerCase());
    const matches = full.length ? full : candidates.filter(c => low === c.bankName.toLowerCase() || low === c.alias?.toLowerCase());
    return matches.length === 1 ? matches[0] : undefined;
  }

  private async handleValidatedLLMTools(
    llmRes: { replyText: string; toolCalls: AIToolCall[]; isFallback: boolean; providerLabel: string },
    utterance: string,
    startMs: number,
    speakReply: boolean,
  ): Promise<AssistantTurnResult> {
    const calls = llmRes?.toolCalls;
    const topic = getPublicFinanceTopic(utterance);
    if (topic && Array.isArray(calls) && calls.length === 0 && isPublicExplanation(llmRes.replyText)) {
      return this.finishTurn({
        utterance, replyText: llmRes.replyText.trim(), nextState: 'completed',
        isFallback: llmRes.isFallback === true, providerLabel: 'Financial education', startMs, speakReply,
      });
    }
    // Only a single, shaped proposal may enter a local flow. The model never selects a route or confirms.
    const tool = !topic && Array.isArray(calls) && calls.length === 1 ? calls[0] : undefined;
    const args = tool?.args;
    if (tool && args && typeof args === 'object' && !Array.isArray(args)) {
      const keys = Object.keys(args);
      if (tool.name === 'getAccountBalance' && keys.length === 0 && /\b(balance|funds)\b/i.test(utterance)) {
        return this.handleDeterministicIntent({ type: 'check_balance' }, utterance, startMs, speakReply);
      }
      if (tool.name === 'getTransactionHistory' && keys.every(key => key === 'limit') &&
          /\b(transactions?|history|payments?)\b/i.test(utterance)) {
        const limit = args.limit ?? 5;
        if (typeof limit === 'number' && Number.isInteger(limit) && limit >= 1 && limit <= 20) {
          return this.handleDeterministicIntent({ type: 'transaction_history', limit }, utterance, startMs, speakReply);
        }
      }
      if (tool.name === 'prepareTransfer' && keys.length === 2) {
        const { amountNaira, recipientName } = args;
        const amount = typeof amountNaira === 'number' || typeof amountNaira === 'string' ? String(amountNaira) : '';
        const amountKobo = /^\d{1,9}(?:\.\d{1,2})?$/.test(amount) ? parseSpokenNairaAmount(amount).amountKobo : undefined;
        if (amountKobo && parseSpokenNairaAmount(utterance).amountKobo === amountKobo &&
            typeof recipientName === 'string' && /^[\p{L}][\p{L} '-]{1,59}$/u.test(recipientName) &&
            utterance.toLowerCase().includes(recipientName.toLowerCase())) {
          return this.handleDeterministicIntent({ type: 'initiate_transfer', amountKobo, recipientQuery: recipientName },
            utterance, startMs, speakReply);
        }
      }
    }
    return this.finishTurn({
      utterance, replyText: 'I could not verify that request. You can check your balance, view activity or start a transfer.',
      nextState: 'completed', isFallback: true, providerLabel: 'Local fallback', startMs, speakReply,
    });
  }

  private async finishTurn(params: {
    utterance: string;
    replyText: string;
    nextState: VoiceState;
    isFallback: boolean;
    providerLabel: string;
    startMs: number;
    speakReply: boolean;
    containsSensitiveInfo?: boolean;
    pauseAfterReply?: boolean;
    preview?: TransferPreview;
    clarificationOptions?: Beneficiary[];
    transactions?: Transaction[];
  }): Promise<AssistantTurnResult> {
    if (this.disposed) return this.endedSessionResult();
    this.lastReply = params.replyText;
    this.lastReplyIsSensitive = params.containsSensitiveInfo ?? false;
    if (!params.containsSensitiveInfo && params.utterance) {
      this.recentTurns = [
        ...this.recentTurns,
        { role: 'user' as const, text: params.utterance.slice(0, 140) },
        { role: 'assistant' as const, text: params.replyText.slice(0, 220) },
      ].slice(-8);
    }
    const latencyMs = Date.now() - params.startMs;
    this.voiceStateMachine.updateRuntimeSnapshot({
      intentRecognitionResult: `${params.providerLabel} -> ${params.nextState}`,
    });
    this.voiceStateMachine.transition(params.nextState);
    this.emit({
      type: 'assistant_reply',
      replyText: params.replyText,
      isFallback: params.isFallback,
      providerLabel: params.providerLabel,
      latencyMs,
    });
    this.analytics?.track('assistant_turn', {
      state: params.nextState,
      isFallback: params.isFallback,
      latencyMs,
    });

    const shouldContinueListening =
      !params.pauseAfterReply &&
      this.preferences.autoContinueListening &&
      !this.screenContext.requiresAuth &&
      (params.nextState === 'completed' ||
        params.nextState === 'awaiting_clarification' ||
        params.nextState === 'awaiting_confirmation' ||
        (params.nextState === 'cancelled' && this.conversationActive));

    if (params.speakReply) {
      await this.coordinator.announce({
        text: params.replyText,
        priority: 'interrupt',
        containsSensitiveInfo: params.containsSensitiveInfo ?? false,
      });
    }

    return {
      transcript: params.utterance,
      replyText: params.replyText,
      voiceState: params.nextState,
      isFallback: params.isFallback,
      providerLabel: params.providerLabel,
      latencyMs,
      shouldContinueListening,
      containsSensitiveInfo: params.containsSensitiveInfo,
      preview: params.preview,
      clarificationOptions: params.clarificationOptions,
      transactions: params.transactions,
    };
  }

  private endedSessionResult(): AssistantTurnResult {
    return {
      replyText: 'This session has ended.',
      voiceState: 'idle',
      isFallback: false,
      providerLabel: 'Deterministic Core',
      latencyMs: 0,
      shouldContinueListening: false,
    };
  }
}
