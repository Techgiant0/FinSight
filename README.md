# FinSight

**Banking beyond sight.**

An AI-powered accessible banking prototype and reusable, bank-agnostic **Accessibility SDK** designed primarily for blind and low-vision Nigerians, combining conversational banking, Nigerian English and Nigerian Pidgin comprehension, TalkBack screen-reader coordination, and the **Ocean + Human Rhythm ("Tidal Ledger")** visual identity.

> **Important Simulation Notice:** FinSight is an educational and hackathon prototype. All accounts, opening balances (`₦128,450.00`), 10-digit NUBAN numbers, external bank directories, FinSight-to-FinSight peer transfers, bill payments, and partner-bank interactions (`NairaTrust MFB`) use **simulated money**. FinSight is not a licensed bank and does not process real funds or connect to commercial banking rails.

---

## Project Overview

Conventional mobile banking apps depend heavily on visual scanning: unlabeled icons, multi-screen pickers, unannounced form validation errors, and inaccessible transaction receipts. As a result, blind and low-vision users frequently rely on sighted bystanders—putting financial independence and credential privacy at risk.

FinSight reverses this model by making **conversational voice interaction and screen-reader clarity first-class**, backed by strict financial determinism: language models never read or write the ledger directly, microphones automatically suspend on credential screens, and every transfer passes through an immutable server confirmation snapshot and PIN authorisation boundary.

---

## Key Features

- **Conversational Banking:** Check balances, read transactions, review spending, ask *"Where am I?"* / *"What can I do here?"*, navigate screens, or initiate and correct transfers by voice or text.
- **Voice-Guided Onboarding:** First-launch card detects screen readers, allows accessibility/language configuration before registration, and guides non-sensitive registration steps with explicit voice confirmation before pausing capture for masked keypad password/PIN entry.
- **Accessible Account Management:** Unique auto-provisioned 10-digit simulated FinSight NUBAN (`₦128,450.00` opening balance) with accessible copy, share, and spoken *"Read my account number"* retrieval.
- **Nigerian English & Nigerian Pidgin:** Understands phrases like *"How much remain for my account?"*, *"Abeg send five K give David"*, *"No be five thousand, na two thousand"*, and *"Abeg, talk am again"* alongside automatic Pidgin detection and a Nigerian pronunciation dictionary (`MTN` -> `M T N`, `GTBank` -> `G T Bank`, spaced NUBAN digits).
- **Simulated Peer-to-Peer Transfers:** Independently registered FinSight users can select **FinSight (`999001`)** for free (`₦0.00` fee) internal transfers with rate-limited recipient lookup, atomic debit/credit settlement, live notifications, receipts, and saved beneficiaries.
- **Secure Transaction Authorisation:** PBKDF2 + server-side `PIN_PEPPER` verification, lockout enforcement, server-generated SHA-256 confirmation snapshots, and idempotency keys.
- **Financial Insights, Budgets & Savings:** Spoken and visual spending breakdowns, category budget alerts, savings goals, statements, and simulated airtime/electricity services.
- **Reusable Accessibility SDK:** `@finsight/accessibility-core`, `@finsight/accessibility-react-native`, `@finsight/voice-engine`, and `@finsight/banking-contracts` have zero imports from Supabase, Gemini SDKs, or `apps/mobile`, demonstrated alongside an independent partner fixture (`NairaTrust MFB`).

---

## Screenshots

| Welcome & Voice Setup | Dashboard (Human Rhythm) | Voice Assistant |
| --- | --- | --- |
| ![Welcome screen](docs/screenshots/welcome.png) | ![Light dashboard](docs/screenshots/dashboard-light.png) | ![Voice assistant](docs/screenshots/assistant.png) |

| FinSight Transfer Bank Picker | Atomic Receipt | Dark Mode (Ocean Rhythm) |
| --- | --- | --- |
| ![Bank picker](docs/screenshots/transfer-banks.png) | ![Transfer receipt](docs/screenshots/transfer-receipt.png) | ![Dark dashboard](docs/screenshots/dashboard-dark.png) |

---

## Technology Stack

- **Mobile Client (`apps/mobile`):** React Native `0.88`, Expo SDK `58`, Expo Router, TypeScript strict mode, TanStack Query, Zustand, Expo SecureStore, `expo-speech-recognition`, `expo-audio`, `expo-speech`, `expo-haptics`, `expo-local-authentication`.
- **Landing Page (`apps/website`):** React `19`, Vite `6`, TypeScript, semantic accessible HTML + CSS (Ocean & Human Rhythm).
- **Accessibility SDK (`packages/*`):** Modular TypeScript monorepo workspaces (`accessibility-core`, `accessibility-react-native`, `voice-engine`, `banking-contracts`, `banking-simulator`, `design-system`, `shared-types`).
- **Backend & AI (`supabase/*`):** Supabase Auth, PostgreSQL double-entry ledger + Row-Level Security + `SECURITY DEFINER` RPCs, Deno Edge Functions (`transfer-execute`, `pin-setup`, `demo-reset`, `gemini-assistant`, `stt-transcribe`), Google Gemini API (server-side only).
- **Testing:** Node.js built-in test runner (`--experimental-strip-types --test`), Jest + React Native Testing Library, PostgreSQL SQL hardening suite.

---

## Architecture

