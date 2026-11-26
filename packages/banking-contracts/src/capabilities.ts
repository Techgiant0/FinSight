export type BankingCapability =
  | 'balance_enquiry'
  | 'transfer'
  | 'transaction_history'
  | 'beneficiaries'
  | 'bill_payment'
  | 'airtime'
  | 'data'
  | 'statements'
  | 'budgeting'
  | 'insights';

export type BankingCapabilities = Record<BankingCapability, boolean>;

export const DEFAULT_BANKING_CAPABILITIES: BankingCapabilities = {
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

