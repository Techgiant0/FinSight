# FinSight System Architecture

## High-Level Diagram

```text
+-------------------------------------------------------------------+
|  Host App (apps/mobile = FinSight | /partner-demo = NairaTrust)   |
|  - Screens, Navigation, Theme (Ocean + Human Rhythm)              |
+---------------------------------+---------------------------------+
                                  | uses
                                  v
+-------------------------------------------------------------------+
|  FinSight Accessibility SDK                                       |
|  - @finsight/accessibility-react-native (Provider, TalkBack sync) |
|  - @finsight/accessibility-core (SDK, ScreenContext, Drafts)      |
|  - @finsight/voice-engine (9-state machine, Nigerian NLU, TTS/STT)|
+----------------+---------------------------------+----------------+
                 | BankingAdapter                  | LLMProvider
                 v                                 v
+---------------------------------+   +-----------------------------+
|  Banking Implementation         |   | Supabase Edge Functions     |
|  - @finsight/banking-simulator  |   | - gemini-assistant          |
|    (Double-entry ledger, fraud) |   | - transfer-execute          |
|  - NairaTrustMockAdapter        |   | - stt-transcribe            |
|  - Supabase Postgres RPCs       |   | - demo-reset                |
+---------------------------------+   +-----------------------------+
```

## How Components Communicate

1. **User speaks or types a request** (`app/assistant.tsx`) -> calls `FinSightSDK.processUserUtterance()`.
2. **Deterministic NLU (`@finsight/voice-engine`)** runs locally first (0ms network latency, \$0 cost) for Nigerian English & Pidgin commands (`"How much remain for my account?"`, `"Send five K to David"`, `"Where am I?"`, `"Stop"`).
3. **Ambiguity & Clarification:** If `"David"` matches multiple saved beneficiaries, `FinSightSDK` enters `awaiting_clarification` and asks the user to choose (`David Adeyemi` vs `David Okafor`).
4. **Immutable Review Snapshot:** Once recipient and amount are known, `FinSightSDK` calls `BankingAdapter.prepareTransfer()`, generating a server/simulator `confirmationSessionId`, deterministic `snapshotHash`, fee (`₦10.00`), and deterministic fraud warnings.
5. **Authorisation:** The host UI navigates to `/transfer/review` and `/transfer/pin`. The user explicitly confirms and enters PIN (`1234`) or biometrics. `executeTransfer()` verifies the `snapshotHash`, checks `idempotencyKey`, posts balanced double-entry debit/credit legs, and updates balances atomically.
6. **Accessible Feedback:** `AnnouncementCoordinator` checks whether Android TalkBack already spoke a live region before speaking via `expo-speech`, and triggers `expo-haptics` patterns.

