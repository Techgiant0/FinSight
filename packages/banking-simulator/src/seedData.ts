import type { BankInfo, Beneficiary, Budget, SavingsGoal, Transaction } from '@finsight/banking-contracts';
import { nairaToKobo } from '@finsight/shared-types';

export const NIGERIAN_BANKS: BankInfo[] = [
  { code: '999001', name: 'FinSight Simulated Bank', shortName: 'FinSight', badgeColor: '#073B3A', badgeText: 'FS' },
  { code: '058', name: 'Guaranty Trust Bank Plc', shortName: 'GTBank', badgeColor: '#DD4F05', badgeText: 'GT' },
  { code: '044', name: 'Access Bank Plc', shortName: 'Access Bank', badgeColor: '#EF7D00', badgeText: 'AB' },
  { code: '011', name: 'First Bank of Nigeria Ltd', shortName: 'FirstBank', badgeColor: '#003B6F', badgeText: 'FB' },
  { code: '033', name: 'United Bank for Africa Plc', shortName: 'UBA', badgeColor: '#D52B1E', badgeText: 'UBA' },
  { code: '057', name: 'Zenith Bank Plc', shortName: 'Zenith Bank', badgeColor: '#C8102E', badgeText: 'Z' },
  { code: '50211', name: 'Kuda Microfinance Bank', shortName: 'Kuda', badgeColor: '#40196D', badgeText: 'K' },
  { code: '999992', name: 'OPay Digital Services', shortName: 'OPay', badgeColor: '#1DCF9F', badgeText: 'OP' },
];

export const SIMULATED_DIRECTORY: Record<string, { accountName: string; bankCode: string }> = {
  '0123456789': { accountName: 'Amina Yusuf', bankCode: '058' },
  '0234567891': { accountName: 'David Adeyemi', bankCode: '044' },
  '0345678912': { accountName: 'David Okafor', bankCode: '057' },
  '0456789123': { accountName: 'Grace Samuel', bankCode: '011' },
  '0567891234': { accountName: 'Chidi Okafor', bankCode: '033' },
  '0678912345': { accountName: 'Bola Ogunleye', bankCode: '50211' },
  '0789123456': { accountName: 'Ibrahim Musa', bankCode: '999992' },
};

export const DEMO_BENEFICIARIES: Beneficiary[] = [
  {
    id: 'ben_amina',
    name: 'Amina Yusuf',
    alias: 'Amina',
    accountNumber: '0123456789',
    bankCode: '058',
    bankName: 'GTBank',
    isTrusted: true,
    lastUsedAtIso: '2026-11-25T10:15:00+01:00',
  },
  {
    id: 'ben_david_adeyemi',
    name: 'David Adeyemi',
    alias: 'David',
    accountNumber: '0234567891',
    bankCode: '044',
    bankName: 'Access Bank',
    isTrusted: true,
    lastUsedAtIso: '2026-11-22T14:20:00+01:00',
  },
  {
    id: 'ben_david_okafor',
    name: 'David Okafor',
    alias: 'David Brother',
    accountNumber: '0345678912',
    bankCode: '057',
    bankName: 'Zenith Bank',
    isTrusted: true,
    lastUsedAtIso: '2026-11-18T09:00:00+01:00',
  },
  {
    id: 'ben_mum',
    name: 'Grace Samuel',
    alias: 'Mum',
    accountNumber: '0456789123',
    bankCode: '011',
    bankName: 'FirstBank',
    isTrusted: true,
    lastUsedAtIso: '2026-11-20T18:45:00+01:00',
  },
  {
    id: 'ben_chidi',
    name: 'Chidi Okafor',
    alias: 'Chidi',
    accountNumber: '0567891234',
    bankCode: '033',
    bankName: 'UBA',
    isTrusted: true,
    lastUsedAtIso: '2026-11-25T08:30:00+01:00',
  },
];

export type DemoPreset = 'demo' | 'acceptance';

