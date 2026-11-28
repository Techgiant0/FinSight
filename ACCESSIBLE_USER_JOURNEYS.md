# FinSight Accessible User Journeys

Every journey below works across Touch + Screen Reader (TalkBack), Low-Vision Large Print/Contrast, and Voice-First / Typed Conversational Fallback without depending on visual cues.

---

## Journey 1: First-Launch Accessibility Discovery (`welcome.tsx`)
1. **Trigger:** User opens FinSight (`welcome.tsx`) for the first time (`hasCompletedFirstLaunch === false`).
2. **System Action:** `<FirstLaunchAccessibilityCard>` checks `AccessibilityInfo.isScreenReaderEnabled()` and renders `"Screen reader detected"` (with screen-reader-safe announcements) or `"Choose how FinSight works for you"`.
3. **Orientation Options:**
   - Toggle **Spoken guidance (read next steps aloud)** or tap **"Hear welcome & navigation guide"**.
   - Select mode *before* sign-up: **Voice-first**, **Low-vision**, or **Standard**.
4. **Next Action:** Proceed to **"Create an account"** (`/auth/register`), **"I already have an account"** (`/auth/login`), or **"Try Demo Account (₦128,450.00)"**.

## Journey 2: Guided Accessible Account Creation & Auth (`auth/*`)
1. **Guided Registration (`/auth/register`):** Powered by `@finsight/accessibility-core`'s `AccessibleOnboardingEngine`:
   - Step 1 (`collect_name`): Ask full name; supports typed entry OR spoken entry via `sttProvider` (on Dev Build / APK).
   - Step 2 (`collect_email`): Ask email; automatically normalizes spoken `"at"` -> `"@"` and `"dot"` -> `"."` and validates format cleanly (`accessibilityLiveRegion="assertive"`).
   - Step 3 (`review_profile`): Reads back name and email; supports `"Confirm details"`, `"Change name"`, or `"Change email"`.
   - Step 4 (`create_password`): Masked `secureTextEntry` field with explicit privacy reassurance (`"passwords are entered using this masked field and never spoken aloud"`).
2. **Email Verification (`/auth/verify`):** Accessible confirmation step leading cleanly to PIN setup or Demo Home.
3. **Sign In & Recovery (`/auth/login`, `/auth/forgot-password`, `/auth/reset-password`):** No visual CAPTCHAs; guarded `LocalAuthentication` biometric check with clean fallback to password; `<PersistentAssistantBar>` docked for `"Where am I?"` or `"What should I do next?"`.

## Journey 3: Checking Balance & Exploring Home (`(tabs)/index.tsx`)
- **Voice-First Mode:** Places `"Hear balance & guidance"`, `"Start voice transfer"`, `"Open full voice assistant"`, `"Send money"`, and `"Receive money"` directly at the top; `<PersistentAssistantBar>` starts expanded.
- **Low-Vision Mode:** Uses solid high-contrast surface (`palette.brand`), bold un-cropped numeric balance (`₦128,450.00`), full-width single-column CTAs, `2×1` service rows with descriptive labels, and visible text labels beneath icons.
- **Standard Mode:** Preserves full **Tidal Ledger** aesthetics alongside `"Hear my balance"` accessibility trigger and persistent assistant bar.

## Journey 4: End-to-End Voice & Multi-Turn Transfer (Saved OR New Beneficiary)
### Case A — Saved Beneficiary
1. User says or types: `"Abeg send two thousand give David"` (or `"Send five K to David"`).
2. If ambiguous (`2` Davids exist), FinSight lists numbered options with banks/accounts and keeps mic open (`autoContinueListening`) to hear `"David Okafor"`.
3. User corrects if needed: `"No be two thousand, na fifteen thousand"`.
4. FinSight prepares immutable `TransferPreview`, announces recipient, bank, account, fee (`₦10.00`), total debit, and any scam/unusual-amount warnings.
5. User confirms (`"Proceed to Secure Review & PIN"`) -> enters **4-digit PIN (`1234`) on secure masked keypad** (never spoken) -> FinSight announces exact naira sent + new balance + offers receipt.

### Case B — Unsaved / New Beneficiary
1. User says or types: `"Send 2000 to a new beneficiary"`.
2. FinSight asks for the **10-digit account number and bank name** across turns (`NewBeneficiaryDraft`).
3. User responds: `"1122334455 at Access Bank"`.
4. SDK resolves beneficiary via `BankingAdapter.resolveBeneficiary`, prepares immutable `TransferPreview` (including new-recipient caution check), and hands off to `/transfer/review` -> `/transfer/pin`.

## Journey 5: Conversational Navigation, History, Budgets & Savings
Users can say from any screen's `<PersistentAssistantBar>` or `/assistant`:
- `"Where am I?"` -> Reads active screen title, summary, and validation errors.
- `"What can I do here?"` / `"What should I do next?"` -> Reads registered `availableActions` + `nextStepHint`.
- `"Go to activity"` / `"Take me to savings"` / `"Open settings"` / `"Go back"` / `"Take me home"`.
- `"Wetin be my last transaction?"` / `"Read my last receipt"` / `"How much have I saved?"` / `"Am I close to exceeding my budget?"`.
- `"Stop speaking"` / `"Speak slower"` / `"Start again"`.

## Journey 6: Partner App Integration (`NairaTrust` Demo at `/partner-demo`)
Demonstrates an external financial institution (`NairaTrustMockAdapter`, `₦245,000.00`, `₦25.00` fee structure, `capability` subset without budgeting/airtime) consuming `<FirstLaunchAccessibilityCard>`, `<PersistentAssistantBar>`, `useScreenContext`, and `sdk.notifyTransferOutcome` independently of FinSight's database or UI.
