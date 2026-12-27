import type {
  Account,
  AccountStatement,
  Balance,
  BankInfo,
  BankingAdapter,
  BankingCapabilities,
  Beneficiary,
  BeneficiaryRequest,
  BillPaymentRequest,
  Budget,
  ConfirmedTransferRequest,
  FraudWarning,
  ResolvedBeneficiary,
  SavingsGoal,
  SpendingCategory,
  SpendingSummary,
  Transaction,
  TransactionFilters,
  TransferPreview,
  TransferRequest,
  TransferResult,
} from '@finsight/banking-contracts';
import { SIMULATED_DIRECTORY } from '@finsight/banking-simulator';
import {
  FinSightError,
  type KoboAmount,
  formatNaira,
  koboToSpokenNaira,
  parseBigIntKobo,
  lagosPeriodStart,
} from '@finsight/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getEdgeFunctionUrl, supabaseAnonKey } from './supabase.ts';

const TRANSFER_FEE_KOBO: KoboAmount = 1000; // ₦10.00 simulated transfer fee

function mapRowToTransaction(row: Record<string, unknown>, bankShortNames: Map<string, string>): Transaction {
  const bankCode = typeof row.counterparty_bank_code === 'string' ? row.counterparty_bank_code : undefined;
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    reference: String(row.reference),
    idempotencyKey: typeof row.idempotency_key === 'string' ? row.idempotency_key : undefined,
    direction: row.direction === 'credit' ? 'credit' : 'debit',
    kind: row.kind as Transaction['kind'],
    state: row.state as Transaction['state'],
    amountKobo: parseBigIntKobo(row.amount_kobo as string | number),
    feeKobo: parseBigIntKobo(row.fee_kobo as string | number),
    totalDebitKobo: parseBigIntKobo(row.total_debit_kobo as string | number),
    counterpartyName: String(row.counterparty_name ?? 'Recipient'),
    counterpartyAccountNumber:
      typeof row.counterparty_account_number === 'string' ? row.counterparty_account_number : undefined,
    counterpartyBankCode: bankCode,
    counterpartyBankName: bankCode ? bankShortNames.get(bankCode) : undefined,
    narration: String(row.narration ?? ''),
    category: (row.category as SpendingCategory) ?? 'Transfers',
    createdAtIso: String(row.created_at),
    completedAtIso: typeof row.completed_at === 'string' ? row.completed_at : undefined,
  };
}

export class SupabaseBankingAdapter implements BankingAdapter {
  public readonly adapterId = 'finsight-supabase-cloud';
  public readonly institutionName = 'FinSight Cloud Demo';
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

  private client: SupabaseClient;
  private ensuredForUserId: string | null = null;
  private bankCache: BankInfo[] | null = null;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  private async requireSession() {
    const { data, error } = await this.client.auth.getSession();
    if (error || !data.session?.user) {
      throw new FinSightError({
        code: 'UNAUTHORIZED',
        message: 'Supabase auth session missing',
        userMessage: 'Please sign in to your FinSight cloud account first.',
      });
    }
    return data.session;
  }

  private provisioning?: { id: string; task: Promise<void> };

  public async ensureWorkspace(): Promise<void> {
    const session = await this.requireSession();
    if (this.ensuredForUserId === session.user.id) return;
    if (this.provisioning?.id === session.user.id) return this.provisioning.task;
    const task = this.provisionWorkspace();
    this.provisioning = { id: session.user.id, task };
    try {
      await task;
      if (this.provisioning?.task === task) this.ensuredForUserId = session.user.id;
    } finally {
      if (this.provisioning?.task === task) this.provisioning = undefined;
    }
  }

  private async provisionWorkspace() {
    const { error } = await this.client.rpc('ensure_user_workspace');
    if (error) throw new FinSightError({ code: 'INTERNAL_ERROR', message: 'Could not load your account. Try again.' });
  }

  public resetLocalCache(): void {
    this.ensuredForUserId = null;
    this.provisioning = undefined;
    this.bankCache = null;
  }

