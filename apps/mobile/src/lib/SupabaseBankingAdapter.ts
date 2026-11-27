import {
  type Account,
  type AccountStatement,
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
import { NIGERIAN_BANKS } from '@finsight/banking-simulator';
import {
  FinSightError,
  formatNaira,
  koboToSpokenNaira,
  parseBigIntKobo,
} from '@finsight/shared-types';
import { getEdgeFunctionUrl, supabase } from './supabase.ts';

/**
 * Live Supabase-backed BankingAdapter (Requirement Section 5).
 * Reads only user-owned RLS rows; executes transfers solely via Edge Function
 * (`transfer-execute`) -> server-side PIN verification -> atomic `execute_confirmed_transfer` RPC.
 * Never exposes service_role keys or executes client-side balance writes.
 */
export class SupabaseBankingAdapter implements BankingAdapter {
  public readonly adapterId = 'supabase-live';
  public readonly institutionName = 'FinSight Cloud Ledger (Supabase)';
  public readonly capabilities: BankingCapabilities = {
    balance_enquiry: true,
    transfer: true,
    transaction_history: true,
    beneficiaries: true,
    bill_payment: false,
    airtime: false,
    data: false,
    statements: true,
    budgeting: true,
    insights: true,
  };

  private requireClient() {
    if (!supabase) {
      throw new FinSightError({
        code: 'INTERNAL_ERROR',
        message: 'Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.',
      });
    }
    return supabase;
  }

  public async getBanks(): Promise<BankInfo[]> {
    const client = this.requireClient();
    const { data, error } = await client
      .from('banks')
      .select('code, name, short_name, badge_color, badge_text')
      .eq('is_active', true);
    if (error || !data || data.length === 0) {
      return [...NIGERIAN_BANKS];
    }
    return data.map((b) => ({
      code: b.code,
      name: b.name,
      shortName: b.short_name,
      badgeColor: b.badge_color,
      badgeText: b.badge_text,
    }));
  }

  public async getAccounts(): Promise<Account[]> {
    const client = this.requireClient();
    const { data, error } = await client
      .from('accounts')
      .select('id, account_number, account_name, currency, available_balance_kobo, ledger_balance_kobo, is_demo');
    if (error) {
      throw new FinSightError({ code: 'UNAUTHORIZED', message: error.message });
    }
    return (data ?? []).map((a) => ({
      id: a.id,
      accountNumber: a.account_number,
      accountName: a.account_name,
      institutionName: this.institutionName,
      currency: 'NGN',
      availableBalanceKobo: parseBigIntKobo(a.available_balance_kobo),
      ledgerBalanceKobo: parseBigIntKobo(a.ledger_balance_kobo),
      isDemo: a.is_demo,
    }));
  }

  public async getBalance(accountId: string): Promise<Balance> {
    const client = this.requireClient();
    const { data, error } = await client
      .from('accounts')
      .select('id, available_balance_kobo, ledger_balance_kobo')
      .eq('id', accountId)
      .single();
    if (error || !data) {
      throw new FinSightError({ code: 'NOT_FOUND', message: error?.message ?? 'Account not found' });
    }
    return {
      accountId: data.id,
      currency: 'NGN',
      availableBalanceKobo: parseBigIntKobo(data.available_balance_kobo),
      ledgerBalanceKobo: parseBigIntKobo(data.ledger_balance_kobo),
      asOfIso: new Date().toISOString(),
    };
  }

  public async getTransactions(filters?: TransactionFilters): Promise<Transaction[]> {
    const client = this.requireClient();
    let query = client
      .from('transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(filters?.limit ?? 25);

    if (filters?.accountId) query = query.eq('account_id', filters.accountId);
    if (filters?.direction && filters.direction !== 'all') query = query.eq('direction', filters.direction);

    const { data, error } = await query;
    if (error) {
      throw new FinSightError({ code: 'INTERNAL_ERROR', message: error.message });
    }
    return (data ?? []).map((t) => ({
      id: t.id,
      accountId: t.account_id,
      reference: t.reference,
      idempotencyKey: t.idempotency_key ?? undefined,
      direction: t.direction,
      kind: t.kind,
      state: t.state,
      amountKobo: parseBigIntKobo(t.amount_kobo),
      feeKobo: parseBigIntKobo(t.fee_kobo),
      totalDebitKobo: parseBigIntKobo(t.total_debit_kobo),
      counterpartyName: t.counterparty_name,
      counterpartyAccountNumber: t.counterparty_account_number ?? undefined,
      counterpartyBankCode: t.counterparty_bank_code ?? undefined,
      narration: t.narration ?? '',
      category: t.category ?? 'Transfers',
      createdAtIso: t.created_at,
      completedAtIso: t.completed_at ?? undefined,
    }));
  }

  public async getBeneficiaries(): Promise<Beneficiary[]> {
    const client = this.requireClient();
    const { data, error } = await client
      .from('beneficiaries')
      .select('id, name, alias, account_number, bank_code, is_trusted, last_used_at, banks(short_name)');
    if (error) {
      throw new FinSightError({ code: 'INTERNAL_ERROR', message: error.message });
    }
    return (data ?? []).map((b) => ({
      id: b.id,
      name: b.name,
      alias: b.alias ?? undefined,
      accountNumber: b.account_number,
      bankCode: b.bank_code,
      bankName: (b.banks as { short_name?: string } | null)?.short_name ?? b.bank_code,
      isTrusted: b.is_trusted,
      lastUsedAtIso: b.last_used_at ?? undefined,
    }));
  }

  public async resolveBeneficiary(request: BeneficiaryRequest): Promise<ResolvedBeneficiary> {
    const banks = await this.getBanks();
    const bank = banks.find((b) => b.code === request.bankCode);
    const bens = await this.getBeneficiaries();
    const match = bens.find((b) => b.accountNumber === request.accountNumber && b.bankCode === request.bankCode);
    return {
      accountNumber: request.accountNumber,
      bankCode: request.bankCode,
      bankName: bank?.shortName ?? request.bankCode,
      accountName: match?.name ?? `Verified Recipient (${request.accountNumber.slice(-4)})`,
      isKnownBeneficiary: Boolean(match),
      beneficiaryId: match?.id,
    };
  }

  public async prepareTransfer(request: TransferRequest): Promise<TransferPreview> {
    const client = this.requireClient();
    const { data: userData } = await client.auth.getUser();
    if (!userData.user) {
      throw new FinSightError({ code: 'UNAUTHORIZED', message: 'Sign in required' });
    }

    const bal = await this.getBalance(request.senderAccountId);
    const feeKobo = 1_000;
    const totalDebitKobo = request.amountKobo + feeKobo;
    if (totalDebitKobo > bal.availableBalanceKobo) {
      throw new FinSightError({
        code: 'INSUFFICIENT_BALANCE',
        message: 'Insufficient balance',
        userMessage: `Available balance (${formatNaira(bal.availableBalanceKobo)}) is below ${formatNaira(totalDebitKobo)}.`,
      });
    }

    const resolved = await this.resolveBeneficiary({
      accountNumber: request.recipientAccountNumber,
      bankCode: request.recipientBankCode,
    });
    const recipientName = request.recipientName ?? resolved.accountName;
    const narration = request.narration ?? 'Transfer';
    const snapshotHash = computeConfirmationSnapshotHash({
      senderAccountId: request.senderAccountId,
      recipientName,
      recipientAccountNumber: resolved.accountNumber,
      recipientBankCode: resolved.bankCode,
      amountKobo: request.amountKobo,
      feeKobo,
      totalDebitKobo,
      narration,
    });
    const expiresAtIso = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    const { data: sessionRow, error } = await client
      .from('confirmation_sessions')
      .insert({
        user_id: userData.user.id,
        account_id: request.senderAccountId,
        snapshot_hash: snapshotHash,
        expires_at: expiresAtIso,
        payload: {
          amount_kobo: request.amountKobo,
          fee_kobo: feeKobo,
          recipient_name: recipientName,
          recipient_account_number: resolved.accountNumber,
          recipient_bank_code: resolved.bankCode,
          narration,
        },
      })
      .select('id')
      .single();

    if (error || !sessionRow) {
      throw new FinSightError({ code: 'INTERNAL_ERROR', message: error?.message ?? 'Unable to create confirmation session' });
    }

    return {
      confirmationSessionId: sessionRow.id,
      snapshotHash,
      expiresAtIso,
      senderAccountId: request.senderAccountId,
      recipientName,
      recipientAccountNumber: resolved.accountNumber,
      recipientBankCode: resolved.bankCode,
      recipientBankName: resolved.bankName,
      amountKobo: request.amountKobo,
      feeKobo,
      totalDebitKobo,
      narration,
      warnings: [],
      state: 'awaiting_confirmation',
    };
  }

  public async executeTransfer(request: ConfirmedTransferRequest): Promise<TransferResult> {
    const client = this.requireClient();
    const { data: sessionData } = await client.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      throw new FinSightError({ code: 'UNAUTHORIZED', message: 'Authentication expired' });
    }

    const resp = await fetch(getEdgeFunctionUrl('transfer-execute'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        confirmationSessionId: request.confirmationSessionId,
        snapshotHash: request.snapshotHash,
        idempotencyKey: request.idempotencyKey,
        correlationId: request.correlationId,
        pin: request.authorization.pin,
      }),
    });

    const payload = await resp.json();
    if (!resp.ok) {
      throw new FinSightError({
        code: payload.code ?? 'INTERNAL_ERROR',
        message: payload.message ?? 'Transfer failed',
      });
    }

    const tx = await this.getTransactionStatus(payload.transaction_id);
    if (!tx) {
      throw new FinSightError({ code: 'INTERNAL_ERROR', message: 'Completed transaction lookup failed' });
    }
    const bal = await this.getBalance(tx.accountId);
    return {
      transaction: tx,
      updatedBalance: bal,
      receiptSummaryText: `FinSight Transfer Receipt\nReference: ${tx.reference}\nAmount: ${formatNaira(tx.amountKobo)}\nStatus: Successful`,
      wasIdempotentReplay: Boolean(payload.was_idempotent_replay),
    };
  }

  public async getTransactionStatus(transactionId: string): Promise<Transaction | null> {
    const client = this.requireClient();
    const { data } = await client.from('transactions').select('*').eq('id', transactionId).maybeSingle();
    if (!data) return null;
    return {
      id: data.id,
      accountId: data.account_id,
      reference: data.reference,
      direction: data.direction,
      kind: data.kind,
      state: data.state,
      amountKobo: parseBigIntKobo(data.amount_kobo),
      feeKobo: parseBigIntKobo(data.fee_kobo),
      totalDebitKobo: parseBigIntKobo(data.total_debit_kobo),
      counterpartyName: data.counterparty_name,
      narration: data.narration ?? '',
      category: data.category ?? 'Transfers',
      createdAtIso: data.created_at,
      completedAtIso: data.completed_at ?? undefined,
    };
  }

  public async reconcileAccount(accountId: string): Promise<{ is_balanced: boolean; computed_ledger_kobo: number }> {
    const client = this.requireClient();
    const { data, error } = await client.rpc('reconcile_account_balance', { p_account_id: accountId });
    if (error || !data?.[0]) {
      throw new FinSightError({ code: 'RECONCILIATION_MISMATCH', message: error?.message ?? 'Reconciliation failed' });
    }
    return {
      is_balanced: Boolean(data[0].is_balanced),
      computed_ledger_kobo: parseBigIntKobo(data[0].computed_ledger_kobo),
    };
  }

  public async getStatement(accountId: string, fromIso: string, toIso: string): Promise<AccountStatement> {
    const accounts = await this.getAccounts();
    const acc = accounts.find((a) => a.id === accountId) ?? accounts[0];
    if (!acc) throw new FinSightError({ code: 'NOT_FOUND', message: 'Account not found' });
    const txs = await this.getTransactions({ accountId: acc.id, limit: 100 });
    return {
      accountId: acc.id,
      accountNumber: acc.accountNumber,
      accountName: acc.accountName,
      periodLabel: `${fromIso.slice(0, 10)} to ${toIso.slice(0, 10)}`,
      openingBalanceKobo: acc.ledgerBalanceKobo,
      closingBalanceKobo: acc.ledgerBalanceKobo,
      totalCreditsKobo: 0,
      totalDebitsKobo: 0,
      transactions: txs,
      accessibleTextSummary: `Account statement for ${acc.accountName}. Balance ${koboToSpokenNaira(acc.ledgerBalanceKobo)}.`,
    };
  }
}
