import { create } from 'zustand';
import type {
  BankInfo,
  ResolvedBeneficiary,
  Transaction,
  TransferPreview,
  TransferResult,
} from '@finsight/banking-contracts';
import { NIGERIAN_BANKS, type DemoPreset } from '@finsight/banking-simulator';
import { bankingSimulator, setCloudBackendActive } from '../lib/bankingClient.ts';
import { supabase } from '../lib/supabase.ts';

export interface AppNotification {
  transactionId?: string;
  id: string;
  category: 'incoming' | 'outgoing' | 'failed' | 'security' | 'budget' | 'savings' | 'insight';
  title: string;
  body: string;
  createdAtLabel: string;
  isRead: boolean;
}

interface TransferDraftState {
  selectedBank: BankInfo;
  accountNumber: string;
  resolvedRecipient: ResolvedBeneficiary | null;
  amountInput: string;
  narration: string;
  saveBeneficiary: boolean;
  preview: TransferPreview | null;
  lastResult: TransferResult | null;
  lastFailureReason: string | null;
}

interface AppState {
  isAuthenticated: boolean;
  isDemoSession: boolean;
  sessionRevision: number;
  cloudUserId: string | null;
  userFullName: string;
  userEmail: string;
  pinConfigured: boolean;
  biometricEnabled: boolean;
  simulateNextFailure: boolean;
  demoPreset: DemoPreset;
  selectedTransaction: Transaction | null;
  transferDraft: TransferDraftState;
  notifications: AppNotification[];

  enterDemoAccount: (preset?: DemoPreset) => void;
  signInUser: (fullName: string, email: string, cloudSession?: boolean, userId?: string) => void;
  signOutUser: () => void;
  clearSession: () => void;
  setPinConfigured: (configured: boolean) => void;
  setBiometricEnabled: (enabled: boolean) => void;
  setSimulateNextFailure: (fail: boolean) => void;
  resetDemoData: (preset?: DemoPreset) => Promise<void>;

  setSelectedTransaction: (tx: Transaction | null) => void;
  setSelectedBank: (bank: BankInfo) => void;
  setAccountNumber: (acc: string) => void;
  setResolvedRecipient: (rec: ResolvedBeneficiary | null) => void;
  setAmountInput: (amount: string) => void;
  setNarration: (note: string) => void;
  setSaveBeneficiary: (save: boolean) => void;
  setTransferPreview: (preview: TransferPreview | null) => void;
  setLastResult: (result: TransferResult | null) => void;
  setLastFailureReason: (reason: string | null) => void;
  resetTransferDraft: () => void;

  pushNotification: (n: Omit<AppNotification, 'id' | 'isRead' | 'createdAtLabel'>) => void;
  markNotificationRead: (id: string) => void;
}

const INITIAL_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'not_1',
    transactionId: 'tx_demo_2',
    category: 'incoming',
    title: 'Incoming transfer received',
    body: 'Chidi Okafor sent ₦20,000.00 for Project payment.',
    createdAtLabel: '25 Nov 2026',
    isRead: false,
  },
  {
    id: 'not_2',
    category: 'budget',
    title: 'Food budget at 84%',
    body: 'You have used ₦18,400.00 of your ₦22,000.00 Food budget for November 2026.',
    createdAtLabel: '24 Nov 2026',
    isRead: false,
  },
  {
    id: 'not_3',
    category: 'security',
    title: 'Unusual activity safeguard active',
    body: 'New-recipient checks and PIN confirmation protect every simulated transfer.',
    createdAtLabel: '24 Nov 2026',
    isRead: true,
  },
];

const emptyDraft = (registered = false): TransferDraftState => ({
  selectedBank: NIGERIAN_BANKS.find(bank => bank.code === (registered ? '999001' : '058'))!,
  accountNumber: '',
  resolvedRecipient: null,
  amountInput: '',
  narration: '',
  saveBeneficiary: false,
  preview: null,
  lastResult: null,
  lastFailureReason: null,
});

