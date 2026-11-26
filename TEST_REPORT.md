# FinSight Test Report

*(All reported checks below were executed on 2026-11-26 after the final code edit.)*

## 1. TypeScript Strict Checks (`npm run typecheck`)
- `@finsight/shared-types`: **PASS**
- `@finsight/banking-contracts`: **PASS**
- `@finsight/banking-simulator`: **PASS**
- `@finsight/design-system`: **PASS**
- `@finsight/voice-engine`: **PASS**
- `@finsight/accessibility-core`: **PASS**
- `@finsight/accessibility-react-native`: **PASS**
- `@finsight/mobile`: **PASS**

## 2. Unit & Component Tests (`npm run test`)
- `@finsight/shared-types` (`src/money.test.ts`): **3/3 passed**
- `@finsight/banking-contracts` (`src/contracts.test.ts`): **2/2 passed**
- `@finsight/banking-simulator` (`src/simulator.test.ts`): **3/3 passed**
- `@finsight/design-system` (`src/tokens.test.ts`): **2/2 passed**
- `@finsight/voice-engine` (`src/voice.test.ts`): **3/3 passed**
- `@finsight/accessibility-core` (`src/sdk.test.ts`): **3/3 passed**
- `@finsight/mobile` (`src/__tests__/accessibility.test.tsx`, Jest + RNTL): **2/2 passed**

## 3. Section 50 Acceptance & Security Tests
- `npm run test:acceptance` (`tests/acceptance.test.ts`): **2/2 passed** (covers `₦75,500` -> `₦2,500` transfer, fee, receipt, double-entry reconciliation, insufficient balance, incorrect PIN, ambiguous beneficiary `"David"`, duplicate submission, expired confirmation, invalidated confirmation, and AI fallback labelling).
- `npm run test:security` (`tests/security-ledger.test.ts`): **1/1 passed** (covers account ownership rejection, missing server biometric session rejection, and 3-attempt PIN lockout).

**Total Automated Tests Observed:** **21/21 passed (0 failed, 0 skipped)**.

## 4. Checks Not Yet Executed (Physical Device / External Services Required)
- Physical Android device / emulator visual screenshot comparison and live Android TalkBack walkthrough (JDK 17, Android Studio/SDK, and physical Android hardware not yet set up on this machine).
- Live Supabase RLS cross-user integration & Gemini 2.5 Flash Edge Function round-trip (awaiting user's free-tier Supabase & Gemini credentials).
