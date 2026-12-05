import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import type { VoiceState } from '@finsight/voice-engine';
import { useFinSight } from './FinSightProvider.tsx';

export interface VoiceOrbVisualizerProps {
  state: VoiceState;
  amplitude: number; // 0..1 live microphone meter
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel: string;
  accessibilityHint?: string;
  children?: React.ReactNode;
}

const BAR_FACTORS = [0.45, 0.72, 0.92, 1.0, 0.88, 0.65, 0.42];

/**
 * Tidal Ledger animated Voice Orb & responsive microphone waveform.
 * Reflects actual provider state: breathing when ready, amplitude-reactive during capture,
 * steady sweep during processing, and halo pulse when speaking. Respects reducedMotion.
 */
export function VoiceOrbVisualizer({
  state,
  amplitude,
  onPress,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  children,
}: VoiceOrbVisualizerProps) {
  const { palette, preferences } = useFinSight();
  const reducedMotion = preferences.reducedMotion;

  const haloScale = useRef(new Animated.Value(1)).current;
  const haloOpacity = useRef(new Animated.Value(0.28)).current;
  const ampAnim = useRef(new Animated.Value(0)).current;

  const isListening = state === 'listening' || state === 'speech_detected';
  const isBusy =
    state === 'connecting' ||
    state === 'initializing' ||
    state === 'requesting_permission' ||
    state === 'transcribing' ||
    state === 'processing' ||
    state === 'recovering';
  const isSpeaking = state === 'speaking';
  const isPaused = state === 'paused';
  const isEnded = state === 'session_ended' || state === 'cancelled';
  const isError = state === 'error' || state === 'unavailable';

  useEffect(() => {
    if (reducedMotion) {
      haloScale.setValue(1);
      haloOpacity.setValue(isListening ? 0.42 : 0.2);
      return;
    }

    if (isListening) {
      haloOpacity.setValue(0.36);
      const scaleTarget = 1.08 + Math.min(0.45, amplitude * 0.45);
      Animated.timing(haloScale, {
        toValue: scaleTarget,
        duration: 95,
        useNativeDriver: true,
      }).start();
      return;
    }

    if (isPaused || isEnded || isError) {
      haloScale.setValue(1);
      haloOpacity.setValue(isPaused ? 0.22 : 0.14);
      return;
    }

    const duration = isBusy ? 650 : isSpeaking ? 900 : 1800;
    const maxScale = isBusy ? 1.24 : isSpeaking ? 1.2 : 1.1;

    const anim = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(haloScale, {
            toValue: maxScale,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(haloOpacity, {
            toValue: isSpeaking || isBusy ? 0.48 : 0.34,
            duration,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(haloScale, {
            toValue: 1,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(haloOpacity, {
            toValue: 0.16,
            duration,
            useNativeDriver: true,
          }),
        ]),
      ]),
    );
    anim.start();
    return () => {
      anim.stop();
    };
  }, [amplitude, haloOpacity, haloScale, isBusy, isListening, isSpeaking, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) {
      ampAnim.setValue(isListening ? Math.max(0.03, amplitude) : isSpeaking ? 0.45 : 0.08);
      return;
    }
    Animated.timing(ampAnim, {
      toValue: isListening ? Math.min(1, Math.max(0.03, amplitude)) : isSpeaking ? 0.5 : isBusy ? 0.3 : 0.08,
      duration: 90,
      useNativeDriver: false,
    }).start();
  }, [ampAnim, amplitude, isBusy, isListening, isSpeaking, reducedMotion]);

  const orbBg = isListening
    ? palette.brand
    : isError
      ? palette.errorText
      : isSpeaking
        ? palette.accent
        : isPaused || isEnded
          ? palette.soft
          : palette.brand;

  const haloBg = isListening
    ? palette.accent
    : isError
      ? palette.errorBg
      : isPaused || isEnded
        ? palette.line
        : palette.brand;

  const stateHint =
    state === 'connecting' || state === 'initializing'
      ? 'Connecting voice…'
      : state === 'requesting_permission'
        ? 'Allow microphone permission'
        : state === 'listening'
          ? "I'm listening… speak naturally"
          : state === 'speech_detected'
            ? 'Hearing you…'
            : state === 'transcribing'
              ? 'Understanding speech…'
              : state === 'processing'
                ? 'Thinking…'
                : state === 'speaking'
                  ? 'FinSight is speaking'
                  : state === 'paused'
                    ? 'Microphone muted'
                    : state === 'interrupted'
                      ? 'Switching to you…'
                      : state === 'recovering'
                        ? 'Reconnecting microphone…'
                        : state === 'session_ended'
                          ? 'Conversation ended'
                          : state === 'awaiting_follow_up'
                            ? 'Ready for follow-up'
                            : state === 'error'
                              ? 'Tap to try again'
                              : state === 'unavailable'
                                ? 'Voice unavailable — type below'
                                : 'Tap to start voice conversation';

  return (
    <View style={styles.wrapper}>
      <View style={styles.orbContainer}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.halo,
            {
              backgroundColor: haloBg,
              opacity: haloOpacity,
              transform: [{ scale: haloScale }],
            },
          ]}
        />
        <Pressable
          onPress={onPress}
          disabled={disabled}
          accessible
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ disabled, busy: isBusy }}
          style={({ pressed }) => [
            styles.orb,
            {
              backgroundColor: orbBg,
              borderColor: palette.accent,
              borderWidth: isListening || palette.highContrast ? 3 : 1.5,
              opacity: disabled ? 0.65 : pressed ? 0.88 : 1,
            },
          ]}
        >
          {children}
        </Pressable>
      </View>

      {/* Responsive Waveform Bars driven by live microphone metering / playback state */}
      <View style={styles.waveformRow} accessible={false}>
        {BAR_FACTORS.map((factor, idx) => {
          const height = ampAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [6, Math.round(10 + 28 * factor)],
          });
          return (
            <Animated.View
              key={idx}
              style={[
                styles.bar,
                {
                  height,
                  backgroundColor: isListening
                    ? palette.brand
                    : isSpeaking
                      ? palette.accent
                      : palette.line,
                },
              ]}
            />
          );
        })}
      </View>

      <Text
        accessibilityLiveRegion="polite"
        style={[
          styles.stateLabel,
          {
            color: isError ? palette.errorText : palette.ink,
            fontFamily: TYPOGRAPHY.uiSemiBold,
          },
        ]}
      >
        {stateHint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    gap: 12,
  },
  orbContainer: {
    width: 146,
    height: 146,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    position: 'absolute',
    width: 136,
    height: 136,
    borderRadius: 68,
  },
  orb: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    gap: 6,
  },
  bar: {
    width: 5,
    borderRadius: 3,
  },
  stateLabel: {
    fontSize: 15,
    textAlign: 'center',
  },
});
