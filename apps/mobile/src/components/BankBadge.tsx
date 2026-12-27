import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BankInfo } from '@finsight/banking-contracts';
import { TYPOGRAPHY } from '@finsight/design-system';

// Choose the stronger of black and white using WCAG relative luminance.
export function badgeForeground(color: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return '#FFFFFF';
  const linear = (offset: number) => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
  return luminance > 0.179 ? '#000000' : '#FFFFFF';
}

export function BankBadge({ bank }: { bank: Pick<BankInfo, 'badgeColor' | 'badgeText' | 'shortName'> }) {
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[styles.badge, { backgroundColor: bank.badgeColor }]}
    >
      <Text style={[styles.text, { color: badgeForeground(bank.badgeColor) }]}>{bank.badgeText}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 13,
    fontFamily: TYPOGRAPHY.uiBold,
  },
});

