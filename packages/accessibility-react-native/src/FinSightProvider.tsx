import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import {
  type AssistantTurnResult,
  FinSightSDK,
  type FinSightSDKConfig,
  type ScreenContext,
} from '@finsight/accessibility-core';
import type { TransferPreview } from '@finsight/banking-contracts';
import { resolveThemePalette, type ThemePalette } from '@finsight/design-system';
import type { AccessibilityPreferences } from '@finsight/shared-types';
import type { VoiceDiagnosticEntry, VoiceRuntimeSnapshot, VoiceState } from '@finsight/voice-engine';

export interface SpeechCapabilityInfo {
  available: boolean;
  mode: 'native_streaming' | 'audio_recording' | 'unavailable';
  providerId: string;
}

interface FinSightContextValue {
  sdk: FinSightSDK;
  preferences: AccessibilityPreferences;
  palette: ThemePalette;
  voiceState: VoiceState;
  voiceAmplitude: number;
  voiceDiagnostics: VoiceDiagnosticEntry[];
  voiceSnapshot: VoiceRuntimeSnapshot;
  lastTurn: AssistantTurnResult | null;
  pendingReview: TransferPreview | null;
  isScreenReaderActive: boolean;
  isNativeSpeechAvailable: boolean;
  isSpeechCaptureAvailable: boolean;
  speechCapability: SpeechCapabilityInfo;
  screenRequiresAuth: boolean;
  isConversationActive: boolean;
  isMuted: boolean;
  updatePreferences: (patch: Partial<AccessibilityPreferences>) => void;
  registerScreen: (context: ScreenContext) => void;
  sendUtterance: (text: string, speakReply?: boolean) => Promise<AssistantTurnResult>;
  startConversation: (params?: {
    source?: string;
    onPartial?: (text: string) => void;
    onTurn?: (res: AssistantTurnResult) => void;
    onError?: (error: Error) => void;
    onRecoveryNote?: (message: string) => void;
  }) => Promise<void>;
  muteConversation: () => Promise<void>;
  unmuteConversation: () => Promise<void>;
  interruptConversation: () => Promise<void>;
  endConversation: () => Promise<void>;
  clearPendingReview: () => void;
  toggleTheme: () => void;
}

const FinSightReactContext = createContext<FinSightContextValue | null>(null);

export interface FinSightProviderProps {
  config: Omit<FinSightSDKConfig, 'screenReaderAnnounceFn'>;
  sessionKey?: string | number;
  onPreferencesChanged?: (preferences: AccessibilityPreferences) => void;
  children: React.ReactNode;
}

