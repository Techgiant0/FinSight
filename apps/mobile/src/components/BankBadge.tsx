import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BankInfo } from '@finsight/banking-contracts';
import { TYPOGRAPHY } from '@finsight/design-system';

export function BankBadge({ bank }: { bank: Pick<BankInfo, 'badgeColor' | 'badgeText' | 'shortName'> }) {
  return (
    <View
      accessible={false}
      style={[styles.badge, { backgroundColor: bank.badgeColor }]}
    >
      <Text style={styles.text}>{bank.badgeText}</Text>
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
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: TYPOGRAPHY.uiBold,
  },
});

