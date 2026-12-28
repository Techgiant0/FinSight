export type FinSightErrorCode =
  | 'INVALID_INPUT'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INSUFFICIENT_BALANCE'
  | 'AMBIGUOUS_BENEFICIARY'
  | 'INVALID_STATE_TRANSITION'
  | 'CONFIRMATION_EXPIRED'
  | 'CONFIRMATION_INVALIDATED'
  | 'CONFIRMATION_ALREADY_USED'
  | 'DUPLICATE_IDEMPOTENCY_KEY'
  | 'PIN_INVALID'
  | 'PIN_NOT_CONFIGURED'
  | 'PIN_LOCKED'
  | 'CAPABILITY_UNSUPPORTED'
  | 'AI_UNAVAILABLE'
  | 'AI_VALIDATION_FAILED'
  | 'SPEECH_PERMISSION_DENIED'
  | 'SPEECH_RECOGNITION_FAILED'
  | 'NETWORK_TIMEOUT'
  | 'RECONCILIATION_MISMATCH'
  | 'INTERNAL_ERROR';

export class FinSightError extends Error {
  public readonly code: FinSightErrorCode;
  public readonly userMessage: string;
  public readonly recoverable: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(params: {
    code: FinSightErrorCode;
    message: string;
    userMessage?: string;
    recoverable?: boolean;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.name = 'FinSightError';
    this.code = params.code;
    this.userMessage = params.userMessage ?? params.message;
    this.recoverable = params.recoverable ?? true;
    this.details = params.details;
  }
}

export type AppLanguage = 'en-NG' | 'pcm-NG' | 'yo-NG' | 'ha-NG' | 'ig-NG';
export type SupportedPrototypeLanguage = 'en-NG' | 'pcm-NG';

export type InteractionMode = 'standard' | 'low_vision' | 'voice_first';
export type ThemeMode = 'light' | 'dark' | 'system';

export interface AccessibilityPreferences {
  interactionMode: InteractionMode;
  themeMode: ThemeMode;
  highContrast: boolean;
  fontScale: number; // 1.0 (default) to 1.45
  reducedMotion: boolean;
  speechRate: number; // 0.6 to 1.5
  preferredLanguage: SupportedPrototypeLanguage;
  autoDetectLanguage: boolean;
  preferredVoiceId?: string;
  futureLanguagePreference?: AppLanguage;
  hapticsEnabled: boolean;
  listeningSoundsEnabled: boolean;
  autoReadBalance: boolean;
  autoReadTransactions: boolean;
  speakSensitiveInfo: boolean;
  headphoneOnlyAudio: boolean;
  assistantSpeechEnabled: boolean;
  hideBalancesVisually: boolean;
  longerSpeechPauses?: boolean;
  spokenPaymentAlerts?: boolean;
  autoContinueListening: boolean;
  spokenGuidanceEnabled: boolean;
  hasCompletedFirstLaunch: boolean;
}

export const DEFAULT_ACCESSIBILITY_PREFERENCES: AccessibilityPreferences = {
  interactionMode: 'standard',
  themeMode: 'light',
  highContrast: false,
  fontScale: 1.0,
  reducedMotion: false,
  speechRate: 0.95,
  preferredLanguage: 'en-NG',
  autoDetectLanguage: true,
  hapticsEnabled: true,
  listeningSoundsEnabled: true,
  autoReadBalance: false,
  autoReadTransactions: false,
  speakSensitiveInfo: false,
  headphoneOnlyAudio: false,
  assistantSpeechEnabled: true,
  hideBalancesVisually: false,
  autoContinueListening: true,
  spokenGuidanceEnabled: false,
  hasCompletedFirstLaunch: false,
};

