import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
} from 'react-native';
import { TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { formatNaira, koboToSpokenNaira, type KoboAmount } from '@finsight/shared-types';
import { useFinSight } from './FinSightProvider.tsx';

export interface AccessibleButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'accent' | 'ghost';
  disabled?: boolean;
  accessibilityHint?: string;
  accessibilityLabel?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function AccessibleButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  accessibilityHint,
  accessibilityLabel,
  leftIcon,
  rightIcon,
  style,
  testID,
}: AccessibleButtonProps) {
  const { palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);

  const bgColor =
    variant === 'primary'
      ? palette.brand
      : variant === 'accent'
        ? palette.accent
        : 'transparent';
  const textColor =
    variant === 'primary'
      ? palette.onBrand
      : variant === 'accent'
        ? palette.onAccent
        : palette.ink;
  const borderColor = variant === 'secondary' ? palette.line : 'transparent';

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.buttonBase,
        {
          backgroundColor: bgColor,
          borderColor,
          borderWidth: variant === 'secondary' ? (palette.highContrast ? 2 : 1) : 0,
          opacity: disabled ? 0.42 : pressed ? 0.86 : 1,
          minHeight: variant === 'ghost' ? TOUCH_TARGETS.minControlHeight : TOUCH_TARGETS.primaryButtonHeight,
        },
        style,
      ]}
    >
      <View style={styles.buttonInner}>
        {leftIcon ? <View style={styles.iconSlot}>{leftIcon}</View> : null}
        <Text
          style={[
            styles.buttonText,
            {
              color: textColor,
              fontSize: sizes.body - 1,
              fontFamily: TYPOGRAPHY.uiSemiBold,
            },
          ]}
        >
          {label}
        </Text>
        {rightIcon ? <View style={styles.rightIconSlot}>{rightIcon}</View> : null}
      </View>
    </Pressable>
  );
}

export interface AccessibleAmountTextProps {
  kobo: KoboAmount;
  hidden?: boolean;
  prefix?: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

export function AccessibleAmountText({
  kobo,
  hidden = false,
  prefix = '',
  style,
  testID,
}: AccessibleAmountTextProps) {
  const { palette } = useFinSight();
  const display = hidden ? '••••••' : `${prefix}${formatNaira(kobo)}`;
  const spoken = hidden ? 'Amount hidden' : `${prefix === '-' ? 'minus ' : ''}${koboToSpokenNaira(kobo)}`;

  return (
    <Text
      testID={testID}
      accessible
      accessibilityLabel={spoken}
      style={[
        {
          color: palette.ink,
          fontFamily: TYPOGRAPHY.numericBold,
          fontVariant: ['tabular-nums'],
        },
        style,
      ]}
    >
      {display}
    </Text>
  );
}

const styles = StyleSheet.create({
  buttonBase: {
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  iconSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightIconSlot: {
    marginLeft: 'auto',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    textAlign: 'center',
  },
});

