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
    bill_payment: false, // SDK refuses unsupported features cleanly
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

## 2. Initialise the SDK & Adaptive Providers

```tsx
import {
  FinSightProvider,
  ExpoTTSProvider,
  ExpoHapticsProvider,
  NativeSpeechRecognitionProvider,
} from '@finsight/accessibility-react-native';

const config = {
  bankingAdapter: new YourBankAdapter(),
  ttsProvider: new ExpoTTSProvider(),
  sttProvider: new NativeSpeechRecognitionProvider(), // Probes Expo optional registry cleanly without crashing Expo Go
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

## 3. Accessible onboarding and screen context

1. Offer voice guidance and a manual path before sign-in. The optional `FirstLaunchAccessibilityCard` is used by the fictional host.
2. Use `AccessibleOnboardingEngine` to collect and review a name and email. Stop capture before every password, verification code and PIN.
3. Register only the focused screen with `useScreenContext`. Include its title, summary, available actions, validation state and secure-entry flag. Set `requiresAuth` on secure screens.
4. Keep the assistant entry clear of forms and navigation. The sample host accepts typed commands. A persistent dock is optional and is absent from both sample journeys.
5. The host owns review, authorisation and execution. Call `sdk.notifyTransferOutcome(result)` after a confirmed outcome.

## 4. Reference partner integration

Run `npm run partner-demo` to start the mobile web preview. Choose **Explore demo → Profile → Help & diagnostics → Partner SDK demo (NairaTrust)**. The fictional host lives at `/partner-demo` inside the mobile application.

[The host](apps/mobile/app/partner-demo.tsx) uses the shared provider, command parser, screen context, onboarding component and outcome feedback. [The adapter](packages/banking-simulator/src/NairaTrustAdapter.ts) owns a distinct fixture and a subset of banking capabilities. It uses a demo PIN and never settles FinSight funds. Simulate an unsupported command as well as a supported transfer.

The shared core, React Native bindings, voice engine and banking contracts avoid direct Supabase, Gemini SDK and app imports. The app supplies endpoint and authentication callbacks. Partner branding, the command form and review UI belong to the host. This example demonstrates reuse inside one repository. External packaging, production integration and physical accessibility remain unverified.
