import { lagosPeriodStart } from '@finsight/shared-types';
import {
  type Account,
  type AccountStatement,
  type AuthAdapter,
  type AuthSession,
  type Balance,
  type BankInfo,
  type BankingAdapter,
  type BankingCapabilities,
  type Beneficiary,
  type BeneficiaryRequest,
  type BillPaymentRequest,
  type Budget,
  type CategoryBreakdown,
  type ConfirmedTransferRequest,
  type ResolvedBeneficiary,
  type SavingsGoal,
  type SpendingCategory,
  type SpendingSummary,
  type Transaction,
  type TransactionFilters,
  type TransferPreview,
  type TransferRequest,
  type TransferResult,
  computeConfirmationSnapshotHash,
} from '@finsight/banking-contracts';
import {
  FinSightError,
  type KoboAmount,
  formatNaira,
  koboToSpokenNaira,
  nairaToKobo,
  parseBigIntKobo,
} from '@finsight/shared-types';
import { evaluateTransferSafety } from './fraudRules.ts';
import { DoubleEntryLedger, SYSTEM_ACCOUNTS } from './ledger.ts';
import {
  DEMO_BENEFICIARIES,
  type DemoPreset,
  NIGERIAN_BANKS,
  SIMULATED_DIRECTORY,
  buildPresetSeed,
} from './seedData.ts';

interface ConfirmationSessionRecord {
  id: string;
  snapshotHash: string;
  preview: TransferPreview;
  expiresAtMs: number;
  status: 'active' | 'used' | 'invalidated' | 'expired';
}

export interface SimulatorOptions {
  preset?: DemoPreset;
  feeKobo?: KoboAmount;
  confirmationTtlMs?: number;
  demoPin?: string;
  simulateNextFailure?: boolean;
  nowFn?: () => number;
}

export class FinSightBankingSimulator implements BankingAdapter, AuthAdapter {
  public readonly adapterId = 'finsight-simulator';
  public readonly institutionName = 'FinSight Demo Banking';
  public readonly capabilities: BankingCapabilities = {
    balance_enquiry: true,
    transfer: true,
    transaction_history: true,
    beneficiaries: true,
    bill_payment: true,
    airtime: true,
    data: true,
    statements: true,
    budgeting: true,
    insights: true,
  };

  private preset: DemoPreset;
  private feeKobo: KoboAmount;
  private confirmationTtlMs: number;
  private demoPin: string;
  private simulateNextFailure: boolean;
  private nowFn: () => number;

  private ledger = new DoubleEntryLedger();
  private account!: Account;
  private transactions: Transaction[] = [];
  private beneficiaries: Beneficiary[] = [];
  private budgets: Budget[] = [];
  private savingsGoals: SavingsGoal[] = [];
  private confirmationSessions = new Map<string, ConfirmationSessionRecord>();
  private operationKeys = new Map<string, string>();
  private idempotencyResults = new Map<string, TransferResult>();
  private inFlightKeys = new Set<string>();
  private pinFailedAttempts = 0;
  private pinLockedUntilMs = 0;
  private session: AuthSession | null = {
    userId: 'user_simon_demo',
    email: 'simon@finsight.demo',
    fullName: 'Simon Samuel',
    isDemo: true,
  };
  private txSeq = 100;

  constructor(options?: SimulatorOptions) {
    this.preset = options?.preset ?? 'demo';
    this.feeKobo = options?.feeKobo ?? 1_000; // ₦10.00 default fee
    this.confirmationTtlMs = options?.confirmationTtlMs ?? 5 * 60 * 1000;
    this.demoPin = options?.demoPin ?? '1234';
    this.simulateNextFailure = options?.simulateNextFailure ?? false;
    this.nowFn = options?.nowFn ?? (() => Date.now());
    this.reset(this.preset);
  }

