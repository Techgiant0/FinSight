import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TYPOGRAPHY, TOUCH_TARGETS } from '@finsight/design-system';
import { useFinSight } from '@finsight/accessibility-react-native';

interface NumericKeypadProps {
  value: string;
  onChange: (next: string) => void;
  secure?: boolean;
  maxLength?: number;
}

export function NumericKeypad({ value, onChange, secure = false, maxLength }: NumericKeypadProps) {
  const { palette, preferences } = useFinSight();
  const limit = maxLength ?? (secure ? 4 : 10);
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', secure ? '' : '.', '0', '⌫'];

  const handleKey = (key: string) => {
    if (!key) return;
    if (key === '⌫') {
      onChange(value.slice(0, -1));
      return;
    }
    if (key === '.' && value.includes('.')) return;
    if (!secure && value.includes('.') && (value.split('.')[1]?.length ?? 0) >= 2) return;
    if (value.length >= limit) return;
    onChange(`${value}${key}`);
  };

  return (
    <View style={styles.grid} accessibilityRole="none">
      {keys.map((k, idx) => {
        if (!k) {
          return <View key={`empty_${idx}`} style={styles.keySpacer} />;
        }
        const label = k === '⌫' ? 'Delete last digit' : k === '.' ? 'Decimal point' : `Digit ${k}`;
        return (
          <Pressable
            key={k}
            onPress={() => handleKey(k)}
            accessible
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => [
              styles.key,
              {
                borderColor: palette.line,
                borderWidth: palette.highContrast ? 2 : 1,
                backgroundColor: pressed ? palette.soft : 'transparent',
                minHeight: preferences.interactionMode === 'low_vision' ? 66 : TOUCH_TARGETS.keypadKeyHeight,
              },
            ]}
          >
            <Text style={[styles.keyText, { color: palette.ink, fontFamily: TYPOGRAPHY.numericBold }]}>
              {k}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
    justifyContent: 'space-between',
    marginTop: 8,
  },
  key: {
    width: '30%',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keySpacer: {
    width: '30%',
    minHeight: TOUCH_TARGETS.keypadKeyHeight,
  },
  keyText: {
    fontSize: 24,
  },
});

