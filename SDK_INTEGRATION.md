# FinSight Accessibility SDK Integration Guide

The FinSight Accessibility SDK (`@finsight/accessibility-core`, `@finsight/accessibility-react-native`, `@finsight/voice-engine`, `@finsight/banking-contracts`) is bank-agnostic and has **zero dependencies** on Supabase, Gemini, or FinSight branding.

## 1. Implement `BankingAdapter`

```typescript
import type { BankingAdapter, BankingCapabilities } from '@finsight/banking-contracts';

export class YourBankAdapter implements BankingAdapter {
  readonly adapterId = 'your-bank-adapter';
  readonly institutionName = 'Your Bank Plc';
  readonly capabilities: BankingCapabilities = {
    balance_enquiry: true,
    transfer: true,
    transaction_history: true,
    beneficiaries: true,
    bill_payment: false, // SDK will never advertise unsupported features
    airtime: false,
    data: false,
    statements: false,
    budgeting: false,
    insights: false,
  };
  // Implement getBanks, getAccounts, getBalance, getTransactions,
  // getBeneficiaries, resolveBeneficiary, prepareTransfer, executeTransfer, getTransactionStatus
}
```

## 2. Initialise the SDK (Headless or React Native)

```tsx
import { FinSightProvider, ExpoTTSProvider, ExpoHapticsProvider } from '@finsight/accessibility-react-native';

const config = {
  bankingAdapter: new YourBankAdapter(),
  ttsProvider: new ExpoTTSProvider(),
  hapticsProvider: new ExpoHapticsProvider(),
};

export function App() {
  return (
    <FinSightProvider config={config}>
      <YourExistingBankingUI />
    </FinSightProvider>
  );
}
```

## 3. Register Screen Context

```tsx
import { useScreenContext } from '@finsight/accessibility-react-native';

useScreenContext({
  screenId: 'host_dashboard',
  title: 'Your Bank Home',
  summary: 'View your account balance and recent transfers.',
  availableActions: ['Check balance', 'Send money'],
});
```

## 4. Reference Partner Integration
See [partner-demo.tsx](apps/mobile/app/partner-demo.tsx) and [NairaTrustAdapter.ts](packages/banking-simulator/src/NairaTrustAdapter.ts) for a complete simulated integration using a distinct institution identity and subset capabilities.