  public reset(preset: DemoPreset = this.preset): void {
    this.preset = preset;
    this.ledger = new DoubleEntryLedger();
    this.confirmationSessions.clear();
    this.idempotencyResults.clear();
    this.operationKeys.clear();
    this.inFlightKeys.clear();
    this.pinFailedAttempts = 0;
    this.pinLockedUntilMs = 0;
    this.simulateNextFailure = false;

    const accountId = 'acc_demo_ngn';
    this.ledger.initAccount(accountId);
    const seed = buildPresetSeed(preset);

    // Seed ledger chronologically from opening balance + seeded history
    if (preset === 'demo') {
      this.ledger.postCredit({
        transactionId: 'tx_opening',
        accountId,
        amountKobo: seed.openingBalanceKobo,
        sourceSystemAccount: SYSTEM_ACCOUNTS.OPENING,
        createdAtIso: '2026-11-01T00:00:00+01:00',
      });
      const chronological = [...seed.transactions].reverse();
      for (const tx of chronological) {
        if (tx.direction === 'credit') {
          this.ledger.postCredit({
            transactionId: tx.id,
            accountId,
            amountKobo: tx.amountKobo,
            sourceSystemAccount: SYSTEM_ACCOUNTS.CLEARING,
            createdAtIso: tx.createdAtIso,
          });
        } else {
          this.ledger.postDebitWithFee({
            transactionId: tx.id,
            accountId,
            principalKobo: tx.amountKobo,
            feeKobo: tx.feeKobo,
            createdAtIso: tx.createdAtIso,
          });
        }
      }
    } else {
      for (const tx of seed.transactions) {
        this.ledger.postCredit({
          transactionId: tx.id,
          accountId,
          amountKobo: tx.amountKobo,
          sourceSystemAccount: SYSTEM_ACCOUNTS.OPENING,
          createdAtIso: tx.createdAtIso,
        });
      }
    }

    const balance = this.ledger.getBalance(accountId);
    this.account = {
      id: accountId,
      accountNumber: '0123456789',
      accountName: 'Simon Samuel',
      institutionName: this.institutionName,
      currency: 'NGN',
      availableBalanceKobo: balance,
      ledgerBalanceKobo: balance,
      isDemo: true,
    };
    this.transactions = [...seed.transactions];
    this.beneficiaries = DEMO_BENEFICIARIES.map((b) => ({ ...b }));
    this.budgets = seed.budgets.map((b) => ({ ...b }));
    this.savingsGoals = seed.savingsGoals.map((g) => ({ ...g }));
  }

  public setSimulateNextFailure(shouldFail: boolean): void {
    this.simulateNextFailure = shouldFail;
  }

  public setDemoPin(newPin: string): void {
    if (!/^\d{4}$/.test(newPin)) {
      throw new FinSightError({
        code: 'INVALID_INPUT',
        message: 'PIN must be 4 digits',
        userMessage: 'Transaction PIN must be exactly 4 digits.',
      });
    }
    this.demoPin = newPin;
    this.pinFailedAttempts = 0;
    this.pinLockedUntilMs = 0;
  }

  public async getCurrentSession(): Promise<AuthSession | null> {
    return this.session;
  }

  public async signInWithDemo(): Promise<AuthSession> {
    this.session = {
      userId: 'user_simon_demo',
      email: 'simon@finsight.demo',
      fullName: 'Simon Samuel',
      isDemo: true,
    };
    return this.session;
  }

  public async signOut(): Promise<void> {
    this.session = null;
  }

  public async verifyTransactionPin(pin: string): Promise<boolean> {
    const now = this.nowFn();
    if (now < this.pinLockedUntilMs) {
      throw new FinSightError({
        code: 'PIN_LOCKED',
        message: 'Transaction PIN temporarily locked after repeated failed attempts',
        userMessage: 'Too many incorrect PIN attempts. Please wait 5 minutes or reset demo PIN.',
      });
    }
    if (!/^\d{4}$/.test(pin)) {
      throw new FinSightError({
        code: 'INVALID_INPUT',
        message: 'PIN must be 4 digits',
        userMessage: 'Enter a valid 4-digit transaction PIN.',
      });
    }
    // In demo simulator, accept configured demo PIN (default 1234)
    if (pin !== this.demoPin) {
      this.pinFailedAttempts += 1;
      if (this.pinFailedAttempts >= 3) {
        this.pinLockedUntilMs = now + 5 * 60 * 1000;
        throw new FinSightError({
          code: 'PIN_LOCKED',
          message: 'PIN locked after 3 failed attempts',
          userMessage: 'Incorrect PIN entered 3 times. Transaction PIN is temporarily locked.',
        });
      }
      return false;
    }
    this.pinFailedAttempts = 0;
    return true;
  }

  public async getBanks(): Promise<BankInfo[]> {
    return NIGERIAN_BANKS.filter((bank) => bank.code !== '999001');
  }

  public async getAccounts(): Promise<Account[]> {
    return [{ ...this.account }];
  }

