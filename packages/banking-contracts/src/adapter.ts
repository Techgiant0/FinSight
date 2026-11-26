import type { KoboAmount } from '@finsight/shared-types';
import type { BankingCapabilities } from './capabilities.ts';
import type { TransactionState } from './lifecycle.ts';

export interface Account {
  id: string;
  accountNumber: string;
  accountName: string;
  institutionName: string;
  currency: 'NGN';
  availableBalanceKobo: KoboAmount;
  ledgerBalanceKobo: KoboAmount;
  isDemo: boolean;
}

export interface Balance {
  accountId: string;
  currency: 'NGN';
  availableBalanceKobo: KoboAmount;
  ledgerBalanceKobo: KoboAmount;
  asOfIso: string;
}

export interface BankInfo {
  code: string;
  name: string;
  shortName: string;
  badgeColor: string;
  badgeText: string;
}

export type TransactionDirection = 'debit' | 'credit';
export type TransactionKind = 'transfer_out' | 'transfer_in' | 'airtime' | 'data' | 'electricity' | 'reversal';
export type SpendingCategory = 'Food' | 'Transport' | 'Bills' | 'Airtime & Data' | 'Transfers' | 'Income' | 'Other';

export interface Transaction {
  id: string;
  accountId: string;
  reference: string;
  idempotencyKey?: string;
  direction: TransactionDirection;
  kind: TransactionKind;
  state: TransactionState;
  amountKobo: KoboAmount;
  feeKobo: KoboAmount;
  totalDebitKobo: KoboAmount;
  counterpartyName: string;
  counterpartyAccountNumber?: string;
  counterpartyBankName?: string;
  counterpartyBankCode?: string;
  narration: string;
  category: SpendingCategory;
  createdAtIso: string;
  completedAtIso?: string;
}

export interface TransactionFilters {
  accountId?: string;
  direction?: TransactionDirection | 'all';
  searchQuery?: string;
  category?: SpendingCategory;
  fromIso?: string;
  toIso?: string;
  limit?: number;
}

export interface Beneficiary {
  id: string;
  name: string;
  alias?: string;
  accountNumber: string;
  bankCode: string;
  bankName: string;
  isTrusted: boolean;
  lastUsedAtIso?: string;
}

export interface BeneficiaryRequest {
  accountNumber: string;
  bankCode: string;
}

export interface ResolvedBeneficiary {
  accountNumber: string;
  bankCode: string;
  bankName: string;
  accountName: string;
  isKnownBeneficiary: boolean;
  beneficiaryId?: string;
}

export type FraudWarningSeverity = 'info' | 'warning' | 'high';

export interface FraudWarning {
  code: 'NEW_BENEFICIARY' | 'UNUSUALLY_LARGE_AMOUNT' | 'DUPLICATE_RECENT_TRANSFER' | 'ROUND_HIGH_VALUE';
  severity: FraudWarningSeverity;
  title: string;
  message: string;
}

export interface TransferRequest {
  senderAccountId: string;
  recipientAccountNumber: string;
  recipientBankCode: string;
  recipientName?: string;
  amountKobo: KoboAmount;
  narration?: string;
  saveBeneficiary?: boolean;
}

export interface TransferPreview {
  confirmationSessionId: string;
  snapshotHash: string;
  expiresAtIso: string;
  senderAccountId: string;
  recipientName: string;
  recipientAccountNumber: string;
  recipientBankCode: string;
  recipientBankName: string;
  amountKobo: KoboAmount;
  feeKobo: KoboAmount;
  totalDebitKobo: KoboAmount;
  narration: string;
  warnings: FraudWarning[];
  state: 'awaiting_confirmation';
}

export interface AuthorizationProof {
  method: 'pin' | 'biometric_plus_session' | 'host_token';
  pin?: string;
  sessionChallengeToken?: string;
}

export interface ConfirmedTransferRequest {
  confirmationSessionId: string;
  snapshotHash: string;
  idempotencyKey: string;
  correlationId: string;
  authorization: AuthorizationProof;
  saveBeneficiary?: boolean;
}

