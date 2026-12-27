import {
  type Account,
  type Balance,
  type BankInfo,
  type BankingAdapter,
  type BankingCapabilities,
  type Beneficiary,
  type BeneficiaryRequest,
  type ConfirmedTransferRequest,
  type ResolvedBeneficiary,
  type Transaction,
  type TransactionFilters,
  type TransferPreview,
  type TransferRequest,
  type TransferResult,
  computeConfirmationSnapshotHash,
} from '@finsight/banking-contracts';
import { FinSightError, formatNaira, nairaToKobo, parseBigIntKobo } from '@finsight/shared-types';
import { NIGERIAN_BANKS } from './seedData.ts';

/**
 * Fictional second financial institution adapter ("NairaTrust Microfinance Bank").
 * Proves that the FinSight Accessibility SDK works with an independent host bank,
 * distinct balances, distinct fee schedules (₦25.00), and subset capabilities.
 */
export class NairaTrustMockAdapter implements BankingAdapter {
  public readonly adapterId = 'nairatrust-mfb-mock';
  public readonly institutionName = 'NairaTrust Microfinance Bank (Simulated Partner)';
  public readonly capabilities: BankingCapabilities = {
    balance_enquiry: true,
    transfer: true,
    transaction_history: true,
    beneficiaries: true,
    bill_payment: false,
    airtime: false,
    data: false,
    statements: false,
    budgeting: false,
    insights: false,
  };

  private balanceKobo = nairaToKobo('245000');
  private readonly feeKobo = nairaToKobo('25');
  private beneficiaries: Beneficiary[] = [
    {
      id: 'nt_ben_1',
      name: 'Tunde Bakare',
      alias: 'Tunde',
      accountNumber: '1122334455',
      bankCode: '058',
      bankName: 'GTBank',
      isTrusted: true,
    },
    {
      id: 'nt_ben_2',
      name: 'Ngozi Eze',
      alias: 'Ngozi',
      accountNumber: '2233445566',
      bankCode: '011',
      bankName: 'FirstBank',
      isTrusted: true,
    },
  ];
  private transactions: Transaction[] = [
    {
      id: 'nt_tx_1',
      accountId: 'nt_acc_1',
      reference: 'NT-251126-01',
      direction: 'credit',
      kind: 'transfer_in',
      state: 'successful',
      amountKobo: nairaToKobo('65000'),
      feeKobo: 0,
      totalDebitKobo: 0,
      counterpartyName: 'Ngozi Eze',
      narration: 'Cooperative payout',
      category: 'Income',
      createdAtIso: '2026-11-25T11:00:00+01:00',
      completedAtIso: '2026-11-25T11:00:02+01:00',
    },
  ];
  private previews = new Map<string, TransferPreview>();
  private sequence = 0;
  private operationIds = new Map<string, string>();
  private idempotency = new Map<string, TransferResult>();

  public async getBanks(): Promise<BankInfo[]> {
    return [...NIGERIAN_BANKS];
  }

  public async getAccounts(): Promise<Account[]> {
    return [
      {
        id: 'nt_acc_1',
        accountNumber: '3099887766',
        accountName: 'Adaeze Nwosu',
        institutionName: this.institutionName,
        currency: 'NGN',
        availableBalanceKobo: this.balanceKobo,
        ledgerBalanceKobo: this.balanceKobo,
        isDemo: true,
      },
    ];
  }

  public async getBalance(accountId: string): Promise<Balance> {
    if (accountId !== 'nt_acc_1') {
      throw new FinSightError({ code: 'NOT_FOUND', message: 'NairaTrust account not found' });
    }
    return {
      accountId,
      currency: 'NGN',
      availableBalanceKobo: this.balanceKobo,
      ledgerBalanceKobo: this.balanceKobo,
      asOfIso: new Date().toISOString(),
    };
  }

  public async getTransactions(filters?: TransactionFilters): Promise<Transaction[]> {
    const limit = filters?.limit ?? 20;
    return this.transactions.slice(0, limit);
  }

  public async getBeneficiaries(): Promise<Beneficiary[]> {
    return [...this.beneficiaries];
  }

  public async resolveBeneficiary(request: BeneficiaryRequest): Promise<ResolvedBeneficiary> {
    const match = this.beneficiaries.find((b) => b.accountNumber === request.accountNumber);
    const bank = NIGERIAN_BANKS.find((b) => b.code === request.bankCode);
    return {
      accountNumber: request.accountNumber,
      bankCode: request.bankCode,
      bankName: bank?.shortName ?? 'Partner Bank',
      accountName: match?.name ?? 'Verified NairaTrust Recipient',
      isKnownBeneficiary: Boolean(match),
      beneficiaryId: match?.id,
    };
  }