  public async getBalance(accountId: string): Promise<Balance> {
    if (accountId !== this.account.id) {
      throw new FinSightError({ code: 'NOT_FOUND', message: `Unknown account ${accountId}` });
    }
    const bal = this.ledger.getBalance(accountId);
    return {
      accountId,
      currency: 'NGN',
      availableBalanceKobo: bal,
      ledgerBalanceKobo: bal,
      asOfIso: new Date(this.nowFn()).toISOString(),
    };
  }

  public async getTransactions(filters?: TransactionFilters): Promise<Transaction[]> {
    let list = [...this.transactions];
    if (filters?.accountId) {
      list = list.filter((t) => t.accountId === filters.accountId);
    }
    if (filters?.direction && filters.direction !== 'all') {
      list = list.filter((t) => t.direction === filters.direction);
    }
    if (filters?.category) {
      list = list.filter((t) => t.category === filters.category);
    }
    if (filters?.fromIso) list = list.filter((tx) => Date.parse(tx.createdAtIso) >= Date.parse(filters.fromIso!));
    if (filters?.toIso) list = list.filter((tx) => Date.parse(tx.createdAtIso) <= Date.parse(filters.toIso!));
    if (filters?.searchQuery?.trim()) {
      const q = filters.searchQuery.trim().toLowerCase();
      list = list.filter(
        (t) =>
          t.counterpartyName.toLowerCase().includes(q) ||
          t.narration.toLowerCase().includes(q) ||
          t.reference.toLowerCase().includes(q),
      );
    }
    if (filters?.limit && filters.limit > 0) {
      list = list.slice(0, filters.limit);
    }
    return list;
  }

  public async getBeneficiaries(): Promise<Beneficiary[]> {
    return [...this.beneficiaries];
  }

  public async addBeneficiary(input: Omit<Beneficiary, 'id'>): Promise<Beneficiary> {
    const existing = this.beneficiaries.find(
      (b) => b.accountNumber === input.accountNumber && b.bankCode === input.bankCode,
    );
    if (existing) return existing;
    const created: Beneficiary = { ...input, id: `ben_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` };
    this.beneficiaries.unshift(created);
    return created;
  }

  public async removeBeneficiary(beneficiaryId: string): Promise<void> {
    this.beneficiaries = this.beneficiaries.filter((b) => b.id !== beneficiaryId);
  }

  public async resolveBeneficiary(request: BeneficiaryRequest): Promise<ResolvedBeneficiary> {
    const cleanAcc = request.accountNumber.replace(/\D/g, '');
    if (cleanAcc.length !== 10) {
      throw new FinSightError({
        code: 'INVALID_INPUT',
        message: 'Nigerian NUBAN account number must be 10 digits',
        userMessage: 'Please enter a valid 10-digit Nigerian account number.',
      });
    }
    const bank = NIGERIAN_BANKS.find((b) => b.code === request.bankCode);
    if (!bank) {
      throw new FinSightError({
        code: 'NOT_FOUND',
        message: `Unsupported bank code: ${request.bankCode}`,
        userMessage: 'The selected bank could not be found.',
      });
    }

    if (bank.code === '999001') {
      throw new FinSightError({
        code: 'INVALID_INPUT',
        message: 'Sign in to a registered account to send money to another FinSight user.',
        userMessage: 'Explore demo cannot credit registered users. Sign in to use FinSight transfers.',
      });
    }

    const known = this.beneficiaries.find(
      (b) => b.accountNumber === cleanAcc && b.bankCode === request.bankCode,
    );
    if (known) {
      return {
        accountNumber: cleanAcc,
        bankCode: bank.code,
        bankName: bank.shortName,
        accountName: known.name,
        isKnownBeneficiary: true,
        beneficiaryId: known.id,
      };
    }

    const dirMatch = SIMULATED_DIRECTORY[cleanAcc];
    const resolvedName = dirMatch?.bankCode === bank.code ? dirMatch.accountName : `Simulated recipient (${cleanAcc.slice(-4)})`;
    return {
      accountNumber: cleanAcc,
      bankCode: bank.code,
      bankName: bank.shortName,
      accountName: resolvedName,
      isKnownBeneficiary: false,
    };
  }

