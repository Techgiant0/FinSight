import type {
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
import { FinSightBankingSimulator, type DemoPreset } from '@finsight/banking-simulator';
import { type KoboAmount } from '@finsight/shared-types';
import {
  EdgeFunctionLLMProvider,
  ExpoHapticsProvider,
  ExpoTTSProvider,
  NativeSpeechRecognitionProvider,
} from '@finsight/accessibility-react-native';
import { getEdgeFunctionUrl, supabase, supabaseAnonKey } from './supabase.ts';
import { SupabaseBankingAdapter } from './SupabaseBankingAdapter.ts';

const initialPreset = process.env.EXPO_PUBLIC_DEMO_PROFILE === 'acceptance' ? 'acceptance' : 'demo';

export const localBankingSimulator = new FinSightBankingSimulator({
  preset: initialPreset,
  demoPin: '1234',
});

export const cloudBankingAdapter = supabase ? new SupabaseBankingAdapter(supabase) : null;

let useCloudBackend = false;

export function isCloudBackendActive(): boolean {
  return Boolean(useCloudBackend && cloudBankingAdapter);
}

export function setCloudBackendActive(enabled: boolean): void {
  useCloudBackend = Boolean(enabled && cloudBankingAdapter);
  if (!useCloudBackend) {
    cloudBankingAdapter?.resetLocalCache();
  }
}

class RoutingBankingAdapter implements BankingAdapter {
  public get adapterId(): string {
    return isCloudBackendActive() && cloudBankingAdapter ? cloudBankingAdapter.adapterId : localBankingSimulator.adapterId;
  }

  public get institutionName(): string {
    return isCloudBackendActive() && cloudBankingAdapter
      ? cloudBankingAdapter.institutionName
      : localBankingSimulator.institutionName;
  }

  public get capabilities(): BankingCapabilities {
    return localBankingSimulator.capabilities;
  }

  private active() {
    return isCloudBackendActive() && cloudBankingAdapter ? cloudBankingAdapter : null;
  }

  public getBanks(): Promise<BankInfo[]> {
    return this.active()?.getBanks() ?? localBankingSimulator.getBanks();
  }

  public getAccounts() {
    return this.active()?.getAccounts() ?? localBankingSimulator.getAccounts();
  }

  public getBalance(accountId: string): Promise<Balance> {
    return this.active()?.getBalance(accountId) ?? localBankingSimulator.getBalance(accountId);
  }

  public getTransactions(filters?: TransactionFilters): Promise<Transaction[]> {
    return this.active()?.getTransactions(filters) ?? localBankingSimulator.getTransactions(filters);
  }

  public getBeneficiaries(): Promise<Beneficiary[]> {
    return this.active()?.getBeneficiaries() ?? localBankingSimulator.getBeneficiaries();
  }

  public addBeneficiary(input: Omit<Beneficiary, 'id'>): Promise<Beneficiary> {
    return this.active()?.addBeneficiary(input) ?? localBankingSimulator.addBeneficiary(input);
  }

  public removeBeneficiary(beneficiaryId: string): Promise<void> {
    return this.active()?.removeBeneficiary(beneficiaryId) ?? localBankingSimulator.removeBeneficiary(beneficiaryId);
  }

  public resolveBeneficiary(request: BeneficiaryRequest): Promise<ResolvedBeneficiary> {
    return this.active()?.resolveBeneficiary(request) ?? localBankingSimulator.resolveBeneficiary(request);
  }

  public prepareTransfer(request: TransferRequest): Promise<TransferPreview> {
    return this.active()?.prepareTransfer(request) ?? localBankingSimulator.prepareTransfer(request);
  }

  public invalidateConfirmation(confirmationSessionId: string): Promise<void> {
    return (
      this.active()?.invalidateConfirmation(confirmationSessionId) ??
      localBankingSimulator.invalidateConfirmation(confirmationSessionId)
    );
  }

  public executeTransfer(request: ConfirmedTransferRequest): Promise<TransferResult> {
    return this.active()?.executeTransfer(request) ?? localBankingSimulator.executeTransfer(request);
  }

  public getTransactionStatus(transactionId: string): Promise<Transaction | null> {
    return (
      this.active()?.getTransactionStatus(transactionId) ??
      localBankingSimulator.getTransactionStatus(transactionId)
    );
  }

  public getSpendingSummary(period?: 'daily' | 'weekly' | 'monthly'): Promise<SpendingSummary> {
    return this.active()?.getSpendingSummary(period) ?? localBankingSimulator.getSpendingSummary(period);
  }

  public getBudgets(): Promise<Budget[]> {
    return this.active()?.getBudgets() ?? localBankingSimulator.getBudgets();
  }

  public createBudget(category: SpendingCategory, limitKobo: KoboAmount): Promise<Budget> {
    return this.active()?.createBudget(category, limitKobo) ?? localBankingSimulator.createBudget(category, limitKobo);
  }

  public getSavingsGoals(): Promise<SavingsGoal[]> {
    return this.active()?.getSavingsGoals() ?? localBankingSimulator.getSavingsGoals();
  }

  public contributeSavingsGoal(goalId: string, amountKobo: KoboAmount, idempotencyKey: string): Promise<SavingsGoal> {
    const cloud = this.active();
    if (cloud) return cloud.contributeSavingsGoal(goalId, amountKobo);
    return localBankingSimulator.contributeSavingsGoal(goalId, amountKobo, idempotencyKey);
  }

  public payBill(request: BillPaymentRequest): Promise<TransferResult> {
    return this.active()?.payBill(request) ?? localBankingSimulator.payBill(request);
  }

  public getStatement(accountId: string, fromIso: string, toIso: string): Promise<AccountStatement> {
    const cloud = this.active();
    if (cloud) return cloud.getStatement(accountId);
    return localBankingSimulator.getStatement(accountId, fromIso, toIso);
  }

  public simulateIncomingCredit(params: { senderName: string; amountKobo: KoboAmount; narration: string }) {
    return localBankingSimulator.simulateIncomingCredit(params);
  }

  public setSimulateNextFailure(fail: boolean): void {
    localBankingSimulator.setSimulateNextFailure(fail);
  }

  public async setupTransactionPin(pin: string, currentPin?: string): Promise<void> {
    const cloud = this.active();
    if (cloud) {
      await cloud.setupTransactionPin(pin, currentPin);
      return;
    }
    localBankingSimulator.setDemoPin(pin);
  }

  public async verifyTransactionPin(pin: string): Promise<boolean> {
    if (isCloudBackendActive()) {
      return /^\d{4}$/.test(pin);
    }
    return localBankingSimulator.verifyTransactionPin(pin);
  }

  public setDemoPin(pin: string): void {
    localBankingSimulator.setDemoPin(pin);
  }

  public reconcile() {
    return localBankingSimulator.reconcile();
  }

  public async reconcileActiveAccount(): Promise<{
    isBalanced: boolean;
    recordedLedgerKobo: number;
    mode: 'cloud' | 'local';
  }> {
    const cloud = this.active();
    if (cloud) {
      const accounts = await cloud.getAccounts();
      const firstId = accounts[0]?.id;
      if (!firstId) {
        return { isBalanced: false, recordedLedgerKobo: 0, mode: 'cloud' };
      }
      const res = await cloud.reconcileAccount(firstId);
      return {
        isBalanced: res.isAccountBalanced,
        recordedLedgerKobo: res.recordedLedgerKobo,
        mode: 'cloud',
      };
    }
    const rep = localBankingSimulator.reconcile();
    return {
      isBalanced: rep.isAccountBalanced && rep.isSystemDoubleEntryBalanced,
      recordedLedgerKobo: rep.recordedLedgerBalanceKobo,
      mode: 'local',
    };
  }

  public async reset(preset: DemoPreset = 'demo'): Promise<void> {
    localBankingSimulator.reset(preset);
    const cloud = this.active();
    if (cloud) {
      await cloud.resetDemoBalance();
    }
  }
}

export const bankingSimulator = new RoutingBankingAdapter();

export const ttsProvider = new ExpoTTSProvider();
export const sttProvider = new NativeSpeechRecognitionProvider();
export const hapticsProvider = new ExpoHapticsProvider();

export const llmProvider = new EdgeFunctionLLMProvider({
  endpointUrl: getEdgeFunctionUrl('gemini-assistant'),
  apiKey: supabaseAnonKey,
  getAccessToken: async () => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  },
});