export function FinSightProvider({ config, sessionKey, onPreferencesChanged, children }: FinSightProviderProps) {
  const preferencesRef = useRef<AccessibilityPreferences | undefined>(undefined);
  const lastAnnouncedScreenRef = useRef<string | null>(null);
  const onPrefsRef = useRef(onPreferencesChanged);
  onPrefsRef.current = onPreferencesChanged;
  const sdk = useMemo(
    () =>
      FinSightSDK.init({
        ...config,
        initialPreferences: preferencesRef.current ?? config.initialPreferences,
        screenReaderAnnounceFn: (text) => {
          AccessibilityInfo.announceForAccessibility(text);
        },
      }),
    [config, sessionKey],
  );

  const previousSDK = useRef(sdk);
  useLayoutEffect(() => {
    if (previousSDK.current !== sdk) {
      void previousSDK.current.dispose();
      previousSDK.current = sdk;
    }
  }, [sdk]);

  const [preferences, setPreferences] = useState<AccessibilityPreferences>(() => sdk.getPreferences());
  const [voiceState, setVoiceState] = useState<VoiceState>(() => sdk.voiceStateMachine.getState());
  const [voiceAmplitude, setVoiceAmplitude] = useState(0);
  const [voiceDiagnostics, setVoiceDiagnostics] = useState<VoiceDiagnosticEntry[]>(() => sdk.getVoiceDiagnostics());
  const [voiceSnapshot, setVoiceSnapshot] = useState<VoiceRuntimeSnapshot>(() => sdk.getVoiceRuntimeSnapshot());
  const [sessionTurn, setLastTurn] = useState<{ sdk: FinSightSDK; result: AssistantTurnResult } | null>(null);
  const [sessionReview, setPendingReview] = useState<{ sdk: FinSightSDK; preview: TransferPreview } | null>(null);
  const [screenRequiresAuth, setScreenRequiresAuth] = useState(false);
  const lastTurn = sessionTurn?.sdk === sdk ? sessionTurn.result : null;
  const pendingReview = sessionReview?.sdk === sdk ? sessionReview.preview : null;
  const [isScreenReaderActive, setIsScreenReaderActive] = useState(false);
  const [speechCapability, setSpeechCapability] = useState<SpeechCapabilityInfo>({
    available: false,
    mode: 'unavailable',
    providerId: 'none',
  });

  useEffect(() => {
    setVoiceState(sdk.voiceStateMachine.getState());
    setVoiceAmplitude(0);
    setLastTurn(null);
    setPendingReview(null);

    sdk
      .getSpeechCapability()
      .then((cap) => {
        setSpeechCapability(cap);
        if (cap.available) {
          void sdk.prewarmSpeech();
        }
      })
      .catch(() => setSpeechCapability({ available: false, mode: 'unavailable', providerId: 'none' }));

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
    const appStateSub = AppState?.addEventListener?.('change', (nextState) => {
      // Only suspend voice when app truly backgrounds, and NEVER abort an active OS permission dialog!
      if (nextState === 'background' && sdk.voiceStateMachine.getState() !== 'requesting_permission') {
        void sdk.suspendVoiceInteraction();
      }
    });
    const unsubDiag = sdk.voiceStateMachine.subscribeDiagnostics((entries) => {
      setVoiceDiagnostics(entries);
    });
    const unsubSnap = sdk.subscribeVoiceSnapshot((snap) => {
      setVoiceSnapshot(snap);
    });
    const unsubSdk = sdk.subscribe((evt) => {
      if (evt.type === 'voice_state_changed') {
        setVoiceState(evt.state);
        void sdk.getSpeechCapability().then(setSpeechCapability).catch(() => {});
      }
      if (evt.type === 'voice_amplitude_changed') setVoiceAmplitude(evt.amplitude);
      if (evt.type === 'preferences_updated') {
        preferencesRef.current = evt.preferences;
        setPreferences(evt.preferences);
        onPrefsRef.current?.(evt.preferences);
      }
      if (evt.type === 'transfer_review_ready') setPendingReview({ sdk, preview: evt.preview });
    });
    return () => {
      sub.remove();
      appStateSub?.remove?.();
      unsubDiag();
      unsubSnap();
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
      setScreenRequiresAuth(Boolean(ctx.requiresAuth));
      if (ctx.requiresAuth) {
        void sdk.suspendVoiceInteraction();
      }
      const isNewScreen = lastAnnouncedScreenRef.current !== ctx.screenId;
      if (isNewScreen) {
        lastAnnouncedScreenRef.current = ctx.screenId;
        if (isScreenReaderActive && Platform?.OS !== 'web') {
          AccessibilityInfo.announceForAccessibility(`${ctx.title}. ${ctx.nextStepHint ?? ''}`.trim());
        } else if (preferences.spokenGuidanceEnabled && !isScreenReaderActive && !ctx.requiresAuth) {
          void sdk.coordinator.announce({
            text: `${ctx.title}. ${ctx.nextStepHint ?? ctx.summary}`,
            priority: 'polite',
            handledByScreenReader: false,
          });
        }
      }
    },
    [sdk, preferences.spokenGuidanceEnabled, isScreenReaderActive],
  );

  const sendUtterance = useCallback(
    async (text: string, speakReply = true) => {
      const res = await sdk.processUserUtterance(text, { speakReply });
      if (previousSDK.current === sdk) setLastTurn({ sdk, result: res });
      return res;
    },
    [sdk],
  );

  const startConversation = useCallback(
    async (params?: {
      source?: string;
      onPartial?: (text: string) => void;
      onTurn?: (res: AssistantTurnResult) => void;
      onError?: (error: Error) => void;
      onRecoveryNote?: (message: string) => void;
    }) => {
      await sdk.startConversation({
        ...params,
        onTurn: (res) => {
          if (previousSDK.current === sdk) setLastTurn({ sdk, result: res });
          params?.onTurn?.(res);
        },
        onError: (err) => {
          params?.onError?.(err);
        },
      });
    },
    [sdk],
  );

  const muteConversation = useCallback(async () => {
    await sdk.muteConversation();
  }, [sdk]);

  const unmuteConversation = useCallback(async () => {
    await sdk.unmuteConversation();
  }, [sdk]);

  const interruptConversation = useCallback(async () => {
    await sdk.interruptConversation();
  }, [sdk]);

  const endConversation = useCallback(async () => {
    await sdk.endConversation();
  }, [sdk]);

  const clearPendingReview = useCallback(() => {
    setPendingReview(null);
  }, []);

  const toggleTheme = useCallback(() => {
    const next = preferences.themeMode === 'dark' ? 'light' : 'dark';
    sdk.updatePreferences({ themeMode: next });
  }, [preferences.themeMode, sdk]);

  const isNativeSpeechAvailable = speechCapability.mode === 'native_streaming';
  const isSpeechCaptureAvailable = speechCapability.available;

  const value: FinSightContextValue = {
    sdk,
    preferences,
    palette,
    voiceState,
    voiceAmplitude,
    voiceDiagnostics,
    voiceSnapshot,
    lastTurn,
    pendingReview,
    isScreenReaderActive,
    isNativeSpeechAvailable,
    isSpeechCaptureAvailable,
    speechCapability,
    screenRequiresAuth,
    isConversationActive: voiceSnapshot.conversationActive,
    isMuted: voiceSnapshot.isMuted,
    updatePreferences,
    registerScreen,
    sendUtterance,
    startConversation,
    muteConversation,
    unmuteConversation,
    interruptConversation,
    endConversation,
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
  }, [registerScreen, context.screenId, context.title, context.summary, context.validationError, context.requiresAuth]);
}
