import { FinSightError } from '@finsight/shared-types';

/**
 * Full 10-state financial transaction lifecycle (Requirement Section 32).
 */
export type TransactionState =
  | 'draft'
  | 'awaiting_confirmation'
  | 'awaiting_authentication'
  | 'pending'
  | 'processing'
  | 'successful'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'reversed';

export const TERMINAL_TRANSACTION_STATES: ReadonlySet<TransactionState> = new Set([
  'successful',
  'failed',
  'cancelled',
  'expired',
  'reversed',
]);

export const VALID_TRANSACTION_TRANSITIONS: Record<TransactionState, readonly TransactionState[]> = {
  draft: ['awaiting_confirmation', 'cancelled', 'expired'],
  awaiting_confirmation: ['awaiting_authentication', 'draft', 'cancelled', 'expired'],
  awaiting_authentication: ['pending', 'processing', 'awaiting_confirmation', 'cancelled', 'expired', 'failed'],
  pending: ['processing', 'successful', 'failed', 'cancelled'],
  processing: ['successful', 'failed'],
  successful: ['reversed'],
  failed: [],
  cancelled: [],
  expired: [],
  reversed: [],
};

export function canTransitionTransaction(from: TransactionState, to: TransactionState): boolean {
  return VALID_TRANSACTION_TRANSITIONS[from].includes(to);
}

export function assertValidTransactionTransition(from: TransactionState, to: TransactionState): void {
  if (!canTransitionTransaction(from, to)) {
    throw new FinSightError({
      code: 'INVALID_STATE_TRANSITION',
      message: `Invalid transaction state transition from "${from}" to "${to}"`,
      userMessage: 'This transaction cannot proceed in its current state. Please review and try again.',
      details: { from, to },
    });
  }
}

