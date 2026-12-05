import type { AccessibilityPreferences } from '@finsight/shared-types';
import { formatSpeechForNigerianLocale } from './pronunciation.ts';
import type { HapticsProvider, TTSProvider } from './providers.ts';

export type AnnouncementPriority = 'polite' | 'assertive' | 'interrupt';

export interface AnnouncementRequest {
  text: string;
  priority?: AnnouncementPriority;
  containsSensitiveInfo?: boolean;
  /** True when the message is already announced natively by TalkBack accessibilityLiveRegion */
  handledByScreenReader?: boolean;
  onDone?: () => void;
}

/**
 * Coordinates FinSight's TTS speech, Android TalkBack screen reader, and Haptics
 * so assistive technologies do not speak over each other unnecessarily.
 */
export class AnnouncementCoordinator {
  private tts: TTSProvider;
  private haptics?: HapticsProvider;
  private preferences: AccessibilityPreferences;
  private screenReaderEnabled = false;
  private lastSpokenText = '';
  private screenReaderAnnounceFn?: (text: string) => void;
  private speechGeneration = 0;

  constructor(params: {
    tts: TTSProvider;
    haptics?: HapticsProvider;
    preferences: AccessibilityPreferences;
    screenReaderAnnounceFn?: (text: string) => void;
  }) {
    this.tts = params.tts;
    this.haptics = params.haptics;
    this.preferences = params.preferences;
    this.screenReaderAnnounceFn = params.screenReaderAnnounceFn;
  }

  public updatePreferences(preferences: AccessibilityPreferences): void {
    this.preferences = preferences;
  }

  public setScreenReaderEnabled(enabled: boolean): void {
    this.screenReaderEnabled = enabled;
  }

  public getLastSpokenText(): string {
    return this.lastSpokenText;
  }

  public async stopAllSpeech(): Promise<void> {
    this.speechGeneration += 1;
    await this.tts.stop();
  }

  public async announce(request: AnnouncementRequest): Promise<void> {
    if (request.containsSensitiveInfo && !this.preferences.speakSensitiveInfo) {
      // Respect privacy preference: do not speak sensitive details aloud unless permitted
      return;
    }

    this.lastSpokenText = request.text;
    const gen = ++this.speechGeneration;

    if (request.priority === 'interrupt') {
      await this.tts.stop();
    }

    if (gen !== this.speechGeneration) return;

    // Avoid double-speaking when TalkBack is active and UI live-region already handles it
    if (this.screenReaderEnabled && request.handledByScreenReader) {
      request.onDone?.();
      return;
    }

    // If TalkBack is active and assistant speech is disabled, route through TalkBack announcement
    if (this.screenReaderEnabled && !this.preferences.assistantSpeechEnabled) {
      this.screenReaderAnnounceFn?.(request.text);
      request.onDone?.();
      return;
    }

    if (!this.preferences.assistantSpeechEnabled) {
      request.onDone?.();
      return;
    }

    const speechText = formatSpeechForNigerianLocale(request.text, this.preferences.preferredLanguage);
    await this.tts.speak(speechText, {
      language: this.preferences.preferredLanguage,
      voiceId: this.preferences.preferredVoiceId,
      rate: this.preferences.speechRate,
      onDone: () => {
        if (gen === this.speechGeneration) {
          request.onDone?.();
        }
      },
    });
  }

  public async triggerHaptic(pattern: Parameters<HapticsProvider['trigger']>[0]): Promise<void> {
    if (!this.preferences.hapticsEnabled || !this.haptics) return;
    await this.haptics.trigger(pattern);
  }
}
