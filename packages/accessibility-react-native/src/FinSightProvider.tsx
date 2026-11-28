import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  type AssistantTurnResult,
  FinSightSDK,
  type FinSightSDKConfig,
  type ScreenContext,
} from '@finsight/accessibility-core';
import type { TransferPreview } from '@finsight/banking-contracts';
import { resolveThemePalette, type ThemePalette } from '@finsight/design-system';
import type { AccessibilityPreferences } from '@finsight/shared-types';
import type { VoiceState } from '@finsight/voice-engine';

interface FinSightContextValue {
  sdk: FinSightSDK;
  preferences: AccessibilityPreferences;
  palette: ThemePalette;
  voiceState: VoiceState;
  lastTurn: AssistantTurnResult | null;
  pendingReview: TransferPreview | null;
  isScreenReaderActive: boolean;
  isNativeSpeechAvailable: boolean;
  updatePreferences: (patch: Partial<AccessibilityPreferences>) => void;
  registerScreen: (context: ScreenContext) => void;
  sendUtterance: (text: string, speakReply?: boolean) => Promise<AssistantTurnResult>;
  clearPendingReview: () => void;
  toggleTheme: () => void;
}

const FinSightReactContext = createContext<FinSightContextValue | null>(null);

export interface FinSightProviderProps {
  config: Omit<FinSightSDKConfig, 'screenReaderAnnounceFn'>;
  children: React.ReactNode;
}

export function FinSightProvider({ config, children }: FinSightProviderProps) {
  const sdk = useMemo(
    () =>
      FinSightSDK.init({
        ...config,
        screenReaderAnnounceFn: (text) => {
          AccessibilityInfo.announceForAccessibility(text);
        },
      }),
    [config],
  );

  const [preferences, setPreferences] = useState<AccessibilityPreferences>(() => sdk.getPreferences());
  const [voiceState, setVoiceState] = useState<VoiceState>(() => sdk.voiceStateMachine.getState());
  const [lastTurn, setLastTurn] = useState<AssistantTurnResult | null>(null);
  const [pendingReview, setPendingReview] = useState<TransferPreview | null>(null);
  const [isScreenReaderActive, setIsScreenReaderActive] = useState(false);
  const [isNativeSpeechAvailable, setIsNativeSpeechAvailable] = useState(false);

  useEffect(() => {
    sdk.isNativeSpeechAvailable().then(setIsNativeSpeechAvailable).catch(() => setIsNativeSpeechAvailable(false));
    AccessibilityInfo.isScreenReaderEnabled()
      .then((enabled) => {
        setIsScreenReaderActive(enabled);
        sdk.coordinator.setScreenReaderEnabled(enabled);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', (enabled) => {
      setIsScreenReaderActive(enabled);
      sdk.coordinator.setScreenReaderEnabled(enabled);
    });
    const unsubSdk = sdk.subscribe((evt) => {
      if (evt.type === 'voice_state_changed') setVoiceState(evt.state);
      if (evt.type === 'preferences_updated') setPreferences(evt.preferences);
      if (evt.type === 'transfer_review_ready') setPendingReview(evt.preview);
    });
    return () => {
      sub.remove();
      unsubSdk();
    };
  }, [sdk]);

  const palette = useMemo(
    () =>
      resolveThemePalette({
        isDark: preferences.themeMode === 'dark',
        highContrast: preferences.highContrast,
      }),
    [preferences.themeMode, preferences.highContrast],
  );

  const updatePreferences = useCallback(
    (patch: Partial<AccessibilityPreferences>) => {
      sdk.updatePreferences(patch);
    },
    [sdk],
  );

  const registerScreen = useCallback(
    (ctx: ScreenContext) => {
      sdk.registerScreenContext(ctx);
      if (preferences.spokenGuidanceEnabled && !isScreenReaderActive) {
        // Speak concise orientation when user opted into spoken guidance (without overlapping TalkBack)
        void sdk.coordinator.announce({
          text: `${ctx.title}. ${ctx.nextStepHint ?? ctx.summary}`,
          priority: 'polite',
          handledByScreenReader: false,
        });
      }
    },
    [sdk, preferences.spokenGuidanceEnabled, isScreenReaderActive],
  );

  const sendUtterance = useCallback(
    async (text: string, speakReply = true) => {
      const res = await sdk.processUserUtterance(text, { speakReply });
      setLastTurn(res);
      return res;
    },
    [sdk],
  );

  const clearPendingReview = useCallback(() => {
    setPendingReview(null);
  }, []);

  const toggleTheme = useCallback(() => {
    const next = preferences.themeMode === 'dark' ? 'light' : 'dark';
    sdk.updatePreferences({ themeMode: next });
  }, [preferences.themeMode, sdk]);

  const value: FinSightContextValue = {
    sdk,
    preferences,
    palette,
    voiceState,
    lastTurn,
    pendingReview,
    isScreenReaderActive,
    isNativeSpeechAvailable,
    updatePreferences,
    registerScreen,
    sendUtterance,
    clearPendingReview,
    toggleTheme,
  };

  return <FinSightReactContext.Provider value={value}>{children}</FinSightReactContext.Provider>;
}

export function useFinSight(): FinSightContextValue {
  const ctx = useContext(FinSightReactContext);
  if (!ctx) {
    throw new Error('useFinSight must be used inside FinSightProvider');
  }
  return ctx;
}

export function useScreenContext(context: ScreenContext): void {
  const { registerScreen } = useFinSight();
  useEffect(() => {
    registerScreen(context);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.screenId, context.title, context.summary, context.validationError]);
}