  public async getBanks(): Promise<BankInfo[]> {
    if (this.bankCache) return this.bankCache;
    const { data, error } = await this.client
      .from('banks')
      .select('code, name, short_name, badge_color, badge_text')
      .eq('is_active', true)
      .order('short_name');
    if (error) {
      throw new FinSightError({
        code: 'NETWORK_TIMEOUT',
        message: error.message,
        userMessage: 'Unable to load Nigerian banks from Supabase.',
      });
    }
    this.bankCache = (data ?? []).map((b) => ({
      code: String(b.code),
      name: String(b.name),
      shortName: String(b.short_name),
      badgeColor: String(b.badge_color),
      badgeText: String(b.badge_text),
    }));
    return this.bankCache;
  }

  public async getAccounts(): Promise<Account[]> {
    await this.ensureWorkspace();
    const { data, error } = await this.client
      .from('accounts')
      .select('id, account_number, account_name, currency, available_balance_kobo, ledger_balance_kobo, is_demo')
      .order('created_at', { ascending: true });
    if (error) {
      throw new FinSightError({
        code: 'NETWORK_TIMEOUT',
        message: error.message,
        userMessage: 'Could not load cloud accounts.',
      });
    }
    return (data ?? []).map((a) => ({
      id: String(a.id),
      accountNumber: String(a.account_number),
      accountName: String(a.account_name),
      institutionName: this.institutionName,
      currency: 'NGN',
      availableBalanceKobo: parseBigIntKobo(a.available_balance_kobo),
      ledgerBalanceKobo: parseBigIntKobo(a.ledger_balance_kobo),
      isDemo: Boolean(a.is_demo),
    }));
  }

  public async getBalance(accountId: string): Promise<Balance> {
    await this.ensureWorkspace();
    const { data, error } = await this.client
      .from('accounts')
      .select('id, available_balance_kobo, ledger_balance_kobo')
      .eq('id', accountId)
      .single();
    if (error || !data) {
      throw new FinSightError({
        code: 'NOT_FOUND',
        message: error?.message ?? 'Account not found',
        userMessage: 'Account balance could not be loaded.',
      });
    }
    return {
      accountId: String(data.id),
      currency: 'NGN',
      availableBalanceKobo: parseBigIntKobo(data.available_balance_kobo),
      ledgerBalanceKobo: parseBigIntKobo(data.ledger_balance_kobo),
      asOfIso: new Date().toISOString(),
    };
  }

  public async getTransactions(filters?: TransactionFilters): Promise<Transaction[]> {
    await this.ensureWorkspace();
    const banks = await this.getBanks();
    const bankShortNames = new Map(banks.map((b) => [b.code, b.shortName]));

    const list: Transaction[] = [];
    const limit = filters?.searchQuery?.trim() ? undefined : filters?.limit;
    const pageSize = Math.min(limit || 500, 500);
    for (let offset = 0; ; offset += pageSize) {
      let query = this.client.from('transactions').select('*')
        .order('created_at', { ascending: false }).order('id', { ascending: false });
      if (filters?.accountId) query = query.eq('account_id', filters.accountId);
      if (filters?.direction && filters.direction !== 'all') query = query.eq('direction', filters.direction);
      if (filters?.category) query = query.eq('category', filters.category);
      if (filters?.fromIso) query = query.gte('created_at', filters.fromIso);
      if (filters?.toIso) query = query.lte('created_at', filters.toIso);
      const { data, error } = await query.range(offset, offset + pageSize - 1);
      if (error || !data) throw new FinSightError({ code: 'NETWORK_TIMEOUT', message: 'Could not load transactions.' });
      list.push(...data.map(row => mapRowToTransaction(row, bankShortNames)));
      if (data.length < pageSize || (limit && list.length >= limit)) break;
    }
    let matches = list;
    if (filters?.searchQuery?.trim()) {
      const q = filters.searchQuery.trim().toLowerCase();
      matches = list.filter(
        (t) =>
          t.counterpartyName.toLowerCase().includes(q) ||
          t.narration.toLowerCase().includes(q) ||
          t.reference.toLowerCase().includes(q),
      );
    }
    return filters?.limit ? matches.slice(0, filters.limit) : matches;
  }

