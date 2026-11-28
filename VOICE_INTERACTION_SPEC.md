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