  public async prepareTransfer(request: TransferRequest): Promise<TransferPreview> {
    if (request.senderAccountId !== this.account.id) {
      throw new FinSightError({ code: 'FORBIDDEN', message: 'Account ownership verification failed' });
    }
    const amountKobo = parseBigIntKobo(request.amountKobo);
    if (amountKobo <= 0) {
      throw new FinSightError({
        code: 'INVALID_INPUT',
        message: 'Transfer amount must be positive',
        userMessage: 'Enter an amount above ₦0.00.',
      });
    }

    const resolved = await this.resolveBeneficiary({
      accountNumber: request.recipientAccountNumber,
      bankCode: request.recipientBankCode,
    });
    const recipientName = request.recipientName?.trim() || resolved.accountName;
    const feeKobo: KoboAmount = resolved.bankCode === '999001' ? 0 : this.feeKobo;
    const totalDebitKobo = amountKobo + feeKobo;
    const availableBalanceKobo = this.ledger.getBalance(this.account.id);

    if (totalDebitKobo > availableBalanceKobo) {
      throw new FinSightError({
        code: 'INSUFFICIENT_BALANCE',
        message: `Total debit ${totalDebitKobo} exceeds balance ${availableBalanceKobo}`,
        userMessage: `Your available balance (${formatNaira(availableBalanceKobo)}) cannot cover ${formatNaira(amountKobo)} plus the ${formatNaira(feeKobo)} fee.`,
      });
    }

    const narration = (request.narration ?? 'Transfer').trim() || 'Transfer';
    const snapshotHash = computeConfirmationSnapshotHash({
      senderAccountId: request.senderAccountId,
      recipientName,
      recipientAccountNumber: resolved.accountNumber,
      recipientBankCode: resolved.bankCode,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      narration,
    });

    const now = this.nowFn();
    const expiresAtMs = now + this.confirmationTtlMs;
    const confirmationSessionId = `conf_${now}_${Math.random().toString(36).slice(2, 8)}`;

    const warnings = evaluateTransferSafety({
      recipientAccountNumber: resolved.accountNumber,
      recipientBankCode: resolved.bankCode,
      recipientName,
      amountKobo,
      availableBalanceKobo,
      beneficiaries: this.beneficiaries,
      recentTransactions: this.transactions,
      nowMs: now,
    });

    const preview: TransferPreview = {
      confirmationSessionId,
      snapshotHash,
      expiresAtIso: new Date(expiresAtMs).toISOString(),
      senderAccountId: request.senderAccountId,
      recipientName,
      recipientAccountNumber: resolved.accountNumber,
      recipientBankCode: resolved.bankCode,
      recipientBankName: resolved.bankName,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      narration,
      warnings,
      state: 'awaiting_confirmation',
    };

    this.confirmationSessions.set(confirmationSessionId, {
      id: confirmationSessionId,
      snapshotHash,
      preview: { ...preview },
      expiresAtMs,
      status: 'active',
    });

    return preview;
  }

  public async invalidateConfirmation(confirmationSessionId: string): Promise<void> {
    const rec = this.confirmationSessions.get(confirmationSessionId);
    if (rec && rec.status === 'active') {
      rec.status = 'invalidated';
    }
  }

  private checkOperation(key: string, operation: string) {
    const prior = this.operationKeys.get(key);
    if (!key.trim() || (prior && prior !== operation)) {
      throw new FinSightError({ code: 'INVALID_INPUT', message: 'Request key does not match this operation' });
    }
  }

