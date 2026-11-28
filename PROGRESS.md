# FinSight Project Progress

## Completed
- **Phase 1–3 (Core Monorepo, SDK & Accessibility-First Overhaul):**
  - Audited `FinSight_Prototype.zip` and built 7 independent SDK/core packages (`shared-types`, `banking-contracts`, `banking-simulator`, `design-system`, `voice-engine`, `accessibility-core`, `accessibility-react-native`) plus `apps/mobile` and `NairaTrust` partner demo.
  - Resolved Expo Go `ExpoSpeechRecognition` native-module crash cleanly via `requireOptionalNativeModule`; guarded `LocalAuthentication` and `Clipboard`.
  - Delivered `<FirstLaunchAccessibilityCard>`, step-by-step `AccessibleOnboardingEngine` (`auth/register.tsx`), docked `<PersistentAssistantBar>` after screen content, 3 distinct Home modes (`Voice-first`, `Low-vision`, `Standard`), multi-turn new-beneficiary voice flows, Nigerian pronunciation dictionary (`formatSpeechForNigerianLocale`), and architectural/testing docs.
- **Phase 4 (Live Supabase + Gemini Cloud Backend Integration, 2026-11-28):**
  - Configured [`apps/mobile/.env`](apps/mobile/.env) with `https://nkhypqojdypulchugcuc.supabase.co` and verified publishable key (`sb_publishable_...`) compatibility.
  - Installed `supabase` CLI (`3.4.0`), linked project `nkhypqojdypulchugcuc`, audited & pushed migrations `202611260001` through `202611280005` (provisioning trigger, `prepare_confirmed_transfer`, `execute_confirmed_bill_payment`, balanced `reset_demo_account_ledger`, explicit `authenticated` vs `service_role` table grants + strict RLS isolation).
  - Generated cryptographic `PIN_PEPPER` directly on Supabase secrets without logging plaintext, and deployed all 5 Edge Functions (`gemini-assistant`, `stt-transcribe`, `transfer-execute`, `demo-reset`, `pin-setup`) with `--use-api --no-verify-jwt`.
  - Connected `apps/mobile` (`SupabaseBankingAdapter.ts`, `bankingClient.ts`, `auth/*.tsx`, `settings/change-pin.tsx`, `settings/security.tsx`) cleanly to Supabase Auth + cloud ledger while preserving Local Demo Mode (`₦128,450.00`) as fallback.
  - Verified live cloud auth, RLS cross-user isolation, PIN lockout, atomic transfer + idempotency + reconciliation, `demo-reset`, live Gemini model listing, and live Nigerian English & Pidgin Gemini tool calls (`32/32` local tests + live E2E cloud pass).

## Remaining / Requires User Auth or Physical Android Device
- Test live cloud signup/transfers on Android Expo Go (`exp://10.202.37.100:8081`).
- Run `npx eas-cli login` and `npx eas build --profile development --platform android` inside `apps/mobile` to install the native Android Dev Build APK with `ExpoSpeechRecognition` microphone support and execute physical **TalkBack** & participant evaluations ([`ACCESSIBILITY_TEST_PLAN.md`](ACCESSIBILITY_TEST_PLAN.md)).


## Audit branch

The independent audit started at `3aeb3ac`. Migration 006, Edge Function changes, Android development dependency and accessibility fixes are in `finsight-audit`. See the [audit report](FINSIGHT_AUDIT_REPORT.md) and [remaining blockers](REMAINING_BLOCKERS.md) for release gates. Hosted rollout and physical Android evidence are pending.