export const useAppStore = create<AppState>((set, get) => ({
  isAuthenticated: false,
  isDemoSession: true,
  sessionRevision: 0,
  cloudUserId: null,
  userFullName: 'Simon Samuel',
  userEmail: 'simon@finsight.demo',
  pinConfigured: true,
  biometricEnabled: false,
  simulateNextFailure: false,
  demoPreset: 'demo',
  selectedTransaction: null,
  transferDraft: emptyDraft(),
  notifications: INITIAL_NOTIFICATIONS,

  enterDemoAccount: (preset = 'demo') => {
    setCloudBackendActive(false);
    void bankingSimulator.reset(preset);
    set({
      isAuthenticated: true,
      isDemoSession: true,
      cloudUserId: null,
      biometricEnabled: false,
      sessionRevision: get().sessionRevision + 1,
      userFullName: 'Simon Samuel',
      userEmail: 'simon@finsight.demo',
      pinConfigured: true,
      demoPreset: preset,
      simulateNextFailure: false,
      transferDraft: emptyDraft(),
      selectedTransaction: null,
      notifications: INITIAL_NOTIFICATIONS,
    });
  },
  signInUser: (fullName, email, cloudSession = false, userId) => {
    const state = get();
    const userEmail = email || 'simon@finsight.demo';
    const sameSession = state.isAuthenticated && state.isDemoSession === !cloudSession && state.userEmail === userEmail && state.cloudUserId === (userId ?? null);
    setCloudBackendActive(cloudSession);
    set({
      isAuthenticated: true,
      isDemoSession: !cloudSession,
      cloudUserId: userId ?? null,
      userFullName: fullName || 'Simon Samuel',
      userEmail,
      ...(sameSession ? {} : {
        sessionRevision: state.sessionRevision + 1,
        biometricEnabled: false, pinConfigured: !cloudSession, simulateNextFailure: false,
        transferDraft: emptyDraft(cloudSession),
        selectedTransaction: null,
        notifications: cloudSession ? [] : INITIAL_NOTIFICATIONS,
      }),
    });
  },
  signOutUser: () => {
    get().clearSession();
    void supabase?.auth.signOut({ scope: 'local' });
  },
  clearSession: () => {
    if (!get().isAuthenticated) return;
    setCloudBackendActive(false);
    set({
      isAuthenticated: false,
      userEmail: '', userFullName: '', pinConfigured: false,
      isDemoSession: true,
      cloudUserId: null,
      biometricEnabled: false,
      sessionRevision: get().sessionRevision + 1,
      transferDraft: emptyDraft(),
      selectedTransaction: null,
      notifications: INITIAL_NOTIFICATIONS,
    });
  },
  setPinConfigured: (pinConfigured) => set({ pinConfigured }),
  setBiometricEnabled: (biometricEnabled) => set({ biometricEnabled }),
  setSimulateNextFailure: (fail) => {
    bankingSimulator.setSimulateNextFailure(fail);
    set({ simulateNextFailure: fail });
  },
  resetDemoData: async (preset) => {
    const target = preset ?? 'demo';
    const revision = get().sessionRevision;
    await bankingSimulator.reset(target);
    if (get().sessionRevision !== revision) return;
    set({
      demoPreset: target,
      simulateNextFailure: false,
      selectedTransaction: null,
      transferDraft: emptyDraft(!get().isDemoSession),
      notifications: get().isDemoSession ? INITIAL_NOTIFICATIONS : [],
    });
  },

  setSelectedTransaction: (selectedTransaction) => set({ selectedTransaction }),
  setSelectedBank: (selectedBank) =>
    set((s) => ({ transferDraft: {
      ...s.transferDraft, selectedBank, resolvedRecipient: null, preview: null, saveBeneficiary: false,
      accountNumber: selectedBank.code === s.transferDraft.selectedBank.code ? s.transferDraft.accountNumber : '',
    } })),
  setAccountNumber: (accountNumber) =>
    set((s) => ({ transferDraft: { ...s.transferDraft, accountNumber, resolvedRecipient: null, preview: null } })),
  setResolvedRecipient: (resolvedRecipient) =>
    set((s) => ({ transferDraft: { ...s.transferDraft, resolvedRecipient } })),
  setAmountInput: (amountInput) =>
    set((s) => ({ transferDraft: { ...s.transferDraft, amountInput, preview: null } })),
  setNarration: (narration) =>
    set((s) => ({ transferDraft: { ...s.transferDraft, narration, preview: null } })),
  setSaveBeneficiary: (saveBeneficiary) =>
    set((s) => ({ transferDraft: { ...s.transferDraft, saveBeneficiary } })),
  setTransferPreview: (preview) =>
    set((s) => ({ transferDraft: { ...s.transferDraft, preview } })),
  setLastResult: (lastResult) =>
    set((s) => ({ transferDraft: { ...s.transferDraft, lastResult } })),
  setLastFailureReason: (lastFailureReason) =>
    set((s) => ({ transferDraft: { ...s.transferDraft, lastFailureReason } })),
  resetTransferDraft: () => set({ transferDraft: emptyDraft(!get().isDemoSession) }),

  pushNotification: (n) =>
    set((s) => ({
      notifications: [
        {
          ...n,
          id: `not_${Date.now()}`,
          isRead: false,
          createdAtLabel: 'Just now',
        },
        ...s.notifications,
      ],
    })),
  markNotificationRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    })),
}));