  public async getBeneficiaries(): Promise<Beneficiary[]> {
    await this.ensureWorkspace();
    const banks = await this.getBanks();
    const bankShortNames = new Map(banks.map((b) => [b.code, b.shortName]));
    const { data, error } = await this.client
      .from('beneficiaries')
      .select('*')
      .order('last_used_at', { ascending: false, nullsFirst: false });
    if (error) {
      throw new FinSightError({
        code: 'NETWORK_TIMEOUT',
        message: error.message,
        userMessage: 'Could not load saved beneficiaries.',
      });
    }
    return (data ?? []).map((b) => ({
      id: String(b.id),
      name: String(b.name),
      alias: typeof b.alias === 'string' ? b.alias : undefined,
      accountNumber: String(b.account_number),
      bankCode: String(b.bank_code),
      bankName: bankShortNames.get(String(b.bank_code)) ?? 'Nigerian Bank',
      isTrusted: Boolean(b.is_trusted),
      lastUsedAtIso: typeof b.last_used_at === 'string' ? b.last_used_at : undefined,
    }));
  }

  public async addBeneficiary(input: Omit<Beneficiary, 'id'>): Promise<Beneficiary> {
    const session = await this.requireSession();
    await this.ensureWorkspace();
    const { data, error } = await this.client
      .from('beneficiaries')
      .upsert(
        {
          user_id: session.user.id,
          name: input.name,
          alias: input.alias ?? null,
          account_number: input.accountNumber,
          bank_code: input.bankCode,
          is_trusted: input.isTrusted,
          last_used_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,account_number,bank_code' },
      )
      .select()
      .single();
    if (error || !data) {
      throw new FinSightError({
        code: 'INTERNAL_ERROR',
        message: error?.message ?? 'Add beneficiary failed',
        userMessage: 'Could not save beneficiary.',
      });
    }
    const banks = await this.getBanks();
    const bank = banks.find((b) => b.code === String(data.bank_code));
    return {
      id: String(data.id),
      name: String(data.name),
      alias: typeof data.alias === 'string' ? data.alias : undefined,
      accountNumber: String(data.account_number),
      bankCode: String(data.bank_code),
      bankName: bank?.shortName ?? input.bankName,
      isTrusted: Boolean(data.is_trusted),
    };
  }

  public async removeBeneficiary(beneficiaryId: string): Promise<void> {
    await this.requireSession();
    const { error } = await this.client.from('beneficiaries').delete().eq('id', beneficiaryId);
    if (error) {
      throw new FinSightError({
        code: 'INTERNAL_ERROR',
        message: error.message,
        userMessage: 'Could not delete beneficiary.',
      });
    }
  }

  public async resolveBeneficiary(request: BeneficiaryRequest): Promise<ResolvedBeneficiary> {
    const cleanAcc = request.accountNumber.replace(/\D/g, '');
    if (cleanAcc.length !== 10) {
      throw new FinSightError({
        code: 'INVALID_INPUT',
        message: '10 digits required',
        userMessage: 'Please enter a valid 10-digit Nigerian NUBAN account number.',
      });
    }
    const banks = await this.getBanks();
    const bank = banks.find((b) => b.code === request.bankCode);
    if (!bank) {
      throw new FinSightError({
        code: 'NOT_FOUND',
        message: 'Unsupported bank code',
        userMessage: 'The selected bank could not be found.',
      });
    }
    const beneficiaries = await this.getBeneficiaries();
    const known = beneficiaries.find((b) => b.accountNumber === cleanAcc && b.bankCode === request.bankCode);

    if (bank.code === '999001') {
      const { data: lookup, error: lookupErr } = await this.client.rpc('resolve_finsight_recipient', {
        p_account_number: cleanAcc,
      });
      if (lookupErr) {
        const isRateLimit = lookupErr.message.includes('RATE_LIMITED');
        throw new FinSightError({
          code: isRateLimit ? 'NETWORK_TIMEOUT' : 'INVALID_INPUT',
          message: lookupErr.message,
          userMessage: isRateLimit
            ? 'Too many account lookups in a row. Please wait a minute before trying again.'
            : lookupErr.message,
        });
      }
      if (!lookup?.found) {
        throw new FinSightError({
          code: 'NOT_FOUND',
          message: 'FinSight recipient account not found',
          userMessage: 'No registered FinSight simulated account matches that 10-digit account number.',
        });
      }
      if (lookup.is_self) {
        throw new FinSightError({
          code: 'INVALID_INPUT',
          message: 'Self transfer blocked',
          userMessage: 'You cannot send a transfer to your own FinSight account number.',
        });
      }
      return {
        accountNumber: cleanAcc,
        bankCode: '999001',
        bankName: 'FinSight',
        accountName: String(lookup.account_name),
        isKnownBeneficiary: Boolean(known),
        beneficiaryId: known?.id,
      };
    }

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
    const dir = SIMULATED_DIRECTORY[cleanAcc];
    return {
      accountNumber: cleanAcc,
      bankCode: bank.code,
      bankName: bank.shortName,
      accountName: dir?.bankCode === bank.code ? dir.accountName : `Simulated recipient (${cleanAcc.slice(-4)})`,
      isKnownBeneficiary: false,
    };
  }

  public async prepareTransfer(request: TransferRequest): Promise<TransferPreview> {
    await this.ensureWorkspace();
    const amountKobo = request.amountKobo;
    if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
      throw new FinSightError({
        code: 'INVALID_INPUT',
        message: 'Positive integer kobo required',
        userMessage: 'Enter an amount above ₦0.00.',
      });
    }

    const resolved = await this.resolveBeneficiary({
      accountNumber: request.recipientAccountNumber,
      bankCode: request.recipientBankCode,
    });
    const recipientName = resolved.accountName;
    const feeKobo: KoboAmount = resolved.bankCode === '999001' ? 0 : TRANSFER_FEE_KOBO;
    const totalDebitKobo = amountKobo + feeKobo;
    const balance = await this.getBalance(request.senderAccountId);

    if (totalDebitKobo > balance.availableBalanceKobo) {
      throw new FinSightError({
        code: 'INSUFFICIENT_BALANCE',
        message: 'Insufficient balance',
        userMessage: `Your available balance (${formatNaira(balance.availableBalanceKobo)}) cannot cover ${formatNaira(amountKobo)} plus the ${formatNaira(feeKobo)} fee.`,
      });
    }

    const narration = (request.narration ?? 'Transfer').trim() || 'Transfer';
    const { data, error } = await this.client.rpc('prepare_confirmed_transfer', {
      p_account_id: request.senderAccountId,
      p_recipient_name: recipientName,
      p_recipient_account_number: resolved.accountNumber,
      p_recipient_bank_code: resolved.bankCode,
      p_amount_kobo: amountKobo,
      p_fee_kobo: feeKobo,
      p_snapshot_hash: null,
      p_narration: narration,
    });

    if (data?.error) throw new FinSightError({ code: 'NOT_FOUND', message: 'Verify the recipient again.' });
    if (error || !data?.confirmation_session_id || typeof data.snapshot_hash !== 'string' || !data.payload) {
      throw new FinSightError({
        code: 'INVALID_INPUT',
        message: error?.message ?? 'Could not prepare cloud confirmation session',
        userMessage: error?.message ?? 'Cloud transfer review is currently unavailable.',
      });
    }

    const warnings: FraudWarning[] = [];
    if (!resolved.isKnownBeneficiary) {
      warnings.push({
        code: 'NEW_BENEFICIARY',
        severity: 'warning',
        title: 'New recipient',
        message: `You are sending money to a new beneficiary (${recipientName}). Please verify account ${resolved.accountNumber} before authorising.`,
      });
    }
    if (amountKobo >= 5_000_000 || amountKobo > Math.floor(balance.availableBalanceKobo / 2)) {
      warnings.push({
        code: 'UNUSUALLY_LARGE_AMOUNT',
        severity: 'high',
        title: 'Large transfer amount',
        message: `This transfer of ${formatNaira(amountKobo)} is a significant share of your balance.`,
      });
    }

    return {
      confirmationSessionId: String(data.confirmation_session_id),
      snapshotHash: data.snapshot_hash,
      expiresAtIso: String(data.expires_at),
      senderAccountId: request.senderAccountId,
      recipientName: String(data.payload.recipient_name),
      recipientAccountNumber: String(data.payload.recipient_account_number),
      recipientBankCode: String(data.payload.recipient_bank_code),
      recipientBankName: String(data.payload.recipient_bank_name),
      amountKobo: parseBigIntKobo(data.payload.amount_kobo),
      feeKobo: parseBigIntKobo(data.payload.fee_kobo),
      totalDebitKobo: parseBigIntKobo(data.payload.total_debit_kobo),
      narration: String(data.payload.narration),
      warnings,
      state: 'awaiting_confirmation',
    };
  }

