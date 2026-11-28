# FinSight Accessibility Test Plan

Verification is tracked strictly across **five distinct tiers** so automated tests are never mistaken for physical device or blind-user validation.

---

## Tier 1: Automated Typechecking & Unit/Component/Security Tests
- `npm run typecheck`: Verifies TS strictness across all 8 workspace packages.
- `npm run test`: Unit tests for kobo precision, ledger invariants, NLU (English + Pidgin), SDK multi-turn & new-beneficiary flows, `AccessibleOnboardingEngine`, plus RNTL Jest component checks (`AccessibleAmountText`, `AccessibleButton`, `FirstLaunchAccessibilityCard`, `PersistentAssistantBar`, safe `NativeSpeechRecognitionProvider` missing-module degradation).
- `npm run test:acceptance`: Deterministic `₦75,500.00` account -> `₦2,500.00` transfer & error recovery suite.
- `npm run test:integration`: Malicious LLM tool-guard, failure retry, SDK navigation bridge, multi-turn new beneficiary, Pidgin correction, and `NairaTrustMockAdapter` end-to-end execution.
- `npm run test:security`: Ownership checks, missing biometric challenge rejection, PIN lockout.

## Tier 2: Live Web Bundle & Headless Browser Visual/DOM QA
- Export Metro web bundle (`npx expo export --platform web`) with zero bundling errors.
- Playwright `427×952` walkthrough verifying zero uncaught console/page errors, Tidal Ledger light/dark palettes, font loading, first-launch card, guided registration, Voice-First Home, Low-Vision Home, and NairaTrust Partner Demo.

## Tier 3: Stock Android Expo Go Smoke Verification
*Objective:* Confirm FinSight boots cleanly in stock Expo Go **without** the `Cannot find native module 'ExpoSpeechRecognition'` crash.
1. Start Expo LAN server (`npm run mobile`).
2. Open `exp://<host>:8081` in Android Expo Go.
3. Verify Welcome screen renders `<FirstLaunchAccessibilityCard>`, shows honest Dev-Build note when mic is tapped without throwing red-screen errors, switches cleanly between Standard / Low-Vision / Voice-First, and completes a typed transfer review + PIN (`1234`).

## Tier 4: Physical Android Development Build + TalkBack Verification *(Requires Dev Build / EAS APK)*
Build installable APK:
```bash
cd apps/mobile
eas build --profile development --platform android
# OR preview APK:
eas build --profile preview --platform android
```
Test Matrix (to execute on physical Android hardware with **TalkBack enabled**):
- **T4.1 First-Launch Discovery (Eyes-Free):** Launch app -> confirm TalkBack detects screen reader, announces orientation message, allows swiping to choose `Voice-first`, then navigates to `Create your account`.
- **T4.2 Independent Onboarding:** Complete Full Name -> Email -> Review -> Password (`secureTextEntry`) -> Email Verify -> Home using TalkBack gestures alone + speech entry on non-sensitive fields.
- **T4.3 Focus Order Audit:** Swipe left-to-right on Home, Activity, Review, and Partner Demo; verify focus moves `Toolbar -> Heading -> Body -> PersistentAssistantBar` (never trapped on a top mic chip).
- **T4.4 End-to-End Hardware Voice Transfer (Saved & New Beneficiary):**
  - Tap Speak -> say `"Abeg send two thousand give David"` -> wait for TTS finish -> say `"No be two thousand, na five thousand"` -> proceed to Review -> enter PIN `1234` via TalkBack Explore-by-Touch on keypad -> verify spoken receipt & balance.
  - Tap Speak -> say `"Send two thousand to a new beneficiary"` -> speak `"1122334455 GTBank"` when prompted -> confirm preview -> authorise via PIN.
- **T4.5 Low-Vision Visual Inspection:** Switch to `Low-vision` mode -> confirm `1.2×` font scale, high-contrast borders, single-column buttons, no overlapping decorative wave graphics behind balance text, and explicit icon text labels.

