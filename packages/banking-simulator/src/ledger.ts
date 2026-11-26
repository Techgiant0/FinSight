import { FinSightError, type KoboAmount, parseBigIntKobo } from '@finsight/shared-types';

export type LedgerEntryType = 'debit' | 'credit';
export type LedgerAccountType = 'customer' | 'system_opening' | 'system_clearing' | 'system_fee';

export interface LedgerEntry {
  id: string;
  transactionId: string;
  accountId: string;
  accountType: LedgerAccountType;
  entryType: LedgerEntryType;
  amountKobo: KoboAmount;
  balanceAfterKobo: KoboAmount;
  createdAtIso: string;
}

export interface ReconciliationReport {
  accountId: string;
  expectedLedgerBalanceKobo: KoboAmount;
  recordedLedgerBalanceKobo: KoboAmount;
  globalCreditsKobo: KoboAmount;
  globalDebitsKobo: KoboAmount;
  isAccountBalanced: boolean;
  isSystemDoubleEntryBalanced: boolean;
}

export const SYSTEM_ACCOUNTS = {
  OPENING: 'sys_opening_equity',
  CLEARING: 'sys_nibss_clearing',
  FEE: 'sys_fee_revenue',
} as const;

/**
 * Authoritative double-entry ledger engine (Requirement Section 33).
 * Every posting emits balanced debit + credit legs across customer and system accounts.
 */
export class DoubleEntryLedger {
  private entries: LedgerEntry[] = [];
  private balances = new Map<string, KoboAmount>();
  private seq = 0;

  constructor() {
    this.balances.set(SYSTEM_ACCOUNTS.OPENING, 0);
    this.balances.set(SYSTEM_ACCOUNTS.CLEARING, 0);
    this.balances.set(SYSTEM_ACCOUNTS.FEE, 0);
  }

  public initAccount(accountId: string): void {
    if (!this.balances.has(accountId)) {
      this.balances.set(accountId, 0);
    }
  }

  public getBalance(accountId: string): KoboAmount {
    return this.balances.get(accountId) ?? 0;
  }

  public getEntries(accountId?: string): LedgerEntry[] {
    if (!accountId) return [...this.entries];
    return this.entries.filter((e) => e.accountId === accountId);
  }

  private postLeg(params: {
    transactionId: string;
    accountId: string;
    accountType: LedgerAccountType;
    entryType: LedgerEntryType;
    amountKobo: KoboAmount;
    createdAtIso: string;
  }): LedgerEntry {
    const amount = parseBigIntKobo(params.amountKobo);
    if (amount <= 0) {
      throw new FinSightError({
        code: 'INVALID_INPUT',
        message: `Ledger amount must be > 0, got ${amount}`,
      });
    }
    const prev = this.balances.get(params.accountId) ?? 0;
    const next = params.entryType === 'credit' ? prev + amount : prev - amount;

    if (params.accountType === 'customer' && next < 0) {
      throw new FinSightError({
        code: 'INSUFFICIENT_BALANCE',
        message: `Customer account ${params.accountId} cannot go negative (${next})`,
        userMessage: 'Your available balance is insufficient for this transaction.',
      });
    }

    this.balances.set(params.accountId, next);
    this.seq += 1;
    const entry: LedgerEntry = {
      id: `le_${this.seq}`,
      transactionId: params.transactionId,
      accountId: params.accountId,
      accountType: params.accountType,
      entryType: params.entryType,
      amountKobo: amount,
      balanceAfterKobo: next,
      createdAtIso: params.createdAtIso,
    };
    this.entries.push(entry);
    return entry;
  }

  /**
   * Records a balanced opening or incoming credit:
   * Debit SYSTEM_ACCOUNTS.OPENING (or CLEARING) -> Credit Customer Account.
   */
  public postCredit(params: {
    transactionId: string;
    accountId: string;
    amountKobo: KoboAmount;
    sourceSystemAccount: typeof SYSTEM_ACCOUNTS.OPENING | typeof SYSTEM_ACCOUNTS.CLEARING;
    createdAtIso: string;
  }): void {
    const sourceType: LedgerAccountType =
      params.sourceSystemAccount === SYSTEM_ACCOUNTS.OPENING ? 'system_opening' : 'system_clearing';
    this.postLeg({
      transactionId: params.transactionId,
      accountId: params.sourceSystemAccount,
      accountType: sourceType,
      entryType: 'debit',
      amountKobo: params.amountKobo,
      createdAtIso: params.createdAtIso,
    });
    this.postLeg({
      transactionId: params.transactionId,
      accountId: params.accountId,
      accountType: 'customer',
      entryType: 'credit',
      amountKobo: params.amountKobo,
      createdAtIso: params.createdAtIso,
    });
  }

  /**
   * Records an atomic customer debit + optional fee split:
   * Debit Customer Principal -> Credit Clearing
   * Debit Customer Fee -> Credit Fee Revenue
   */
  public postDebitWithFee(params: {
    transactionId: string;
    accountId: string;
    principalKobo: KoboAmount;
    feeKobo: KoboAmount;
    createdAtIso: string;
  }): void {
    const principal = parseBigIntKobo(params.principalKobo);
    const fee = parseBigIntKobo(params.feeKobo);
    const current = this.getBalance(params.accountId);
    if (principal + fee > current) {
      throw new FinSightError({
        code: 'INSUFFICIENT_BALANCE',
        message: `Account ${params.accountId} balance ${current} < total debit ${principal + fee}`,
        userMessage: 'Your available balance cannot cover this transaction and its fee.',
      });
    }

    this.postLeg({
      transactionId: params.transactionId,
      accountId: params.accountId,
      accountType: 'customer',
      entryType: 'debit',
      amountKobo: principal,
      createdAtIso: params.createdAtIso,
    });
    this.postLeg({
      transactionId: params.transactionId,
      accountId: SYSTEM_ACCOUNTS.CLEARING,
      accountType: 'system_clearing',
      entryType: 'credit',
      amountKobo: principal,
      createdAtIso: params.createdAtIso,
    });

    if (fee > 0) {
      this.postLeg({
        transactionId: params.transactionId,
        accountId: params.accountId,
        accountType: 'customer',
        entryType: 'debit',
        amountKobo: fee,
        createdAtIso: params.createdAtIso,
      });
      this.postLeg({
        transactionId: params.transactionId,
        accountId: SYSTEM_ACCOUNTS.FEE,
        accountType: 'system_fee',
        entryType: 'credit',
        amountKobo: fee,
        createdAtIso: params.createdAtIso,
      });
    }
  }

  public reconcileAccount(accountId: string, recordedBalanceKobo: KoboAmount): ReconciliationReport {
    let accCredits = 0;
    let accDebits = 0;
    let globalCredits = 0;
    let globalDebits = 0;

    for (const entry of this.entries) {
      if (entry.entryType === 'credit') {
        globalCredits += entry.amountKobo;
      } else {
        globalDebits += entry.amountKobo;
      }
      if (entry.accountId === accountId) {
        if (entry.entryType === 'credit') {
          accCredits += entry.amountKobo;
        } else {
          accDebits += entry.amountKobo;
        }
      }
    }

    const expected = accCredits - accDebits;
    return {
      accountId,
      expectedLedgerBalanceKobo: expected,
      recordedLedgerBalanceKobo: recordedBalanceKobo,
      globalCreditsKobo: globalCredits,
      globalDebitsKobo: globalDebits,
      isAccountBalanced: expected === recordedBalanceKobo,
      isSystemDoubleEntryBalanced: globalCredits === globalDebits,
    };
  }
}

