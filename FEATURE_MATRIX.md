# FinSight Feature Verification Matrix

*Verification Tiers & Legend:*
- **Verified (Code + Unit/Component + Bundle):** Tested via automated unit/RNTL/integration/security tests and Metro bundle export.
- **Implemented (Unverified in Live Chrome/Android):** Updated UI built and compiled; visual Chrome or physical Android Expo Go / Dev Build execution still pending.
- **Simulated by design:** Intentionally backed by deterministic simulator (no real money or bank rails).
- **Blocked by external dependencies:** Requires Android Dev Build APK + physical Android hardware, Chrome remote debugging approval, or user's Supabase/Gemini credentials.

| Area | Feature | Classification | Evidence / Notes |
|---|---|---|---|
| **Core Crash Fix** | Safe optional probing for `ExpoSpeechRecognition` inside Expo Go (`requireOptionalNativeModule`) | Verified (Unit + Jest + Bundle) | Verified in `accessibility-react-native` & `@finsight/mobile` Jest (`NativeSpeechRecognitionProvider` missing-module test) |
| **First-Launch & Modes** | `<FirstLaunchAccessibilityCard>` screen-reader detection & `Voice-first`/`Low-vision`/`Standard` mode selection | Verified (Jest RNTL) / UI Device Pending | Tested in Jest RNTL (`FirstLaunchAccessibilityCard`); physical Android TalkBack still required |
| **Auth & Onboarding** | Guided `AccessibleOnboardingEngine` (`register.tsx`) + `<PersistentAssistantBar>` across all auth screens | Verified (Core Unit) / UI Device Pending | Engine tested in `sdk.test.ts`; auth screen walkthrough on Android still pending |
| **Auth & Security** | Guarded `LocalAuthentication` biometric capability checks (`login.tsx`, `transfer/pin.tsx`) & guarded Clipboard | Implemented (Unverified on Hardware) | Built with hardware/enrollment & error fallbacks; requires physical Android biometrics |
| **Home Modes** | Mode-adaptive Home dashboard (`Voice-First` command deck, `Low-Vision` solid high-contrast/1.2x layout, `Standard` Tidal Ledger) | Implemented (Typechecked + Exported) | Exported cleanly in 42-route Metro web bundle; live Chrome visual check blocked by remote-debugging timeout |
| **Assistant & Bar** | `<PersistentAssistantBar>` docked *after* content on tabs & `ScreenShell`; auto-expands reply banner on `"Help"` | Verified (Jest RNTL) / Device Pending | Tested in `accessibility.test.tsx` (`Help` -> context reply + typed `"Read my balance"`) |
| **Voice & Conversational** | Nigerian English + Pidgin NLU (`"Abeg send two thousand give David"`, `"No be five thousand, na fifteen thousand"`, new beneficiary NUBAN + bank) | Verified (Core + Integration + Acceptance) | Verified across `voice.test.ts`, `sdk.test.ts`, `acceptance.test.ts`, `integration-flows.test.ts` |
| **Voice Hardware** | Live native Android SpeechRecognizer (`expo-speech-recognition`) | Blocked by external dependencies | Requires EAS `development` or `preview` APK (`eas login` -> `eas build --profile development --platform android`) on Android device |
| **TalkBack / Participants** | Physical Android TalkBack focus sweep + blind/low-vision user testing | Blocked by external dependencies | See Tier 4 & Tier 5 in [ACCESSIBILITY_TEST_PLAN.md](ACCESSIBILITY_TEST_PLAN.md) |
| **Core Banking** | Double-entry ledger (`₦128,450.00` demo / `₦75,500.00` acceptance), immutable `snapshotHash`, PIN lockout, idempotency | Verified (Local + Live Cloud Suites) | Verified locally (`simulator.test.ts`, `acceptance.test.ts`, `security-ledger.test.ts`) AND live against Supabase Postgres (`nkhypqojdypulchugcuc`) |
| **Services & Bills** | Airtime, data, DISCO electricity, budgets, savings goals, financial education, statements | Simulated by design (Local + Cloud RPCs) | Backed by simulator & `execute_confirmed_bill_payment` cloud RPC with PIN checks |
| **SDK** | Bank-agnostic `BankingAdapter`, `NairaTrustMockAdapter`, `/partner-demo` (`FirstLaunchAccessibilityCard` + `PersistentAssistantBar`) | Verified (Automated Suites + Typecheck) | Zero Supabase/Gemini imports in SDK packages; verified in `sdk.test.ts` & `integration-flows.test.ts` |
| **Backend & AI** | Live Supabase Postgres migrations `202611260001`–`202611280005`, RLS, RPCs, `PIN_PEPPER`, 5 Edge Functions & Gemini AI (`gemini-3.1-flash-lite` / `gemini-3-flash-preview` / `gemini-2.5-flash`) | Verified (Live Cloud E2E) | Migrations pushed, 5 Edge Functions deployed without Docker (`--use-api`), live Auth/Transfer/RLS/Gemini verified (`TEST_REPORT.md`) |


## Independent audit update

The detailed [feature completeness report](FEATURE_COMPLETENESS_REPORT.md) supersedes the historical classifications above for this branch. Cloud deployment and historical tests remain prior evidence. Independent proof is limited to local code, automated tests, isolated database behavior, build exports and the read-only Supabase Auth settings response described in the [regression report](REGRESSION_TEST_REPORT.md).
