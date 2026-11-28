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

## 3. Drop-In Accessibility Discovery, Persistent Dock & Guided Onboarding

1. **First-Launch Discovery (`<FirstLaunchAccessibilityCard />`):** Mount on your welcome screen before sign-in/sign-up so blind and low-vision users immediately detect screen-reader status, play spoken orientation, and pick `voice_first`, `low_vision`, or `standard`.
2. **Guided Onboarding (`AccessibleOnboardingEngine`):** Use for step-by-step accessible registration (`collect_name`, `collect_email` with `"at"`/`"dot"` normalization, `review_profile`, masked `create_password`).
3. **Screen Awareness (`useScreenContext`):** Register every host screen's `screenId`, `title`, `summary`, `availableActions`, optional `nextStepHint`, `validationError`, and `requiresAuth`.
4. **Persistent Assistant Dock (`<PersistentAssistantBar />`):** Mount **after** main screen content (below scroll views/footers) so TalkBack visits your screen heading and controls first, then reaches `Ask FinSight`, `Help`, `Full`, and typed/chip controls.
5. **Post-Transaction Feedback:** Call `sdk.notifyTransferOutcome(result)` after transfer execution to trigger accessible spoken receipts and haptics.

## 4. Reference Partner Integration
See [partner-demo.tsx](apps/mobile/app/partner-demo.tsx) and [NairaTrustAdapter.ts](packages/banking-simulator/src/NairaTrustAdapter.ts) (`₦245,000.00`, `₦25.00` fee, subset capabilities) demonstrating full third-party host integration including `<FirstLaunchAccessibilityCard />`, `<PersistentAssistantBar />`, and `notifyTransferOutcome`.


## Verification from the audit branch

NairaTrust is an embedded fictional host at `/partner-demo`. Use the FinSight mobile app's welcome or profile entry instead of the stale root `partner-demo` npm script. The core accessibility, React Native bindings, voice engine and banking contracts contain no direct Supabase, Gemini SDK or application imports. The React Native layer has a generic network provider interface; the FinSight app supplies its endpoint and access-token callback. For a separate host, provide a banking adapter with owned data and explicit capabilities, supply speech providers, register the focused screen, and keep review, authorization and execution in host-controlled code. Exercise unsupported capabilities and recoverable errors before claiming external integration readiness.