  public async executeTransfer(request: ConfirmedTransferRequest): Promise<TransferResult> {
    const operation = JSON.stringify(['transfer', request.confirmationSessionId, request.snapshotHash]);
    this.checkOperation(request.idempotencyKey, operation);
    const cached = this.idempotencyResults.get(request.idempotencyKey);
    if (cached) {
      return { ...cached, wasIdempotentReplay: true };
    }
    if (this.inFlightKeys.has(request.idempotencyKey)) {
      throw new FinSightError({
        code: 'DUPLICATE_IDEMPOTENCY_KEY',
        message: 'Transfer with this idempotency key is already processing',
        userMessage: 'This transfer is already in progress. Checking status instead of sending twice.',
      });
    }

    this.inFlightKeys.add(request.idempotencyKey);
    try {
      // 2. Confirmation session integrity check (Requirement Section 35)
      const session = this.confirmationSessions.get(request.confirmationSessionId);
      if (!session) {
        throw new FinSightError({
          code: 'NOT_FOUND',
          message: 'Confirmation session not found',
          userMessage: 'Your transfer review session could not be found. Please review the transfer again.',
        });
      }
      if (session.status === 'used') {
        throw new FinSightError({
          code: 'CONFIRMATION_ALREADY_USED',
          message: 'Confirmation session already consumed',
          userMessage: 'This transfer confirmation has already been used.',
        });
      }
      if (session.status === 'invalidated') {
        throw new FinSightError({
          code: 'CONFIRMATION_INVALIDATED',
          message: 'Confirmation session was invalidated after details changed',
          userMessage: 'Transfer details changed after review. Please review the updated details first.',
        });
      }
      if (this.nowFn() > session.expiresAtMs || session.status === 'expired') {
        session.status = 'expired';
        throw new FinSightError({
          code: 'CONFIRMATION_EXPIRED',
          message: 'Confirmation session expired',
          userMessage: 'Your review session expired for safety. Please review the transfer again.',
        });
      }
      if (session.snapshotHash !== request.snapshotHash) {
        session.status = 'invalidated';
        throw new FinSightError({
          code: 'CONFIRMATION_INVALIDATED',
          message: 'Snapshot hash mismatch',
          userMessage: 'Transfer details no longer match what you reviewed. Please review again.',
        });
      }

      // 3. Transaction authentication check (never accept bare client claim without proof)
      if (request.authorization.method === 'pin') {
        const validPin = await this.verifyTransactionPin(request.authorization.pin ?? '');
        if (!validPin) {
          throw new FinSightError({
            code: 'PIN_INVALID',
            message: 'Incorrect transaction PIN',
            userMessage: 'The transaction PIN you entered is incorrect. No money was debited.',
          });
        }
      } else if (
        request.authorization.method !== 'biometric_plus_session' ||
        !request.authorization.sessionChallengeToken
      ) {
        throw new FinSightError({
          code: 'UNAUTHORIZED',
          message: 'Biometric authentication requires a valid server session challenge token',
          userMessage: 'Session verification is required before completing this transfer.',
        });
      }

      // Recheck after the asynchronous PIN step, including parallel submissions with different keys.
      if (session.status !== 'active' || this.confirmationSessions.get(request.confirmationSessionId) !== session ||
          this.nowFn() >= session.expiresAtMs) {
        throw new FinSightError({ code: 'CONFIRMATION_INVALIDATED', message: 'Review this transfer again' });
      }
      // 4. Simulated failure flag (no ledger debit)
      if (this.simulateNextFailure) {
        this.simulateNextFailure = false;
        this.txSeq += 1;
        const failedTx: Transaction = {
          id: `tx_${this.txSeq}`,
          accountId: session.preview.senderAccountId,
          reference: `FS-FAIL-${this.txSeq}`,
          idempotencyKey: request.idempotencyKey,
          direction: 'debit',
          kind: 'transfer_out',
          state: 'failed',
          amountKobo: session.preview.amountKobo,
          feeKobo: 0,
          totalDebitKobo: 0,
          counterpartyName: session.preview.recipientName,
          counterpartyAccountNumber: session.preview.recipientAccountNumber,
          counterpartyBankName: session.preview.recipientBankName,
          counterpartyBankCode: session.preview.recipientBankCode,
          narration: session.preview.narration,
          category: 'Transfers',
          createdAtIso: new Date(this.nowFn()).toISOString(),
        };
        this.transactions.unshift(failedTx);
        throw new FinSightError({
          code: 'INTERNAL_ERROR',
          message: 'Simulated transfer failure',
          userMessage: 'We could not complete this simulated transfer. No money was debited.',
          details: { transaction: failedTx },
        });
      }

      // 5. Atomic double-entry ledger posting
      this.txSeq += 1;
      const nowIso = new Date(this.nowFn()).toISOString();
      const txId = `tx_${this.txSeq}`;
      const reference = `FS-${this.preset.toUpperCase()}-${this.txSeq}`;

      this.ledger.postDebitWithFee({
        transactionId: txId,
        accountId: session.preview.senderAccountId,
        principalKobo: session.preview.amountKobo,
        feeKobo: session.preview.feeKobo,
        createdAtIso: nowIso,
      });

      session.status = 'used';
      const newBalance = this.ledger.getBalance(session.preview.senderAccountId);
      this.account.availableBalanceKobo = newBalance;
      this.account.ledgerBalanceKobo = newBalance;

      const completedTx: Transaction = {
        id: txId,
        accountId: session.preview.senderAccountId,
        reference,
        idempotencyKey: request.idempotencyKey,
        direction: 'debit',
        kind: 'transfer_out',
        state: 'successful',
        amountKobo: session.preview.amountKobo,
        feeKobo: session.preview.feeKobo,
        totalDebitKobo: session.preview.totalDebitKobo,
        counterpartyName: session.preview.recipientName,
        counterpartyAccountNumber: session.preview.recipientAccountNumber,
        counterpartyBankName: session.preview.recipientBankName,
        counterpartyBankCode: session.preview.recipientBankCode,
        narration: session.preview.narration,
        category: this.inferCategory(session.preview.narration),
        createdAtIso: nowIso,
        completedAtIso: nowIso,
      };
      this.transactions.unshift(completedTx);

      if (request.saveBeneficiary) {
        await this.addBeneficiary({
          name: session.preview.recipientName,
          accountNumber: session.preview.recipientAccountNumber,
          bankCode: session.preview.recipientBankCode,
          bankName: session.preview.recipientBankName,
          isTrusted: true,
          lastUsedAtIso: nowIso,
        });
      }

      const updatedBalance: Balance = {
        accountId: this.account.id,
        currency: 'NGN',
        availableBalanceKobo: newBalance,
        ledgerBalanceKobo: newBalance,
        asOfIso: nowIso,
      };

      const receiptSummaryText = [
        `FinSight Simulated Transfer Receipt`,
        `Reference: ${reference}`,
        `Recipient: ${completedTx.counterpartyName} (${completedTx.counterpartyBankName})`,
        `Amount: ${formatNaira(completedTx.amountKobo)} (${koboToSpokenNaira(completedTx.amountKobo)})`,
        `Fee: ${formatNaira(completedTx.feeKobo)}`,
        `Total debited: ${formatNaira(completedTx.totalDebitKobo)}`,
        `New balance: ${formatNaira(newBalance)}`,
        `Status: Successful (Demo simulation)`,
      ].join('\n');

      const result: TransferResult = {
        transaction: completedTx,
        updatedBalance,
        receiptSummaryText,
        wasIdempotentReplay: false,
      };
      this.operationKeys.set(request.idempotencyKey, operation);
      this.idempotencyResults.set(request.idempotencyKey, result);
      return result;
    } finally {
      this.inFlightKeys.delete(request.idempotencyKey);
    }
  }

