# FinSight Test & Verification Report

*(Updated 2026-11-28 following live Supabase deployment, Gemini API integration, and accessibility overhaul.)*

## 1. Automated TypeScript & Test Suites
- `npm run typecheck`: **8/8 workspaces passed** (`accessibility-core`, `accessibility-react-native`, `banking-contracts`, `banking-simulator`, `design-system`, `shared-types`, `voice-engine`, `mobile`).
- `npm run test` (**25/25 passed**, 0 failed, 0 skipped):
  - `@finsight/accessibility-core`: **5/5 passed**.
  - `@finsight/accessibility-react-native`: **1/1 passed** (`NativeSpeechRecognitionProvider` missing-module degradation).
  - `@finsight/banking-contracts`: **2/2 passed**.
  - `@finsight/banking-simulator`: **3/3 passed**.
  - `@finsight/design-system`: **2/2 passed**.
  - `@finsight/shared-types`: **3/3 passed**.
  - `@finsight/voice-engine`: **4/4 passed** (including `formatSpeechForNigerianLocale` Nigerian pronunciation dictionary).
  - `@finsight/mobile` Jest RNTL: **5/5 passed** (`AccessibleAmountText`, `AccessibleButton`, real `NativeSpeechRecognitionProvider` missing/throwing probe regression, `<FirstLaunchAccessibilityCard>`, `<PersistentAssistantBar>`).
- `npm run test:acceptance`: **2/2 passed** (`₦75,500.00` -> `₦2,500.00` acceptance flow & edge cases).
- `npm run test:integration`: **4/4 passed** (hallucinated LLM guard, failure recovery, navigation/preferences bridge, new-beneficiary + Pidgin corrections, NairaTrust SDK parity).
- `npm run test:security`: **1/1 passed** (ownership, PIN lockout, confirmation session guards).

## 2. Live Supabase & Gemini Cloud Integration Verification (`nkhypqojdypulchugcuc`)
Executed live end-to-end against `https://nkhypqojdypulchugcuc.supabase.co` using the publishable key (`sb_publishable_...`) and two real authenticated test users (ephemeral QA rows cleaned up after pass):
1. **Publishable Key & Auth Compatibility:** `GET /auth/v1/settings` -> HTTP `200`; `POST /auth/v1/token?grant_type=password` sign-in passed for User A and User B.
2. **Anonymous Blocking & Edge Auth:** Direct unauthenticated REST access to `accounts` returned `401` (`permission denied`); unauthenticated invocations of `gemini-assistant`, `transfer-execute`, `pin-setup`, and `demo-reset` each returned `401`.
3. **Auto-Provisioned Cloud Workspace:** Signed-in User A received an active `₦128,450.00` (`12,845,000` kobo) simulated account with balanced double-entry opening ledger entries (`sys_opening_equity`).
4. **RLS Isolation & Client Immutability:** Cross-user REST read by User B on User A's account returned `0` rows; direct client `PATCH` on `accounts.available_balance_kobo` rejected cleanly.
5. **PIN Setup & Execution (`PIN_PEPPER`):** `pin-setup` stored PBKDF2-SHA256 salted+peppered hash cleanly; wrong PIN (`9999`) returned HTTP `403 PIN_INVALID`; valid PIN (`1234`) executed atomic transfer `₦2,500.00` + `₦10.00` fee -> `₦125,940.00` (`12,594,000` kobo); duplicate `idempotencyKey` returned `was_idempotent_replay: true` with zero double-debit.
6. **Ledger Reconciliation & Balanced Demo Reset:** `reconcile_account_balance` returned `is_balanced: true` before and after `demo-reset` (`12,845,000` kobo); cross-user reconciliation by User B was blocked (`FORBIDDEN`).
7. **Live Gemini Models & Nigerian Conversations (`gemini-assistant`):**
   - `list_models` (`235 ms`): Verified 20 available models on `GEMINI_API_KEY` (including `gemini-3.1-flash-lite`, `gemini-2.5-flash`, `gemini-3-flash-preview`, `gemini-2.5-flash-lite`, `gemini-flash-latest`).
   - **Nigerian English** (`gemini-3.1-flash-lite`, `1895 ms`, `isFallback: false`): Explained Nigerian `NUBAN` standard clearly in one accessible sentence.
   - **Nigerian Pidgin** (`"Abeg I wan send three thousand naira give David, wetin I need do?"`, `gemini-3-flash-preview`, `isFallback: false`): Returned validated `prepareTransfer({ amountNaira: 3000, recipientName: "David" })` draft tool call without executing any transaction directly.

## 3. Tooling & Native Build Readiness
- `npx expo-doctor`: **20/20 checks passed**.
- `npx expo export --platform web`: **42 web route bundles + 41 assets** built cleanly prior to final Edge Function updates.

## 4. Not Yet Verified (Requires Device / Interactive Approvals)
- Post-overhaul Chrome DevTools visual QA timed out (`60s`) waiting for Chrome's `"Allow remote debugging?"` dialog.
- Live stock **Expo Go** walkthrough of the updated app with `.env` loaded.
- EAS Cloud **Android Development Build APK** (`eas build --profile development --platform android`) hardware microphone `SpeechRecognizer` testing + physical **TalkBack** audit + blind/low-vision Nigerian participant evaluation (Tier 4 & Tier 5 in [`ACCESSIBILITY_TEST_PLAN.md`](ACCESSIBILITY_TEST_PLAN.md)).


## Independent audit rerun

The earlier live records above describe the historical checkpoint. Current branch verification, including what was tested and where, is recorded in [REGRESSION_TEST_REPORT.md](REGRESSION_TEST_REPORT.md).