export interface TransferResult {
  transaction: Transaction;
  updatedBalance: Balance;
  receiptSummaryText: string;
  wasIdempotentReplay: boolean;
}

export interface CategoryBreakdown {
  category: SpendingCategory;
  amountKobo: KoboAmount;
  percentage: number;
  transactionCount: number;
}

export interface SpendingSummary {
  periodLabel: string;
  totalSpentKobo: KoboAmount;
  totalIncomeKobo: KoboAmount;
  highestCategory?: CategoryBreakdown;
  categories: CategoryBreakdown[];
  narrativeSummary: string;
}

export interface Budget {
  id: string;
  category: SpendingCategory;
  limitKobo: KoboAmount;
  spentKobo: KoboAmount;
  periodLabel: string;
  alertThresholdPercent: number;
}

export interface SavingsGoal {
  id: string;
  title: string;
  targetKobo: KoboAmount;
  savedKobo: KoboAmount;
  deadlineLabel: string;
}

export interface BillPaymentRequest {
  accountId: string;
  serviceType: 'airtime' | 'data' | 'electricity';
  providerName: string;
  customerIdentifier: string;
  amountKobo: KoboAmount;
  planName?: string;
  idempotencyKey: string;
  authorization: AuthorizationProof;
}

export interface AccountStatement {
  accountId: string;
  accountNumber: string;
  accountName: string;
  periodLabel: string;
  openingBalanceKobo: KoboAmount;
  closingBalanceKobo: KoboAmount;
  totalCreditsKobo: KoboAmount;
  totalDebitsKobo: KoboAmount;
  transactions: Transaction[];
  accessibleTextSummary: string;
}

/**
 * Bank-agnostic contract implemented by FinSight Simulator, Supabase Adapter,
 * or any external financial institution integrating the FinSight Accessibility SDK.
 */
export interface BankingAdapter {
  readonly adapterId: string;
  readonly institutionName: string;
  readonly capabilities: BankingCapabilities;

  getBanks(): Promise<BankInfo[]>;
  getAccounts(): Promise<Account[]>;
  getBalance(accountId: string): Promise<Balance>;
  getTransactions(filters?: TransactionFilters): Promise<Transaction[]>;
  getBeneficiaries(): Promise<Beneficiary[]>;
  resolveBeneficiary(request: BeneficiaryRequest): Promise<ResolvedBeneficiary>;
  prepareTransfer(request: TransferRequest): Promise<TransferPreview>;
  confirmReview?(confirmationSessionId: string, snapshotHash: string): Promise<void>;
  invalidateConfirmation?(confirmationSessionId: string): Promise<void>;
  executeTransfer(request: ConfirmedTransferRequest): Promise<TransferResult>;
  getTransactionStatus(transactionId: string): Promise<Transaction | null>;
  getSpendingSummary?(period?: 'daily' | 'weekly' | 'monthly'): Promise<SpendingSummary>;
  getBudgets?(): Promise<Budget[]>;
  createBudget?(category: SpendingCategory, limitKobo: KoboAmount): Promise<Budget>;
  getSavingsGoals?(): Promise<SavingsGoal[]>;
  contributeSavingsGoal?(goalId: string, amountKobo: KoboAmount, idempotencyKey: string): Promise<SavingsGoal>;
  payBill?(request: BillPaymentRequest): Promise<TransferResult>;
  getStatement?(accountId: string, fromIso: string, toIso: string): Promise<AccountStatement>;
}

export interface AuthSession {
  userId: string;
  email: string;
  fullName: string;
  isDemo: boolean;
  accessToken?: string;
}

export interface AuthAdapter {
  getCurrentSession(): Promise<AuthSession | null>;
  signInWithDemo?(): Promise<AuthSession>;
  signOut(): Promise<void>;
  verifyTransactionPin?(pin: string): Promise<boolean>;
}