  public async invalidateConfirmation(confirmationSessionId: string): Promise<void> {
    await this.client.rpc('invalidate_confirmation_session', {
      p_session_id: confirmationSessionId,
    });
  }

  public async executeTransfer(request: ConfirmedTransferRequest): Promise<TransferResult> {
    const session = await this.requireSession();
    if (request.authorization.method !== 'pin' || !request.authorization.pin) {
      throw new FinSightError({
        code: 'UNAUTHORIZED',
        message: 'Server-verified PIN required for cloud execution',
        userMessage: 'Please enter your 4-digit transaction PIN to authorise this cloud transfer.',
      });
    }

    let accepted = false;
    try {
      const resp = await fetch(getEdgeFunctionUrl('transfer-execute'), {
        signal: AbortSignal.timeout(15_000),
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: supabaseAnonKey,
        },
        body: JSON.stringify({
          action: 'transfer',
          confirmationSessionId: request.confirmationSessionId,
          snapshotHash: request.snapshotHash,
          idempotencyKey: request.idempotencyKey,
          correlationId: request.correlationId,
          saveBeneficiary: Boolean(request.saveBeneficiary),
          pin: request.authorization.pin,
        }),
      });

      const payload = (await resp.json()) as Record<string, unknown>;
      if (!resp.ok) {
        if (resp.status >= 500) throw new Error('Cloud transfer result could not be confirmed');
        const code = (payload.code as FinSightError['code']) ?? 'INVALID_INPUT';
        throw new FinSightError({
          code,
          message: String(payload.message ?? 'Cloud transfer rejected'),
          userMessage: String(payload.message ?? 'Transfer could not be completed.'),
        });
      }

      accepted = true;
      const txId = String(payload.transaction_id);
      const tx = await this.getTransactionStatus(txId);
      if (!tx || tx.state !== 'successful' || tx.idempotencyKey !== request.idempotencyKey) {
        throw new FinSightError({
          code: 'NETWORK_TIMEOUT',
          message: 'Cloud transfer returned without readable transaction details',
        });
      }
      const updatedBalance = await this.getBalance(tx.accountId);

      const receiptSummaryText = `FinSight Cloud Demo Receipt: Sent ${formatNaira(tx.amountKobo)} (${koboToSpokenNaira(tx.amountKobo)}) to ${tx.counterpartyName}. Fee ${formatNaira(tx.feeKobo)}. Reference ${tx.reference}.`;
      return {
        transaction: tx,
        updatedBalance,
        receiptSummaryText,
        wasIdempotentReplay: Boolean(payload.was_idempotent_replay),
      };
    } catch (error) {
      if (!accepted && error instanceof FinSightError && error.code !== 'NETWORK_TIMEOUT') throw error;
      throw new FinSightError({
        code: 'NETWORK_TIMEOUT',
        message: 'Cloud transfer outcome could not be confirmed',
        userMessage: 'The transfer outcome is unknown. Check recent activity or retry this same confirmation. Do not start another transfer yet.',
      });
    }
  }

  public async setupTransactionPin(pin: string, currentPin?: string): Promise<void> {
    const session = await this.requireSession();
    const resp = await fetch(getEdgeFunctionUrl('pin-setup'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({ pin, currentPin }),
    });
    const payload = (await resp.json()) as Record<string, unknown>;
    if (!resp.ok) {
      throw new FinSightError({
        code: (payload.code as FinSightError['code']) ?? 'INVALID_INPUT',
        message: String(payload.message ?? 'PIN setup failed'),
        userMessage: String(payload.message ?? 'Could not save your transaction PIN.'),
      });
    }
  }

  public async payBill(request: BillPaymentRequest): Promise<TransferResult> {
    const session = await this.requireSession();
    if (request.authorization.method !== 'pin' || !request.authorization.pin) {
      throw new FinSightError({
        code: 'UNAUTHORIZED',
        message: 'PIN required for bill payment',
        userMessage: 'Enter your 4-digit PIN to pay this bill.',
      });
    }
    try {
      const resp = await fetch(getEdgeFunctionUrl('transfer-execute'), {
        signal: AbortSignal.timeout(15_000),
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: supabaseAnonKey,
        },
        body: JSON.stringify({
          action: 'bill',
          accountId: request.accountId,
          kind: request.serviceType,
          providerName: request.providerName,
          customerIdentifier: request.customerIdentifier,
          amountKobo: request.amountKobo,
          narration: request.planName ?? `${request.providerName} ${request.customerIdentifier}`,
          idempotencyKey: request.idempotencyKey,
          correlationId: `bill_${Date.now()}`,
          pin: request.authorization.pin,
        }),
      });
      const payload = (await resp.json()) as Record<string, unknown>;
      if (resp.status >= 500) throw new Error('Unconfirmed payment');
      if (!resp.ok) {
        throw new FinSightError({
          code: (payload.code as FinSightError['code']) ?? 'INVALID_INPUT',
          message: String(payload.message ?? 'Bill payment rejected'),
          userMessage: String(payload.message ?? 'Bill payment could not be completed.'),
        });
      }
      const billTransaction = await this.getTransactionStatus(String(payload.transaction_id));
      if (!billTransaction || billTransaction.state !== 'successful' || billTransaction.idempotencyKey !== request.idempotencyKey) {
        throw new Error('Unable to verify receipt');
      }
      const updatedBalance = await this.getBalance(request.accountId);
      return {
        transaction: billTransaction,
        updatedBalance,
        receiptSummaryText: `FinSight Bill Receipt: ${formatNaira(request.amountKobo)} for ${request.providerName} (${request.customerIdentifier}). Reference ${billTransaction.reference}.`,
        wasIdempotentReplay: Boolean(payload.was_idempotent_replay),
      };
    } catch (error) {
      if (error instanceof FinSightError && !['NETWORK_TIMEOUT', 'NOT_FOUND'].includes(error.code)) throw error;
      throw new FinSightError({
        code: 'NETWORK_TIMEOUT',
        message: 'Payment unconfirmed. Check Activity before paying again. Retry here with unchanged details.',
      });
    }
  }

  public async getTransactionStatus(transactionId: string): Promise<Transaction | null> {
    const banks = await this.getBanks();
    const bankShortNames = new Map(banks.map((b) => [b.code, b.shortName]));
    const { data, error } = await this.client
      .from('transactions')
      .select('*')
      .eq('id', transactionId)
      .maybeSingle();
    if (error || !data) return null;
    return mapRowToTransaction(data as Record<string, unknown>, bankShortNames);
  }

  public async getSpendingSummary(period: 'daily' | 'weekly' | 'monthly' = 'monthly'): Promise<SpendingSummary> {
    const now = Date.now();
    const txs = await this.getTransactions({
      fromIso: new Date(lagosPeriodStart(period, now)).toISOString(), toIso: new Date(now).toISOString(),
    });
    const filtered = txs.filter(tx => tx.state === 'successful');

    let totalSpentKobo = 0;
    let totalIncomeKobo = 0;
    const catTotals = new Map<SpendingCategory, { amount: number; count: number }>();

    for (const tx of filtered) {
      if (tx.direction === 'credit') {
        totalIncomeKobo += tx.amountKobo;
      } else if (tx.state === 'successful') {
        totalSpentKobo += tx.totalDebitKobo;
        const prev = catTotals.get(tx.category) ?? { amount: 0, count: 0 };
        catTotals.set(tx.category, { amount: prev.amount + tx.totalDebitKobo, count: prev.count + 1 });
      }
    }

    const categories = Array.from(catTotals.entries())
      .map(([category, v]) => ({
        category,
        amountKobo: v.amount,
        percentage: totalSpentKobo > 0 ? Math.round((v.amount / totalSpentKobo) * 100) : 0,
        transactionCount: v.count,
      }))
      .sort((a, b) => b.amountKobo - a.amountKobo);

    return {
      periodLabel: period === 'daily' ? 'Today' : period === 'weekly' ? 'This week' : 'This month',
      totalSpentKobo,
      totalIncomeKobo,
      highestCategory: categories[0],
      categories,
      narrativeSummary:
        categories[0]
          ? `You spent ${koboToSpokenNaira(totalSpentKobo)} across ${filtered.filter((t) => t.direction === 'debit').length} debit transactions. Highest category: ${categories[0].category}.`
          : 'No cloud debit transactions recorded in this period yet.',
    };
  }

  public async getBudgets(): Promise<Budget[]> {
    await this.ensureWorkspace();
    const txs = await this.getTransactions({ direction: 'debit', fromIso: new Date(lagosPeriodStart('monthly', Date.now())).toISOString() });
    const { data, error } = await this.client
      .from('budget_categories')
      .select('id, category, limit_kobo, alert_threshold_percent');
    if (error) throw new FinSightError({ code: 'NETWORK_TIMEOUT', message: 'Could not load data. Try again.' });
    return (data ?? []).map((row) => {
      const category = String(row.category) as SpendingCategory;
      const spentKobo = txs
        .filter((t) => t.category === category && t.state === 'successful')
        .reduce((acc, t) => acc + t.totalDebitKobo, 0);
      return {
        id: String(row.id),
        category,
        limitKobo: parseBigIntKobo(row.limit_kobo),
        spentKobo,
        periodLabel: 'This month',
        alertThresholdPercent: Number(row.alert_threshold_percent ?? 80),
      };
    });
  }

  public async createBudget(category: SpendingCategory, limitKobo: KoboAmount): Promise<Budget> {
    const session = await this.requireSession();
    await this.ensureWorkspace();
    let { data: budgetRow } = await this.client
      .from('budgets')
      .select('id')
      .eq('user_id', session.user.id)
      .limit(1)
      .maybeSingle();

    if (!budgetRow) {
      const inserted = await this.client
        .from('budgets')
        .insert({ user_id: session.user.id, period_label: 'This month', total_limit_kobo: 6_500_000 })
        .select('id')
        .single();
      budgetRow = inserted.data;
    }

    if (!budgetRow) throw new FinSightError({ code: 'INTERNAL_ERROR', message: 'Could not load your budget.' });
    const { data, error } = await this.client
      .from('budget_categories')
      .upsert(
        {
          budget_id: budgetRow.id,
          user_id: session.user.id,
          category,
          limit_kobo: limitKobo,
          alert_threshold_percent: 80,
        },
        { onConflict: 'budget_id,category' },
      )
      .select()
      .single();

    if (error || !data) {
      throw new FinSightError({
        code: 'INTERNAL_ERROR',
        message: error?.message ?? 'Budget update failed',
        userMessage: 'Could not update your cloud budget limit.',
      });
    }

    return {
      id: String(data.id),
      category,
      limitKobo: parseBigIntKobo(data.limit_kobo),
      spentKobo: 0,
      periodLabel: 'This month',
      alertThresholdPercent: Number(data.alert_threshold_percent ?? 80),
    };
  }

  public async getSavingsGoals(): Promise<SavingsGoal[]> {
    await this.ensureWorkspace();
    const { data, error } = await this.client.from('savings_goals').select('*').order('created_at');
    if (error) throw new FinSightError({ code: 'NETWORK_TIMEOUT', message: 'Could not load data. Try again.' });
    return (data ?? []).map((g) => ({
      id: String(g.id),
      title: String(g.title),
      targetKobo: parseBigIntKobo(g.target_kobo),
      savedKobo: parseBigIntKobo(g.saved_kobo),
      deadlineLabel: String(g.deadline_label ?? 'Ongoing'),
    }));
  }

  public async contributeSavingsGoal(goalId: string, amountKobo: KoboAmount): Promise<SavingsGoal> {
    await this.requireSession();
    const { data, error } = await this.client.rpc('record_goal_progress', {
      p_goal_id: goalId, p_amount_kobo: amountKobo,
    }).single<{ id: string; title: string; target_kobo: number; saved_kobo: number; deadline_label: string | null }>();
    if (error || !data) {
      throw new FinSightError({
        code: 'INTERNAL_ERROR',
        message: error?.message ?? 'Savings update failed',
        userMessage: 'Could not update savings progress.',
      });
    }
    return {
      id: String(data.id),
      title: String(data.title),
      targetKobo: parseBigIntKobo(data.target_kobo),
      savedKobo: parseBigIntKobo(data.saved_kobo),
      deadlineLabel: String(data.deadline_label ?? 'Ongoing'),
    };
  }

  public async getStatement(accountId: string, fromIso: string, toIso: string): Promise<AccountStatement> {
    const account = (await this.getAccounts()).find(a => a.id === accountId);
    if (!account) throw new FinSightError({ code: 'NOT_FOUND', message: 'Account unavailable.' });
    const throughEnd = await this.getTransactions({ accountId, toIso });
    const delta = (rows: Transaction[]) => rows.reduce((value, tx) => tx.state !== 'successful' ? value :
      value + (tx.direction === 'credit' ? tx.amountKobo : -tx.totalDebitKobo), 0);
    const transactions = throughEnd.filter(tx => Date.parse(tx.createdAtIso) >= Date.parse(fromIso));
    const closing = delta(throughEnd);
    const totalCreditsKobo = transactions
      .filter((t) => t.direction === 'credit' && t.state === 'successful')
      .reduce((acc, t) => acc + t.amountKobo, 0);
    const totalDebitsKobo = transactions
      .filter((t) => t.direction === 'debit' && t.state === 'successful')
      .reduce((acc, t) => acc + t.totalDebitKobo, 0);
    return {
      accountId: account.id,
      accountNumber: account.accountNumber,
      accountName: account.accountName,
      periodLabel: `${fromIso.slice(0, 10)} to ${toIso.slice(0, 10)}`,
      openingBalanceKobo: closing - totalCreditsKobo + totalDebitsKobo,
      closingBalanceKobo: closing,
      totalCreditsKobo,
      totalDebitsKobo,
      transactions,
      accessibleTextSummary: `FinSight Cloud Statement for ${account.accountName}, account ${account.accountNumber}. Total received ${koboToSpokenNaira(totalCreditsKobo)}, total debited ${koboToSpokenNaira(totalDebitsKobo)}. Closing balance is ${koboToSpokenNaira(closing)}.`,
    };
  }

  public async resetDemoBalance(): Promise<KoboAmount> {
    const session = await this.requireSession();
    const resp = await fetch(getEdgeFunctionUrl('demo-reset'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({}),
    });
    const data = (await resp.json()) as Record<string, unknown>;
    if (!resp.ok) {
      throw new FinSightError({
        code: 'INTERNAL_ERROR',
        message: String(data.error ?? 'Demo reset failed'),
        userMessage: 'Could not reset cloud demo balance.',
      });
    }
    return parseBigIntKobo((data.available_balance_kobo as string | number) ?? 12_845_000);
  }

  public async reconcileAccount(accountId: string): Promise<{
    isAccountBalanced: boolean;
    recordedLedgerKobo: number;
    computedLedgerKobo: number;
  }> {
    const { data, error } = await this.client.rpc('reconcile_account_balance', {
      p_account_id: accountId,
    });
    if (error || !Array.isArray(data) || !data[0]) {
      return { isAccountBalanced: false, recordedLedgerKobo: 0, computedLedgerKobo: 0 };
    }
    return {
      isAccountBalanced: Boolean(data[0].is_balanced),
      recordedLedgerKobo: parseBigIntKobo(data[0].recorded_ledger_kobo),
      computedLedgerKobo: parseBigIntKobo(data[0].computed_ledger_kobo),
    };
  }

  public async getNotifications(): Promise<
    Array<{
      id: string;
      category: 'incoming' | 'outgoing' | 'failed' | 'security' | 'budget' | 'savings' | 'insight';
      title: string;
      body: string;
      createdAtLabel: string;
      transactionId?: string;
      isRead: boolean;
    }>
  > {
    await this.ensureWorkspace();
    const data: Array<Record<string, unknown>> = [];
    for (let offset = 0; ; offset += 250) {
      const page = await this.client.from('notifications')
        .select('id, category, title, body, is_read, created_at, transaction_id')
        .order('created_at', { ascending: false }).order('id').range(offset, offset + 249);
      if (page.error || !page.data) throw new FinSightError({ code: 'NETWORK_TIMEOUT', message: 'Could not load notifications.' });
      data.push(...page.data);
      if (page.data.length < 250) break;
    }
    return (data ?? []).map((n) => ({
      id: String(n.id),
      transactionId: typeof n.transaction_id === 'string' ? n.transaction_id : undefined,
      category: String(n.category) as 'incoming' | 'outgoing' | 'failed' | 'security' | 'budget' | 'savings' | 'insight',
      title: String(n.title),
      body: String(n.body),
      createdAtLabel: new Date(String(n.created_at)).toLocaleString(),
      isRead: Boolean(n.is_read),
    }));
  }

  public async markNotificationRead(id: string): Promise<void> {
    await this.requireSession();
    const { error } = await this.client.from('notifications').update({ is_read: true }).eq('id', id).select('id').single();
    if (error) throw new Error('Could not mark this notification as read. Try again.');
  }
}