export function buildPresetSeed(preset: DemoPreset): {
  openingBalanceKobo: number;
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
} {
  if (preset === 'acceptance') {
    return {
      openingBalanceKobo: nairaToKobo('75500'),
      transactions: [
        {
          id: 'tx_acc_seed_1',
          accountId: 'acc_demo_ngn',
          reference: 'FS-SEED-251101',
          direction: 'credit',
          kind: 'transfer_in',
          state: 'successful',
          amountKobo: nairaToKobo('75500'),
          feeKobo: 0,
          totalDebitKobo: 0,
          counterpartyName: 'Opening Demo Deposit',
          narration: 'Acceptance test opening balance',
          category: 'Income',
          createdAtIso: '2026-11-25T08:00:00+01:00',
          completedAtIso: '2026-11-25T08:00:00+01:00',
        },
      ],
      budgets: [
        {
          id: 'bud_food',
          category: 'Food',
          limitKobo: nairaToKobo('25000'),
          spentKobo: nairaToKobo('8000'),
          periodLabel: 'November 2026',
          alertThresholdPercent: 80,
        },
      ],
      savingsGoals: [
        {
          id: 'goal_emergency',
          title: 'Emergency Cushion',
          targetKobo: nairaToKobo('100000'),
          savedKobo: nairaToKobo('25000'),
          deadlineLabel: 'March 2027',
        },
      ],
    };
  }

  // Primary 'demo' preset: net balance = ₦128,450.00 (matches Tidal-Ledger.png)
  // Opening 151,250 + 20,000 + 25,000 - 5,000 - 1,000 - 12,000 - 8,400 - 13,400 - 28,000? Let's make exact arithmetic!
  // Let's sum explicitly:
  // Credits: +151,250 (Opening) + 20,000 (Chidi Okafor) = +171,250
  // Debits:  -5,000 (Amina Yusuf, Food) - 1,000 (MTN airtime) - 12,000 (Uber & Bolt, Transport) - 8,400 (EKEDC Prepaid, Bills) - 13,400 (Shoprite Ikeja, Food) - 3,000 (Bolt Ride, Other/Transport) = -42,800
  // Net = 171,250 - 42,800 = 128,450.00! And total spent this month = ₦42,800.00 (exact match with Prototype.tsx insights!).
  return {
    openingBalanceKobo: nairaToKobo('151250'),
    transactions: [
      {
        id: 'tx_demo_1',
        accountId: 'acc_demo_ngn',
        reference: 'FS-DEMO-251106',
        direction: 'debit',
        kind: 'transfer_out',
        state: 'successful',
        amountKobo: nairaToKobo('5000'),
        feeKobo: 0,
        totalDebitKobo: nairaToKobo('5000'),
        counterpartyName: 'Amina Yusuf',
        counterpartyAccountNumber: '0123456789',
        counterpartyBankName: 'GTBank',
        counterpartyBankCode: '058',
        narration: 'Food',
        category: 'Food',
        createdAtIso: '2026-11-25T13:10:00+01:00',
        completedAtIso: '2026-11-25T13:10:05+01:00',
      },
      {
        id: 'tx_demo_2',
        accountId: 'acc_demo_ngn',
        reference: 'FS-DEMO-251105',
        direction: 'credit',
        kind: 'transfer_in',
        state: 'successful',
        amountKobo: nairaToKobo('20000'),
        feeKobo: 0,
        totalDebitKobo: 0,
        counterpartyName: 'Chidi Okafor',
        counterpartyAccountNumber: '0567891234',
        counterpartyBankName: 'UBA',
        counterpartyBankCode: '033',
        narration: 'Project payment',
        category: 'Income',
        createdAtIso: '2026-11-25T09:20:00+01:00',
        completedAtIso: '2026-11-25T09:20:02+01:00',
      },
      {
        id: 'tx_demo_3',
        accountId: 'acc_demo_ngn',
        reference: 'FS-DEMO-251104',
        direction: 'debit',
        kind: 'airtime',
        state: 'successful',
        amountKobo: nairaToKobo('1000'),
        feeKobo: 0,
        totalDebitKobo: nairaToKobo('1000'),
        counterpartyName: 'MTN airtime',
        narration: 'Airtime top-up',
        category: 'Airtime & Data',
        createdAtIso: '2026-11-24T17:40:00+01:00',
        completedAtIso: '2026-11-24T17:40:01+01:00',
      },
      {
        id: 'tx_demo_4',
        accountId: 'acc_demo_ngn',
        reference: 'FS-DEMO-251103',
        direction: 'debit',
        kind: 'transfer_out',
        state: 'successful',
        amountKobo: nairaToKobo('12000'),
        feeKobo: 0,
        totalDebitKobo: nairaToKobo('12000'),
        counterpartyName: 'Lagos Commute Card',
        narration: 'Monthly transport pass',
        category: 'Transport',
        createdAtIso: '2026-11-20T08:15:00+01:00',
        completedAtIso: '2026-11-20T08:15:03+01:00',
      },
      {
        id: 'tx_demo_5',
        accountId: 'acc_demo_ngn',
        reference: 'FS-DEMO-251102',
        direction: 'debit',
        kind: 'electricity',
        state: 'successful',
        amountKobo: nairaToKobo('8400'),
        feeKobo: 0,
        totalDebitKobo: nairaToKobo('8400'),
        counterpartyName: 'EKEDC Prepaid',
        narration: 'Home electricity token',
        category: 'Bills',
        createdAtIso: '2026-11-15T12:00:00+01:00',
        completedAtIso: '2026-11-15T12:00:04+01:00',
      },
      {
        id: 'tx_demo_6',
        accountId: 'acc_demo_ngn',
        reference: 'FS-DEMO-251101',
        direction: 'debit',
        kind: 'transfer_out',
        state: 'successful',
        amountKobo: nairaToKobo('13400'),
        feeKobo: 0,
        totalDebitKobo: nairaToKobo('13400'),
        counterpartyName: 'Shoprite Ikeja',
        narration: 'Groceries',
        category: 'Food',
        createdAtIso: '2026-11-10T16:05:00+01:00',
        completedAtIso: '2026-11-10T16:05:02+01:00',
      },
      {
        id: 'tx_demo_7',
        accountId: 'acc_demo_ngn',
        reference: 'FS-DEMO-251100',
        direction: 'debit',
        kind: 'transfer_out',
        state: 'successful',
        amountKobo: nairaToKobo('3000'),
        feeKobo: 0,
        totalDebitKobo: nairaToKobo('3000'),
        counterpartyName: 'Campus Bookshop',
        narration: 'Stationery & supplies',
        category: 'Other',
        createdAtIso: '2026-11-04T11:30:00+01:00',
        completedAtIso: '2026-11-04T11:30:02+01:00',
      },
    ],
    budgets: [
      {
        id: 'bud_food',
        category: 'Food',
        limitKobo: nairaToKobo('22000'),
        spentKobo: nairaToKobo('18400'),
        periodLabel: 'November 2026',
        alertThresholdPercent: 80,
      },
      {
        id: 'bud_transport',
        category: 'Transport',
        limitKobo: nairaToKobo('15000'),
        spentKobo: nairaToKobo('12000'),
        periodLabel: 'November 2026',
        alertThresholdPercent: 80,
      },
      {
        id: 'bud_bills',
        category: 'Bills',
        limitKobo: nairaToKobo('15000'),
        spentKobo: nairaToKobo('8400'),
        periodLabel: 'November 2026',
        alertThresholdPercent: 80,
      },
    ],
    savingsGoals: [
      {
        id: 'goal_laptop',
        title: 'Screen-Reader Workstation',
        targetKobo: nairaToKobo('200000'),
        savedKobo: nairaToKobo('85000'),
        deadlineLabel: 'June 2027',
      },
      {
        id: 'goal_emergency',
        title: 'Emergency Cushion',
        targetKobo: nairaToKobo('100000'),
        savedKobo: nairaToKobo('42000'),
        deadlineLabel: 'March 2027',
      },
    ],
  };
}

