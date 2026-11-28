# FinSight Voice & Conversational Interaction Specification

## 1. Supported Languages
- **Nigerian English (`en-NG`):** Standard amounts, words (`"five thousand"`, `"two thousand five hundred"`), shorthand (`"5k"`, `"5K"`), navigation, receipts, budgets, savings, orientation.
- **Nigerian Pidgin (`pcm-NG`):** Transfer phrasing (`"Abeg send two thousand give David"`), corrections (`"No be five thousand, na fifteen thousand"`), balance/history (`"How much dey my account?"`, `"Wetin be my last transaction?"`), speech rate (`"Talk slow small"`).
- **Planned (`LANGUAGE_REGISTRY`, `supportedInPrototype: false`):** Yoruba (`yo-NG`), Hausa (`ha-NG`), Igbo (`ig-NG`).

## 2. Deterministic Intents (`@finsight/voice-engine`)

| Intent | Example Phrases | Behaviour |
|---|---|---|
| `balance_check` | `"Read my balance"`, `"How much dey my account?"` | Queries `BankingAdapter.getBalance`; speaks exact naira + kobo. |
| `initiate_transfer` | `"Send 5000 to David"`, `"Send 2000 to a new beneficiary"` | Extracts amount, bank, 10-digit NUBAN, recipient name; prepares `TransferPreview` (never executes directly). |
| `provide_account_details` | `"1122334455 GTBank"`, `"Access Bank 0123456789"` | Completes active `NewBeneficiaryDraft` or updates recipient details cleanly. |
| `modify_transfer` | `"No be five thousand, na fifteen thousand"`, `"Change amount to 4000"` | Invalidates previous `confirmationSessionId`, prepares fresh snapshot hash & draft. |
| `confirm_transfer` | `"Confirm"`, `"Yes send it"` | Moves confirmed draft to secure review/PIN screen; **never** bypasses PIN/biometric auth. |
| `cancel_transfer` | `"Cancel"`, `"Stop transfer"` | Invalidates `confirmationSessionId`, clears active draft. |
| `transaction_history` | `"Wetin be my last transaction?"`, `"Recent transactions"` | Summarises recent posted debits/credits. |
| `hear_receipt` | `"Read my last receipt"`, `"Explain last transfer"` | Reads counterparty, amount, date, reference, and narration. |
| `savings_status` | `"How much have I saved?"`, `"Savings progress"` | Checks `capabilities.insights` / `getSavingsGoals` safely. |
| `budget_status` | `"Am I close to exceeding my budget?"` | Reports Food/Bills/Transport percentages and threshold alerts. |
| `where_am_i` | `"Where am I?"`, `"Current screen"` | Reads `ScreenContext.title`, `summary`, and `validationError`. |
| `what_can_i_do` / `what_next` | `"What can I do here?"`, `"What should I do next?"` | Lists `availableActions` + `nextStepHint`. |
| `navigate_screen` | `"Open settings"`, `"Go to activity"`, `"Open beneficiaries"`, `"Go back"` | Bridges to app router when capability/route exists. |
| `speech_rate` | `"Speak slower"`, `"Speak faster"` | Adjusts TTS rate between `0.6` and `1.4` and confirms audibly. |
| `stop_speaking` / `start_again` | `"Stop speaking"`, `"Quiet"`, `"Start again"` | Stops TTS immediately (`sdk.stopSpeaking()`) or resets active draft/conversation cleanly. |

## 3. Multi-Turn State Machine & Auto-Continue Listening
9 states: `idle`, `listening`, `processing`, `responding`, `clarifying`, `awaiting_confirmation`, `error`, `cancelled`, `completed`.
- When `preferences.autoContinueListening` is enabled **and** the assistant is mid-flow (`clarifying`, awaiting account number/bank for a new beneficiary, or awaiting review decision), `ProcessUtteranceResult.shouldContinueListening` returns `true` so native Android builds automatically resume listening after TTS playback completes (`onPlaybackComplete()` + `180ms` acoustic guard).
- Inside **Expo Go** (`isNativeSpeechAvailable === false`), multi-turn continues smoothly via text input and quick action chips without runtime native errors.