  public async getTransactionStatus(transactionId: string): Promise<Transaction | null> {
    return this.transactions.find((t) => t.id === transactionId || t.reference === transactionId) ?? null;
  }

  /**
   * Simulates an incoming credit (e.g. for testing incoming alerts & balance updates).
   */
  public async simulateIncomingCredit(params: {
    senderName: string;
    amountKobo: KoboAmount;
    narration?: string;
  }): Promise<Transaction> {
    const amountKobo = parseBigIntKobo(params.amountKobo);
    if (amountKobo <= 0) {
      throw new FinSightError({ code: 'INVALID_INPUT', message: 'Incoming amount must be > 0' });
    }
    this.txSeq += 1;
    const txId = `tx_${this.txSeq}`;
    const nowIso = new Date(this.nowFn()).toISOString();

    this.ledger.postCredit({
      transactionId: txId,
      accountId: this.account.id,
      amountKobo,
      sourceSystemAccount: SYSTEM_ACCOUNTS.CLEARING,
      createdAtIso: nowIso,
    });

    const newBalance = this.ledger.getBalance(this.account.id);
    this.account.availableBalanceKobo = newBalance;
    this.account.ledgerBalanceKobo = newBalance;

    const tx: Transaction = {
      id: txId,
      accountId: this.account.id,
      reference: `FS-IN-${this.txSeq}`,
      direction: 'credit',
      kind: 'transfer_in',
      state: 'successful',
      amountKobo,
      feeKobo: 0,
      totalDebitKobo: 0,
      counterpartyName: params.senderName,
      narration: params.narration ?? 'Incoming simulated transfer',
      category: 'Income',
      createdAtIso: nowIso,
      completedAtIso: nowIso,
    };
    this.transactions.unshift(tx);
    return tx;
  }

