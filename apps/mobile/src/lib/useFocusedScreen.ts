import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { useFinSight } from '@finsight/accessibility-react-native';
import type { ScreenContext } from '@finsight/accessibility-core';

// Expo Router keeps tab and stack screens mounted. Only the focused route owns
// the assistant context, even if a background query changes a hidden screen.
export function useScreenContext(context: ScreenContext): void {
  const { registerScreen } = useFinSight();
  const latest = useRef(context);
  latest.current = context;
  const key = JSON.stringify(context);
  useFocusEffect(useCallback(() => {
    registerScreen(latest.current);
  }, [registerScreen, key]));
}
