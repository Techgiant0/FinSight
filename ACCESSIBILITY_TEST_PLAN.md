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
