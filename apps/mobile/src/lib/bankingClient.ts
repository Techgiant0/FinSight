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
  AdaptiveSpeechRecognitionProvider,
  EdgeFunctionLLMProvider,
  ExpoHapticsProvider,
  ExpoTTSProvider,
} from '@finsight/accessibility-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
    if (cloud) return cloud.getStatement(accountId, fromIso, toIso);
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

  public async getNotifications() {
    const cloud = this.active();
    if (cloud) {
      return await cloud.getNotifications();
    }
    return null;
  }

  public async markNotificationRead(id: string): Promise<void> {
    const cloud = this.active();
    if (cloud) {
      await cloud.markNotificationRead(id);
    }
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

const getSupabaseAccessToken = async (): Promise<string | null> => {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
};

const INSTALL_ID_KEY = 'finsight_install_id_v1';
let cachedInstallId: string | null = null;
let cachedOnboardingToken: { token: string; expiresAtMs: number } | null = null;

async function getOrCreateInstallId(): Promise<string> {
  if (cachedInstallId) return cachedInstallId;
  try {
    const existing = await AsyncStorage.getItem(INSTALL_ID_KEY);
    if (existing && existing.length >= 16) {
      cachedInstallId = existing;
      return existing;
    }
  } catch {
    // Ignore storage read errors
  }
  const generated = `fs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}`;
  cachedInstallId = generated;
  try {
    await AsyncStorage.setItem(INSTALL_ID_KEY, generated);
  } catch {
    // Ignore storage write errors
  }
  return generated;
}

const getScopedOnboardingToken = async (): Promise<string | null> => {
  const endpoint = getEdgeFunctionUrl('stt-transcribe');
  if (!endpoint || !supabaseAnonKey) return null;
  if (cachedOnboardingToken && cachedOnboardingToken.expiresAtMs - Date.now() > 30_000) {
    return cachedOnboardingToken.token;
  }
  try {
    const installId = await getOrCreateInstallId();
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({ action: 'issue_onboarding_token', installId }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { onboardingToken?: string; expiresAtMs?: number };
    if (!data.onboardingToken) return null;
    cachedOnboardingToken = {
      token: data.onboardingToken,
      expiresAtMs: data.expiresAtMs ?? Date.now() + 240_000,
    };
    return cachedOnboardingToken.token;
  } catch {
    return null;
  }
};

export async function probeOnboardingTokenHealth(): Promise<{ ok: boolean; statusText: string }> {
  const endpoint = getEdgeFunctionUrl('stt-transcribe');
  if (!endpoint || !supabaseAnonKey) {
    return { ok: false, statusText: 'unavailable (missing Supabase env config)' };
  }
  try {
    const installId = await getOrCreateInstallId();
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({ action: 'issue_onboarding_token', installId }),
    });
    if (!resp.ok) {
      return { ok: false, statusText: `failed (HTTP ${resp.status})` };
    }
    const data = (await resp.json()) as { onboardingToken?: string };
    return data.onboardingToken
      ? { ok: true, statusText: 'granted (HTTP 200)' }
      : { ok: false, statusText: 'failed (empty token payload)' };
  } catch (err) {
    return {
      ok: false,
      statusText: `network error (${err instanceof Error ? err.message : 'unknown'})`,
    };
  }
}

export const ttsProvider = new ExpoTTSProvider();
export const sttProvider = new AdaptiveSpeechRecognitionProvider({
  audioFallbackConfig: {
    transcribeEndpointUrl: getEdgeFunctionUrl('stt-transcribe'),
    apiKey: supabaseAnonKey,
    getAccessToken: getSupabaseAccessToken,
    getOnboardingToken: getScopedOnboardingToken,
  },
});
export const hapticsProvider = new ExpoHapticsProvider();

export const llmProvider = new EdgeFunctionLLMProvider({
  endpointUrl: getEdgeFunctionUrl('gemini-assistant'),
  apiKey: supabaseAnonKey,
  getAccessToken: getSupabaseAccessToken,
});
