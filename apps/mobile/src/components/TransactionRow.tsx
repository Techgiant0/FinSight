import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowDownLeft, ArrowUpRight } from 'phosphor-react-native';
import type { Transaction } from '@finsight/banking-contracts';
import { useFinSight, AccessibleAmountText } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';
import { formatNaira, koboToSpokenNaira } from '@finsight/shared-types';

interface TransactionRowProps {
  transaction: Transaction;
  onPress: (tx: Transaction) => void;
}

export function TransactionRow({ transaction, onPress }: TransactionRowProps) {
  const { palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);
  const isIncoming = transaction.direction === 'credit';
  const statusLabel = transaction.state === 'successful' ? 'Successful' : transaction.state;
  const directionVerb = transaction.state !== 'successful' ? 'Attempted' : isIncoming ? 'Received' : 'Sent';

  return (
    <Pressable
      onPress={() => onPress(transaction)}
      accessible
      accessibilityRole="button"
      accessibilityLabel={Platform.OS === 'web' ? undefined : `${directionVerb} ${koboToSpokenNaira(transaction.amountKobo)} ${isIncoming ? 'from' : 'to'} ${transaction.counterpartyName}. ${statusLabel}.`}
      accessibilityHint="Opens transaction details and receipt"
      style={({ pressed }) => [
        styles.row,
        {
          borderBottomColor: palette.line,
          backgroundColor: pressed ? palette.soft : 'transparent',
        },
      ]}
    >
      <View
        accessible={false}
        style={[
          styles.iconCircle,
          { backgroundColor: isIncoming ? palette.incomingBg : palette.outgoingBg },
        ]}
      >
        {isIncoming ? (
          <ArrowDownLeft size={20} color={palette.incomingText} weight="bold" />
        ) : (
          <ArrowUpRight size={20} color={palette.outgoingText} weight="bold" />
        )}
      </View>

      <View style={styles.nameCol}>
        <Text
          numberOfLines={1}
          style={[styles.nameText, { color: palette.ink, fontSize: sizes.label, fontFamily: TYPOGRAPHY.uiSemiBold }]}
        >
          {transaction.counterpartyName}
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.metaText, { color: palette.muted, fontSize: sizes.caption, fontFamily: TYPOGRAPHY.uiRegular }]}
        >
          {directionVerb} · {statusLabel}
        </Text>
      </View>

      <AccessibleAmountText
        kobo={transaction.amountKobo}
        prefix={isIncoming ? '+' : '−'}
        style={{
          fontSize: sizes.label,
          color: isIncoming ? palette.incomingText : palette.ink,
        }}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGETS.minControlHeight + 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameCol: {
    flex: 1,
    gap: 3,
  },
  nameText: {},
  metaText: {},
});

