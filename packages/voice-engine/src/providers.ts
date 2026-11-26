import type { AppLanguage, SupportedPrototypeLanguage } from '@finsight/shared-types';

export type VoiceState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'awaiting_clarification'
  | 'awaiting_confirmation'
  | 'completed'
  | 'cancelled'
  | 'error';

export type HapticPattern =
  | 'listening_start'
  | 'success'
  | 'error'
  | 'confirmation'
  | 'completed';

export interface STTCallbacks {
  onPartialResult?: (transcript: string) => void;
  onFinalResult: (transcript: string) => void;
  onError: (message: string, code?: 'PERMISSION_DENIED' | 'NO_SPEECH' | 'UNAVAILABLE') => void;
}

export interface STTProvider {
  readonly id: string;
  isAvailable(): Promise<boolean>;
  requestPermission(): Promise<boolean>;
  startListening(language: SupportedPrototypeLanguage, callbacks: STTCallbacks): Promise<void>;
  stopListening(): Promise<void>;
  abort(): Promise<void>;
}

export interface TTSSpeakOptions {
  language?: AppLanguage;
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