  public async payBill(request: BillPaymentRequest): Promise<TransferResult> {
    if (request.accountId !== this.account.id || request.authorization.method !== 'pin') {
      throw new FinSightError({ code: 'UNAUTHORIZED', message: 'Payment requires your account and PIN.' });
    }
    const operation = JSON.stringify(['bill',request.accountId,request.serviceType,request.providerName,
      request.customerIdentifier,request.amountKobo,request.planName]);
    if (!(await this.verifyTransactionPin(request.authorization.pin ?? ''))) {
      throw new FinSightError({ code: 'PIN_INVALID', message: 'Incorrect PIN. No payment was made.' });
    }
    this.checkOperation(request.idempotencyKey,operation);
    const cached = this.idempotencyResults.get(request.idempotencyKey);
    if (cached) return { ...cached, wasIdempotentReplay: true };

    const amountKobo = parseBigIntKobo(request.amountKobo);
    if (amountKobo <= 0) {
      throw new FinSightError({ code: 'INVALID_INPUT', message: 'Bill amount must be > 0' });
    }

    this.txSeq += 1;
    const txId = `tx_${this.txSeq}`;
    const nowIso = new Date(this.nowFn()).toISOString();

    this.ledger.postDebitWithFee({
      transactionId: txId,
      accountId: request.accountId,
      principalKobo: amountKobo,
      feeKobo: 0,
      createdAtIso: nowIso,
    });

    const newBalance = this.ledger.getBalance(request.accountId);
    this.account.availableBalanceKobo = newBalance;
    this.account.ledgerBalanceKobo = newBalance;

    const tx: Transaction = {
      id: txId,
      accountId: request.accountId,
      reference: `FS-BILL-${this.txSeq}`,
      idempotencyKey: request.idempotencyKey,
      direction: 'debit',
      kind: request.serviceType,
      state: 'successful',
      amountKobo,
      feeKobo: 0,
      totalDebitKobo: amountKobo,
      counterpartyName: `${request.providerName} (${request.customerIdentifier})`,
      narration: request.planName ?? `${request.serviceType} purchase`,
      category: request.serviceType === 'electricity' ? 'Bills' : 'Airtime & Data',
      createdAtIso: nowIso,
      completedAtIso: nowIso,
    };
    this.transactions.unshift(tx);

    const result: TransferResult = {
      transaction: tx,
      updatedBalance: {
        accountId: request.accountId,
        currency: 'NGN',
        availableBalanceKobo: newBalance,
        ledgerBalanceKobo: newBalance,
        asOfIso: nowIso,
      },
      receiptSummaryText: `${request.providerName} ${request.serviceType} payment of ${formatNaira(amountKobo)} for ${request.customerIdentifier} succeeded.`,
      wasIdempotentReplay: false,
    };
    this.operationKeys.set(request.idempotencyKey, operation);
    this.idempotencyResults.set(request.idempotencyKey, result);
    return result;
  }

  public async getSpendingSummary(period: 'daily' | 'weekly' | 'monthly' = 'monthly'): Promise<SpendingSummary> {
    const now = this.nowFn();
    const start = lagosPeriodStart(period, now);
    const scoped = this.transactions.filter(t => t.state === 'successful' &&
      Date.parse(t.createdAtIso) >= start && Date.parse(t.createdAtIso) <= now);

    let totalSpentKobo = 0;
    let totalIncomeKobo = 0;
    const byCategory = new Map<SpendingCategory, { amount: number; count: number }>();

    for (const tx of scoped) {
      if (tx.direction === 'credit') {
        totalIncomeKobo += tx.amountKobo;
      } else {
        totalSpentKobo += tx.totalDebitKobo;
        const cur = byCategory.get(tx.category) ?? { amount: 0, count: 0 };
        cur.amount += tx.totalDebitKobo;
        cur.count += 1;
        byCategory.set(tx.category, cur);
      }
    }

    const categories: CategoryBreakdown[] = Array.from(byCategory.entries())
      .map(([category, info]) => ({
        category,
        amountKobo: info.amount,
        percentage: totalSpentKobo > 0 ? Math.round((info.amount / totalSpentKobo) * 100) : 0,
        transactionCount: info.count,
      }))
      .sort((a, b) => b.amountKobo - a.amountKobo);

    const highest = categories[0];
    const periodLabel = period === 'daily' ? 'Today' : period === 'weekly' ? 'This week' : 'This month';
    const narrativeSummary = highest
      ? `You spent ${koboToSpokenNaira(totalSpentKobo)} ${periodLabel.toLowerCase()}. Your highest category is ${highest.category} at ${koboToSpokenNaira(highest.amountKobo)}, which represents ${highest.percentage} percent of your total spending.`
      : `You have no spending recorded for ${periodLabel.toLowerCase()}.`;

    return {
      periodLabel,
      totalSpentKobo,
      totalIncomeKobo,
      highestCategory: highest,
      categories,
      narrativeSummary,
    };
  }

  public async getBudgets(): Promise<Budget[]> {
    return [...this.budgets];
  }

