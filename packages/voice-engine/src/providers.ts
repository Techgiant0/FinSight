import type { AppLanguage, SupportedPrototypeLanguage } from '@finsight/shared-types';

export type VoiceState =
  | 'idle'
  | 'requesting_permission'
  | 'initializing'
  | 'listening'
  | 'speech_detected'
  | 'transcribing'
  | 'processing'
  | 'speaking'
  | 'awaiting_follow_up'
  | 'awaiting_clarification'
  | 'awaiting_confirmation'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'error'
  | 'unavailable';

export type HapticPattern =
  | 'listening_start'
  | 'success'
  | 'error'
  | 'confirmation'
  | 'completed';

export type STTErrorCode =
  | 'PERMISSION_DENIED'
  | 'NO_SPEECH'
  | 'UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'AUTH_REQUIRED';

export interface STTCallbacks {
  onListeningStart?: () => void;
  onSpeechDetected?: () => void;
  onVolumeChange?: (normalizedLevel0to1: number) => void;
  onTranscribing?: () => void;
  onPartialResult?: (transcript: string) => void;
  onFinalResult: (transcript: string) => void;
  onError: (message: string, code?: STTErrorCode) => void;
}

export interface STTListenOptions {
  playCue?: boolean;
  purpose?: 'standard' | 'onboarding';
}

export interface STTProvider {
  readonly id: string;
  readonly mode?: 'native_streaming' | 'audio_recording' | 'unavailable';
  isAvailable(): Promise<boolean>;
  requestPermission(): Promise<boolean>;
  getPermissionStatus?(): Promise<'granted' | 'denied' | 'undetermined'>;
  prewarm?(): Promise<void>;
  startListening(language: SupportedPrototypeLanguage, callbacks: STTCallbacks, options?: STTListenOptions): Promise<void>;
  stopListening(): Promise<void>;
  abort(): Promise<void>;
}

export interface TTSVoiceInfo {
  identifier: string;
  name: string;
  language: string;
  quality?: string;
}

export interface TTSVoiceSummary {
  installedVoicesCount: number;
  hasGenuineNigerianVoice: boolean;
  selectedVoiceId?: string;
  selectedVoiceName?: string;
  selectedVoiceLocale: string;
  recommendation: string;
}

export interface TTSSpeakOptions {
  language?: AppLanguage;
  voiceId?: string;
  rate?: number;
  pitch?: number;
  onStart?: () => void;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: (err: Error) => void;
}

export interface TTSProvider {
  readonly id: string;
  speak(text: string, options?: TTSSpeakOptions): Promise<void>;
  stop(): Promise<void>;
  isSpeaking(): Promise<boolean>;
  waitForIdle?(timeoutMs?: number): Promise<void>;
  onPlaybackComplete?(listener: () => void): () => void;
  getAvailableVoices?(): Promise<TTSVoiceInfo[]>;
  getActiveVoiceSummary?(preferredVoiceId?: string): Promise<TTSVoiceSummary>;
}

export interface HapticsProvider {
  trigger(pattern: HapticPattern): Promise<void>;
}

export interface AnalyticsProvider {
  track(event: string, properties?: Record<string, string | number | boolean>): void;
}

export interface AIToolCall {
  name:
    | 'getAccountBalance'
    | 'getTransactionHistory'
    | 'searchTransactions'
    | 'getTransactionDetails'
    | 'findBeneficiary'
    | 'resolveBankAccount'
    | 'prepareTransfer'
    | 'getTransferStatus'
    | 'getSpendingSummary'
    | 'getBudgetStatus'
    | 'explainFinancialTerm'
    | 'navigateToScreen'
    | 'updateAccessibilityPreference';
  args: Record<string, unknown>;
}

export interface LLMRequestContext {
  utterance: string;
  language: SupportedPrototypeLanguage;
  currentScreenId: string;
  currentScreenTitle: string;
  availableScreenActions: string[];
  supportedCapabilities: string[];
  recentTurns: Array<{ role: 'user' | 'assistant'; text: string }>;
  pendingDraft?: {
    recipientName?: string;
    amountNaira?: string;
    bankName?: string;
  };
}

export interface LLMResponse {
  replyText: string;
  toolCalls: AIToolCall[];
  isFallback: boolean;
  providerLabel: string;
  latencyMs: number;
}

export interface LLMProvider {
  readonly id: string;
  isAvailable(): Promise<boolean>;
  interpret(context: LLMRequestContext): Promise<LLMResponse>;
}