## Tier 5: Participant Usability Evaluation *(Not Yet Conducted)*
- **Pass Criterion:** Blind and low-vision Nigerian testers independently launch FinSight, register, inspect balance, hear insights/history, and complete a simulated transfer using TalkBack or voice-first mode **without sighted prompts or intervention**.
- Record completion rates, time-on-task, misrecognized Pidgin phrases, and TalkBack announcement collisions prior to public launch.


## Audit protocol for the physical Android run

Use a clean installed preview APK and an authorized development account with fictional data. Record APK commit/build ID, Android and TalkBack versions, language, TTS/STT engine and voice, screen size, font scale, theme, network, headset and mode. Include actual blind and low-vision Nigerian participants, with consent and with no real credentials. A sighted engineering run is a distinct evidence tier. Give a goal only and avoid revealing where the controls are. Record a failure before intervening.

| No. | Journey | Pass evidence |
|---|---|---|
| 1 | Cold first launch | TalkBack announces app orientation and the first actionable element. |
| 2 | Discover accessibility | Find mode and guidance controls without directions or visual landmarks. |
| 3 | Select interaction mode | Identify the selected mode, change it, and keep in-progress work. |
| 4 | Begin registration | Find guided registration from Welcome. |
| 5 | Create account | Enter and correct fictional name and email, then enter password securely. |
| 6 | Verify email | Retrieve and securely enter OTP from an accessible inbox; request another after expiry. |
| 7 | Log in | Sign in using secure inputs; observe invalid credentials and complete PIN setup. |
| 8 | Check balance | Obtain the same exact balance through screen navigation and the assistant; test private audio setting. |
| 9 | Discover assistant | Open it without asking where the button is; explain listening and permission status. |
| 10 | Continue conversation | Enter an ambiguous or incomplete request; follow up using the selected mode without TTS self-capture. |
| 11 | Navigate by voice | Open activity and accessibility; verify title and expected focus after going back. |
| 12 | Saved beneficiary | Prepare a transfer to a known recipient. |
| 13 | New beneficiary | Enter spoken/typed NUBAN and bank and verify simulated directory result. |
| 14 | Ambiguous beneficiary | Choose between people with the same first name using announced names and banks. |
| 15 | Correct amount | Change five to fifteen thousand and hear/read the replacement amount, fee and total. |
| 16 | Cancel transfer | Cancel before PIN and observe that the review can no longer be used. |
| 17 | Review before authorization | Identify recipient, bank, amount, fee, total and warnings; focus order supports edit and continue. |
| 18 | Authenticate securely | Enter PIN without speaking it; exercise incorrect PIN and biometric-unavailable fallback. |
| 19 | Complete simulated transfer | Submit once and compare result and balance with the reviewed debit. |
| 20 | Understand the outcome | Interpret success, failure and an interrupted network result; reconcile before restarting. |
| 21 | Review transaction history | Find the ledger entry and its accessible receipt. |
| 22 | Recover from error | Deny mic, reconnect after a network drop, and try a valid recovery email on the same device. |
| 23 | Change preferences | Switch contrast and font scale; repeat the prior navigation, checking retained state. |
| 24 | Switch language | Use equivalent English and Pidgin commands and record recognition, phrasing and audible pronunciation. |
| 25 | Get help | Get contextual guidance from a banking screen and return to the same task. |
| 26 | NairaTrust | Enter the fictional host, check a simulated balance, handle an unsupported feature and exit. |

For every row record participant ID, pass/partial/fail, sighted assistance required, visual information required, whether TalkBack was sufficient, spoken guidance comprehension, error recovery, successful completion, count of unnecessary interactions, observed usability problems and build evidence. Repeat core flows with TalkBack off, large fonts, low vision, light/dark, airplane mode, microphone denied and backgrounded mid-session. Stop if a participant is about to reveal private data. [Android accessibility testing guidance](https://developer.android.com/guide/topics/ui/accessibility/testing)