  public async prepareTransfer(request: TransferRequest): Promise<TransferPreview> {
    const amountKobo = parseBigIntKobo(request.amountKobo);
    const totalDebitKobo = amountKobo + this.feeKobo;
    if (request.senderAccountId !== 'nt_acc_1' || amountKobo <= 0 || !/^\d{10}$/.test(request.recipientAccountNumber) ||
        request.recipientBankCode === '999001' || !NIGERIAN_BANKS.some(bank => bank.code === request.recipientBankCode)) {
      throw new FinSightError({ code: 'INVALID_INPUT', message: 'Check the partner account, bank and amount.' });
    }
    if (totalDebitKobo > this.balanceKobo) {
      throw new FinSightError({
        code: 'INSUFFICIENT_BALANCE',
        message: 'Insufficient NairaTrust balance',
        userMessage: 'Your NairaTrust balance cannot cover this transfer and the ₦25.00 fee.',
      });
    }
    const resolved = await this.resolveBeneficiary({
      accountNumber: request.recipientAccountNumber,
      bankCode: request.recipientBankCode,
    });
    const narration = request.narration ?? 'NairaTrust Transfer';
    const recipientName = request.recipientName ?? resolved.accountName;
    const snapshotHash = computeConfirmationSnapshotHash({
      senderAccountId: request.senderAccountId,
      recipientName,
      recipientAccountNumber: resolved.accountNumber,
      recipientBankCode: resolved.bankCode,
      amountKobo,
      feeKobo: this.feeKobo,
      totalDebitKobo,
      narration,
    });
    const id = `nt_conf_${Date.now()}_${++this.sequence}`;
    const preview: TransferPreview = {
      confirmationSessionId: id,
      snapshotHash,
      expiresAtIso: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      senderAccountId: request.senderAccountId,
      recipientName,
      recipientAccountNumber: resolved.accountNumber,
      recipientBankCode: resolved.bankCode,
      recipientBankName: resolved.bankName,
      amountKobo,
      feeKobo: this.feeKobo,
      totalDebitKobo,
      narration,
      warnings: [],
      state: 'awaiting_confirmation',
    };
    this.previews.set(id, { ...preview });
    return preview;
  }

  public async invalidateConfirmation(id: string) {
    this.previews.delete(id);
  }

  public async executeTransfer(request: ConfirmedTransferRequest): Promise<TransferResult> {
    if (request.authorization.method !== 'pin' || request.authorization.pin !== '1234') {
      throw new FinSightError({ code: 'PIN_INVALID', message: 'Use the fictional partner demo PIN.' });
    }
    const operation = JSON.stringify([request.confirmationSessionId,request.snapshotHash]);
    if (!request.idempotencyKey.trim() || (this.operationIds.has(request.idempotencyKey) &&
        this.operationIds.get(request.idempotencyKey) !== operation)) {
      throw new FinSightError({ code: 'INVALID_INPUT', message: 'Request key mismatch.' });
    }
    const replay = this.idempotency.get(request.idempotencyKey);
    if (replay) return { ...replay, wasIdempotentReplay: true };

    const preview = this.previews.get(request.confirmationSessionId);
    if (!preview || preview.snapshotHash !== request.snapshotHash) {
      throw new FinSightError({
        code: 'CONFIRMATION_INVALIDATED',
        message: 'Invalid or modified confirmation snapshot',
      });
    }
    if (Date.now() >= Date.parse(preview.expiresAtIso) || preview.totalDebitKobo > this.balanceKobo) {
      throw new FinSightError({ code: 'CONFIRMATION_INVALIDATED', message: 'Review this partner transfer again.' });
    }
    this.previews.delete(request.confirmationSessionId);
    this.operationIds.set(request.idempotencyKey, operation);
    this.balanceKobo -= preview.totalDebitKobo;
    const tx: Transaction = {
      id: `nt_tx_${Date.now()}`,
      accountId: preview.senderAccountId,
      reference: `NT-${Math.floor(100000 + Math.random() * 900000)}`,
      idempotencyKey: request.idempotencyKey,
      direction: 'debit',
      kind: 'transfer_out',
      state: 'successful',
      amountKobo: preview.amountKobo,
      feeKobo: preview.feeKobo,
      totalDebitKobo: preview.totalDebitKobo,
      counterpartyName: preview.recipientName,
      counterpartyAccountNumber: preview.recipientAccountNumber,
      counterpartyBankName: preview.recipientBankName,
      counterpartyBankCode: preview.recipientBankCode,
      narration: preview.narration,
      category: 'Transfers',
      createdAtIso: new Date().toISOString(),
      completedAtIso: new Date().toISOString(),
    };
    this.transactions.unshift(tx);
    const result: TransferResult = {
      transaction: tx,
      updatedBalance: {
        accountId: preview.senderAccountId,
        currency: 'NGN',
        availableBalanceKobo: this.balanceKobo,
        ledgerBalanceKobo: this.balanceKobo,
        asOfIso: new Date().toISOString(),
      },
      receiptSummaryText: `NairaTrust transfer of ${formatNaira(tx.amountKobo)} to ${tx.counterpartyName} succeeded.`,
      wasIdempotentReplay: false,
    };
    this.idempotency.set(request.idempotencyKey, result);
    return result;
  }

  public async getTransactionStatus(transactionId: string): Promise<Transaction | null> {
    return this.transactions.find((t) => t.id === transactionId) ?? null;
  }
}

