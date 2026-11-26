import type { Beneficiary, FraudWarning, Transaction } from '@finsight/banking-contracts';
import { formatNaira, type KoboAmount } from '@finsight/shared-types';

export interface FraudEvaluationInput {
  recipientAccountNumber: string;
  recipientBankCode: string;
  recipientName: string;
  amountKobo: KoboAmount;
  availableBalanceKobo: KoboAmount;
  beneficiaries: Beneficiary[];
  recentTransactions: Transaction[];
  nowMs?: number;
}

/**
 * Transparent, deterministic safety checks (Requirement Section 16).
 * Never claims a transaction is guaranteed safe; surfaces clear risk notices.
 */
export function evaluateTransferSafety(input: FraudEvaluationInput): FraudWarning[] {
  const warnings: FraudWarning[] = [];
  const now = input.nowMs ?? Date.now();

  const known = input.beneficiaries.find(
    (b) =>
      b.accountNumber === input.recipientAccountNumber &&
      b.bankCode === input.recipientBankCode &&
      b.isTrusted,
  );

  if (!known) {
    warnings.push({
      code: 'NEW_BENEFICIARY',
      severity: 'warning',
      title: 'New recipient',
      message: `You are sending money to a new beneficiary (${input.recipientName}). Please confirm that you know and trust this recipient.`,
    });
  }

  const largeThresholdKobo = 5_000_000; // ₦50,000.00
  const halfBalance = Math.floor(input.availableBalanceKobo / 2);
  if (input.amountKobo >= largeThresholdKobo || (input.availableBalanceKobo > 0 && input.amountKobo > halfBalance)) {
    warnings.push({
      code: 'UNUSUALLY_LARGE_AMOUNT',
      severity: 'high',
      title: 'Large transfer amount',
      message: `This transfer of ${formatNaira(input.amountKobo)} is a significant portion of your balance. Double-check the recipient and amount before authorising.`,
    });
  }

  const tenMinutesMs = 10 * 60 * 1000;
  const duplicate = input.recentTransactions.find((tx) => {
    if (tx.direction !== 'debit' || tx.state !== 'successful') return false;
    const txTime = Date.parse(tx.createdAtIso);
    const isRecent = Number.isFinite(txTime) && now - txTime <= tenMinutesMs;
    return (
      isRecent &&
      tx.counterpartyAccountNumber === input.recipientAccountNumber &&
      tx.amountKobo === input.amountKobo
    );
  });

  if (duplicate) {
    warnings.push({
      code: 'DUPLICATE_RECENT_TRANSFER',
      severity: 'high',
      title: 'Possible duplicate transfer',
      message: `You sent ${formatNaira(input.amountKobo)} to ${input.recipientName} recently (${duplicate.reference}). Confirm this is not an accidental repeat.`,
    });
  }

  return warnings;
}

