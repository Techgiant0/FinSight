# FinSight Test Report

*(Updated 2026-11-27 after UI visual QA, state-order fix, and integration suite expansion.)*

## 1. Automated TypeScript & Test Suites
- `npm run typecheck`: 8/8 workspaces (`shared-types`, `banking-contracts`, `banking-simulator`, `design-system`, `voice-engine`, `accessibility-core`, `accessibility-react-native`, `mobile`).
- `npm run test` (Node 24 + Jest RNTL): 18/18 tests across 7 packages.
- `npm run test:acceptance`: 2/2 passed (Section 50 `₦75,500` -> `₦2,500` + all edge cases).
- `npm run test:integration`: 3/3 passed (AI tool validation, failure recovery, preference/navigation sync, NairaTrust SDK parity).
- `npm run test:security`: 1/1 passed (ownership check, missing biometric session token check, PIN lockout).

## 2. Live Runtime & Visual QA (Headless Chrome @ 427×952 Pixel 10 Viewport)
- Expo Metro Web bundle (`4203 modules`, `42` routes) exported cleanly with zero build errors.
- E2E Playwright walkthrough (`01-welcome` through `14-partner-demo`) completed with **0 `pageerror`s**, **0 failed asset requests**, and **DM Sans + Atkinson Hyperlegible + `finsight-wave.png` verified loaded (HTTP 200)**.
- Bugs caught & fixed during visual QA:
  1. Bottom tab bar labels slightly clipped -> fixed `tabBarStyle` height & safe-area padding in `apps/mobile/app/(tabs)/_layout.tsx`.
  2. TTS `speak()` promise stalled UI updates on headless/slow TTS -> fixed `ExpoTTSProvider.speak` in `rnProviders.ts` to resolve on `onStart` / 150ms safety timer.
  3. `assistant.tsx` called `setAccountNumber`/`setAmountInput` after `setTransferPreview`, clearing `preview` -> reordered setters and added `ScrollView`.
  4. `transaction-detail.tsx` lacked explicit return to Activity -> added `"Back to activity"` button.

## 3. Physical Device & External Integration Status
- **Expo LAN Dev Server:** Running on `http://localhost:8081` (`exp://10.202.37.100:8081`) ready for Android Expo Go preview.
- **Not Yet Executed (Pending User Credentials / Hardware / Local Android SDK):**
  - Physical Android Expo Go & Dev Build (`expo-speech-recognition`) voice test.
  - Physical Android TalkBack walkthrough.
  - Live Supabase Postgres migrations/RLS & Gemini Edge Function execution.