```mermaid
flowchart LR
  Mobile["apps/mobile (Expo + React Native + TalkBack + Native/Audio STT + TTS)"]
  SDK["FinSight Accessibility SDK (accessibility-core + voice-engine + contracts)"]
  Adapter["Banking Adapters (SupabaseBankingAdapter | FinSightBankingSimulator | NairaTrust)"]
  Edge["Supabase Edge Functions (transfer-execute, pin-setup, gemini-assistant, stt-transcribe)"]
  DB["PostgreSQL Ledger (BIGINT kobo, RLS, confirmation_sessions, ledger_entries, notifications)"]

  Mobile --> SDK
  SDK --> Adapter
  Adapter --> Edge
  Adapter --> DB
  Edge --> DB
```

See [ARCHITECTURE.md](ARCHITECTURE.md) and [SDK_INTEGRATION.md](SDK_INTEGRATION.md) for package boundaries and integration contracts.

---

## Financial Engineering

- **Integer Kobo Precision:** All amounts are stored and calculated strictly as integer kobo (`BIGINT` in PostgreSQL, safe integer `KoboAmount` in TypeScript)—never floating point.
- **Double-Entry Accounting:** Every opening deposit, external clearing transfer, fee, and internal P2P transfer posts matched debit/credit rows in `public.ledger_entries` summing to `0` per transaction ID.
- **Canonical Concurrency Locking:** Internal FinSight-to-FinSight transfers lock sender and recipient rows in ascending UUID order (`ORDER BY id ASC FOR UPDATE`) to eliminate deadlocks while guaranteeing non-negative balances.
- **Idempotency & Single-Use Snapshots:** Transfers bind to server-hashed SHA-256 `confirmation_sessions` (`5-minute` expiry, single-use) and per-user idempotency keys (`was_idempotent_replay`).
- **Row-Level Security & Anti-Enumeration:** Clients cannot mutate `accounts`, `transactions`, or `ledger_entries` directly; `resolve_finsight_recipient` enforces `15 lookups / 60s` rate limits without exposing user IDs, emails, or balances.
- **Reconciliation:** `reconcile_account_balance(account_id)` dynamically checks stored ledger balances against the sum of historical `ledger_entries`.

---

## Installation & Running

### Android APK (`v1.0.3`)

- **Web Showcase:** https://finsight-five-gilt.vercel.app
- **GitHub Releases:** https://github.com/Techgiant0/FinSight/releases/tag/v1.0.3
- **Direct APK Download:** https://github.com/Techgiant0/FinSight/releases/download/v1.0.3/FinSight-v1.0.3-android.apk (`102.7 MB`, SHA-256 `e0ecc180d2c6d4874d83a3e8e5e6f3144b2a63a877a0ee4978c17e6a2677c16d`)

**Install on Android (Android 7.0+ / API 24+, no Expo Go or PC required):**
1. Download `FinSight-v1.0.3-android.apk` directly on your Android phone.
2. Tap the downloaded APK and grant permission for your browser/file manager to install this trusted hackathon package when prompted.
3. Open **FinSight** (internet access required for live Supabase cloud accounts and Gemini features; local demo fixture also works offline).

### Local Developer Setup

```bash
npm install
cp apps/mobile/.env.example apps/mobile/.env
npm run typecheck
npm run test
npm run test:acceptance
npm run test:integration
npm run test:security
npm run mobile
```

---

## Example Voice Commands

**Nigerian English:**
- `"What is my account balance?"`
- `"Read my account number"`
- `"Send five thousand naira to FinSight 8012345678"`
- `"Read my latest transactions"`
- `"What can I do here?"`

**Nigerian Pidgin:**
- `"Abeg, how much I get for my account?"`
- `"Abeg send two thousand give David"`
- `"No be five thousand, na three thousand"`
- `"How much I don spend this week?"`
- `"Abeg, talk am again"`

---

## Accessibility

FinSight detects Android TalkBack via React Native `AccessibilityInfo`, announces screen transitions safely, labels interactive controls with semantic roles and state hints, excludes decorative waves/icons from focus, provides tactile haptic + audible chime cues before mic capture, pauses microphones on PIN/password steps, and separates spoken TTS normalization from visual financial figures. Authentic Nigerian accent synthesis on Android depends on installed device speech packs (`Google Speech Services -> English (Nigeria)`). Physical blind-participant usability evaluation on standalone Android builds remains pending next.

---

## Project Status

- **Implemented & Automated Tests Passing:** Monorepo workspace typechecks (`tsc --noEmit`), unit tests across all packages (`voice-engine`, `accessibility-core`, `accessibility-react-native`, `banking-contracts`, `banking-simulator`, `design-system`, `shared-types`), Jest React Native component suite (`apps/mobile`), acceptance/integration flows, and ledger security tests.
- **Verified Against Hosted Backend:** All 7 PostgreSQL migrations applied, live two-user (`₦128,450 -> ₦123,450 / ₦133,450`) internal `₦5,000` transfer & ledger reconciliation verified, authenticated & scoped onboarding `stt-transcribe` checks verified.
- **Pending Physical Device Validation:** Standalone v1.0.3 APK verification on physical Android phones (`ExpoSpeechRecognition` multi-turn failover, hardware TTS voice quality, redesigned welcome/progressive registration UX, and TalkBack end-to-end walkthrough).
- **Future Production Improvements:** Commercial bank / NIBSS licensing & settlement integration, optional Azure `en-NG` neural voice synthesis, and verified Yoruba/Hausa/Igbo STT+TTS datasets.

---

## Team and Hackathon

*(Team member names, roles, and hackathon details can be added directly by the team prior to submission.)*

---

## Disclaimer

FinSight is an educational and hackathon prototype using simulated money, accounts, and recipients. It is not a licensed financial institution and is not connected to NIBSS or any commercial bank. Never enter real bank PINs or send real money to any simulated account numbers shown in this app.