  public async createBudget(category: SpendingCategory, limitKobo: KoboAmount): Promise<Budget> {
    const cleanLimit = parseBigIntKobo(limitKobo);
    const existing = this.budgets.find((b) => b.category === category);
    if (existing) {
      existing.limitKobo = cleanLimit;
      return { ...existing };
    }
    const spentKobo = this.transactions
      .filter((t) => t.direction === 'debit' && t.state === 'successful' && t.category === category)
      .reduce((acc, t) => acc + t.amountKobo, 0);
    const created: Budget = {
      id: `bud_${category.toLowerCase().replace(/\W+/g, '_')}`,
      category,
      limitKobo: cleanLimit,
      spentKobo,
      periodLabel: 'November 2026',
      alertThresholdPercent: 80,
    };
    this.budgets.push(created);
    return created;
  }

  public async getSavingsGoals(): Promise<SavingsGoal[]> {
    return [...this.savingsGoals];
  }

  public async contributeSavingsGoal(
    goalId: string,
    amountKobo: KoboAmount,
    idempotencyKey: string,
  ): Promise<SavingsGoal> {
    const goal = this.savingsGoals.find((g) => g.id === goalId);
    if (!goal) {
      throw new FinSightError({ code: 'NOT_FOUND', message: `Savings goal ${goalId} not found` });
    }
    const cleanAmount = parseBigIntKobo(amountKobo);
    const operation = JSON.stringify(['goal',goalId,cleanAmount]);
    this.checkOperation(idempotencyKey,operation);
    if (this.operationKeys.has(idempotencyKey)) return { ...goal };
    if (cleanAmount <= 0 || !Number.isSafeInteger(goal.savedKobo + cleanAmount)) {
      throw new FinSightError({ code: 'INVALID_INPUT', message: 'Enter a positive savings amount.' });
    }
    // Same as cloud tracking. Recording progress is not an authorised transfer.
    goal.savedKobo += cleanAmount;
    this.operationKeys.set(idempotencyKey, operation);
    return { ...goal };
  }

  public async getStatement(accountId: string, fromIso: string, toIso: string): Promise<AccountStatement> {
    if (accountId !== this.account.id) {
      throw new FinSightError({ code: 'NOT_FOUND', message: `Unknown account ${accountId}` });
    }
    const fromMs = Date.parse(fromIso);
    const toMs = Date.parse(toIso);
    const txs = this.transactions.filter((t) => {
      const ts = Date.parse(t.createdAtIso);
      if (!Number.isFinite(ts)) return true;
      return (!Number.isFinite(fromMs) || ts >= fromMs) && (!Number.isFinite(toMs) || ts <= toMs);
    });
    const totalCreditsKobo = txs.filter((t) => t.direction === 'credit' && t.state === 'successful').reduce((s, t) => s + t.amountKobo, 0);
    const totalDebitsKobo = txs.filter((t) => t.direction === 'debit' && t.state === 'successful').reduce((s, t) => s + t.totalDebitKobo, 0);
    const later = this.transactions.filter(t => t.state === 'successful' && Date.parse(t.createdAtIso) > toMs);
    const closing = this.ledger.getBalance(accountId) - later.reduce((v,t) =>
      v + (t.direction === 'credit' ? t.amountKobo : -t.totalDebitKobo),0);
    const opening = closing - totalCreditsKobo + totalDebitsKobo;

    return {
      accountId,
      accountNumber: this.account.accountNumber,
      accountName: this.account.accountName,
      periodLabel: `${fromIso.slice(0, 10)} to ${toIso.slice(0, 10)}`,
      openingBalanceKobo: opening,
      closingBalanceKobo: closing,
      totalCreditsKobo,
      totalDebitsKobo,
      transactions: txs,
      accessibleTextSummary: `Account statement for ${this.account.accountName}. Opening balance ${koboToSpokenNaira(opening)}. Total received ${koboToSpokenNaira(totalCreditsKobo)}. Total debited ${koboToSpokenNaira(totalDebitsKobo)}. Closing balance ${koboToSpokenNaira(closing)}.`,
    };
  }

  public reconcile(): ReturnType<DoubleEntryLedger['reconcileAccount']> {
    return this.ledger.reconcileAccount(this.account.id, this.account.ledgerBalanceKobo);
  }

  private inferCategory(narration: string): Transaction['category'] {
    const low = narration.toLowerCase();
    if (low.includes('food') || low.includes('lunch') || low.includes('dinner') || low.includes('grocer')) return 'Food';
    if (low.includes('uber') || low.includes('bolt') || low.includes('transport') || low.includes('bus')) return 'Transport';
    if (low.includes('electric') || low.includes('ekedc') || low.includes('ikedc') || low.includes('bill')) return 'Bills';
    if (low.includes('airtime') || low.includes('data')) return 'Airtime & Data';
    return 'Transfers';
  }
}