## 4. Capability & Safety Guarantees
- Commands for unsupported bank features (`capabilities[cap] === false`, e.g., `NairaTrust`'s disabled `budgeting` or `statements`) politely inform the user rather than crashing or navigating to empty views.
- Sensitive strings (PINs, OTPs, passwords) detected in LLM prompts or assistant text are redacted and blocked before any cloud request leaves the device.
- Language models never hold `executeTransfer` tool definitions; only deterministic `BankingAdapter.prepareTransfer` draft preparation can be proposed.

## 5. Nigerian Pronunciation Dictionary & Speech Provider Evaluation

### Pronunciation Dictionary (`packages/voice-engine/src/pronunciation.ts`)
`formatSpeechForNigerianLocale(text, language)` preprocesses outgoing announcements inside `AnnouncementCoordinator`:
- Normalizes `₦128,450.00` -> `128,450 naira` and `₦2,500.50` -> `2,500 naira and 50 kobo` (eliminating `"point zero zero"` TTS noise).
- Expands Nigerian institutions and utilities (`GTBank` -> `G T Bank`, `OPay` -> `O-Pay`, `UBA` -> `U B A`, `NIBSS` -> `Nibs`, `NUBAN` -> `new-bahn`, `NIP` -> `N I P instant payment`, `EKEDC` -> `Eko Electricity`, `IKEDC` -> `Ikeja Electricity`, `AEDC` -> `Abuja Electricity`, `IBEDC` -> `Ibadan Electricity`).
- Smooths Pidgin terms (`abeg` -> `ah-beg`, `wetin` -> `weh-tin`, `dey` -> `day`, `una` -> `oo-na`) when speaking via standard Android/iOS TTS voices.

### Nigerian-Accented Speech Provider Evaluation
| Provider | Nigerian Accent & Pidgin Handling | Latency & Cost | Role in FinSight |
|---|---|---|---|
| **Android `SpeechRecognizer` (`en-NG`) via `expo-speech-recognition`** | Good accuracy for accented Nigerian English when online/downloaded; limited native Pidgin lexicon (compensated by FinSight's deterministic NLU). | `0` additional API cost; low latency inside Android Dev Build / APK. | **Primary on-device STT** in Android native build. |
| **Expo Speech (`expo-speech` -> Android Google TTS `en-NG` / `en-GB`)** | Reliable zero-cost offline synthesis; lacks authentic Nigerian intonation on Pidgin/local bank names without preprocessing. | Instant (`<100ms`), free on-device. | **Primary TTS** paired with `formatSpeechForNigerianLocale`. |
| **Gemini Multimodal Audio (`stt-transcribe` Edge Function)** | Strongest comprehension of accented Nigerian English, code-switching, and Pidgin phrasing (`"Abeg send five K"`). | Requires internet + Gemini quota; `~600–1200ms`. | **Cloud fallback STT** when native mic engine fails or in Expo Go. |
| **Dedicated African Voice APIs (e.g., YarnGPT / Spitch / ElevenLabs custom)** | Authentic Nigerian Igbo/Yoruba/Hausa/Pidgin prosody (`YarnGPT` / `Spitch`), commercial quality for production TTS/STT. | Paid SaaS metering per character/minute (avoided in free prototype stage). | **Production Commercial Upgrade** (adapter-swappable via `TTSProvider`/`STTProvider` interfaces). |



## Audit branch behavior

Continuous follow-up is limited to an explicitly started voice session in the full assistant. It pauses for the app's speech, stops on screen blur/background/cancellation and uses manual follow-up when TalkBack is active. Typed and sample commands do not rearm the microphone. Credential entry uses secure inputs without an assistant action. The FinSight cloud adapter sends only an approved public topic and language to Gemini. Account data and transaction reviews are generated by deterministic banking capabilities. The Android recognizer and TTS use installed providers; the `en-NG` request and normalization tests do not establish accent quality.
