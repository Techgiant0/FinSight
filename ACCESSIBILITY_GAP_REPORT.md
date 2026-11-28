# FinSight Accessibility Gap Report

**Date:** 2026-11-28  
**Trigger:** Physical Android testing via Expo Go revealed that FinSight behaves like a conventional sighted banking app with an assistant button attached, plus a native module runtime crash (`Cannot find native module 'ExpoSpeechRecognition'`).

---

## 1. Persona-by-Persona Evaluation

1. **Completely Blind User (Independent End-to-End Task Completion):**
   - **Critical Failure:** On first launch ([welcome.tsx](file:///c:/Users/User/Desktop/Finsight/apps/mobile/app/welcome.tsx)), there is no immediate spoken/screen-reader introduction explaining what FinSight is, how to interact, or how to choose Voice-First mode before registering.
   - **Critical Failure:** Registration ([register.tsx](file:///c:/Users/User/Desktop/Finsight/apps/mobile/app/auth/register.tsx)), Login ([login.tsx](file:///c:/Users/User/Desktop/Finsight/apps/mobile/app/auth/login.tsx)), Verification ([verify.tsx](file:///c:/Users/User/Desktop/Finsight/apps/mobile/app/auth/verify.tsx)), and PIN setup ([pin-setup.tsx](file:///c:/Users/User/Desktop/Finsight/apps/mobile/app/auth/pin-setup.tsx)) hide the assistant (`showAssistantChip={false}`) and force blind users to navigate conventional text inputs manually.
   - **High Failure:** On Home ([index.tsx](file:///c:/Users/User/Desktop/Finsight/apps/mobile/app/(tabs)/index.tsx)), the user must locate the `"Talk to FinSight"` button visually/by swiping; other screens only have a tiny top-right microphone icon with no persistent, predictable assistant bar or bottom-pinned dock.
   - **High Failure:** Pressing the mic in Expo Go crashes/throws `Cannot find native module 'ExpoSpeechRecognition'` inside [rnProviders.ts](file:///c:/Users/User/Desktop/Finsight/packages/accessibility-react-native/src/rnProviders.ts).
   - **High Failure:** Voice conversations are single-shot — after FinSight asks a follow-up question (e.g., *"Which David?"* or *"How much?"*), the user must manually find and tap `"Push to talk"` again instead of continuing in a guided multi-turn session.
   - **High Failure:** New-beneficiary transfers (entering an account number + selecting a bank) are NOT playable conversationally end-to-end; saying a name not in beneficiaries opens `/transfer/banks` visually.

2. **User with Low Vision:**
   - **High Gap:** Switching `interactionMode` to `low_vision` in [accessibility.tsx](file:///c:/Users/User/Desktop/Finsight/apps/mobile/app/settings/accessibility.tsx) only boosts font sizes slightly via `getScaledFontSizes()`, without transforming interaction behavior: icon-only toolbar buttons (Notifications bell, Theme toggle, Top-right mic chip) lack clear text labels, quick-service tiles remain compact 4-column squares, and visual clutter on Dashboard/Insights stays identical to Standard mode.

3. **User Unfamiliar with Android TalkBack:**
   - **High Gap:** No onboarding guidance teaches *"Where am I?"*, *"What can I do here?"*, or *"What should I do next?"*, and screens do not adaptively offer a Voice-First guided surface with large, single-purpose sequential prompts.

4. **Experienced TalkBack User:**
   - **Medium Gap:** `ScreenShell` top-right mic icon appears *before* the screen heading (`<h1>`), breaking logical TalkBack reading order (users hear "Back -> Demo account -> Talk to FinSight" before hearing the screen title!).
   - **Medium Gap:** Automatic focus / live-region announcements are inconsistent across transitions, and there is no persistent footer/docked assistant entry with predictable focus placement across screens.

5. **Sighted User:**
   - **Low Risk (Preserve!):** Tidal Ledger (`Human Rhythm` / `Ocean Rhythm`) visual polish on Home, Review, PIN, and Success works well in Standard mode and must be preserved without clutter.

6. **User with Limited Digital Literacy:**
   - **High Gap:** Financial jargon (NUBAN, Ledger vs Available balance, Confirmation snapshot) and transfer errors lack plain-language `"What should I do next?"` guidance during active workflows.

7. **Nigerian User (Nigerian English & Nigerian Pidgin):**
   - **Medium Gap:** NLU in [nlu.ts](file:///c:/Users/User/Desktop/Finsight/packages/voice-engine/src/nlu.ts) misses natural Pidgin & Nigerian phrasings such as `"Abeg send two thousand give David"`, `"No be five thousand, na fifteen thousand"`, `"Wetin be my last transaction?"`, `"Abeg repeat wetin you talk"`, `"Did I receive money yesterday?"`, `"Who did I send money to last week?"`, `"How much have I saved?"`, `"Am I close to exceeding my budget?"`, `"What is my biggest expense?"`, `"Start again"`, and `"What should I do next?"`.

---

## 2. Severity Matrix & Affected Files

| ID | Severity | Issue | Affected Files | Proposed Solution |
|---|---|---|---|---|
| **G-01** | **P0 Critical** | `Cannot find native module 'ExpoSpeechRecognition'` error in Expo Go | `packages/accessibility-react-native/src/rnProviders.ts` | Probe `requireOptionalNativeModule('ExpoSpeechRecognition')` & `Constants.executionEnvironment` before requiring `expo-speech-recognition`; audit all native modules; add regression tests. |
| **G-02** | **P0 Critical** | No first-launch accessibility welcome, TalkBack detection, or mode choice before auth | `apps/mobile/app/welcome.tsx`, `apps/mobile/app/first-launch.tsx`, `packages/accessibility-core` | Add SDK `FirstLaunchGuide` + accessible First-Launch screen detecting TalkBack (`AccessibilityInfo.isScreenReaderEnabled()`), introducing FinSight calmly, letting users pick `Voice-First`, `Low-Vision`, or `Standard`, and toggle spoken guidance immediately. |
| **G-03** | **P0 Critical** | Registration, Login, Verification, Recovery, and PIN setup are visual-only & hide assistant | `apps/mobile/app/auth/*`, `packages/accessibility-core` | Build SDK `AccessibleOnboardingEngine` supporting step-by-step spoken/conversational guided onboarding for non-sensitive fields (Name -> Email) with voice/text review & correction + accessible secure inputs for Password/OTP/PIN + persistent assistant bar on every auth screen. |
| **G-04** | **P0 Critical** | Assistant is hidden or inconsistent across screens; not persistently discoverable | `packages/accessibility-react-native`, `apps/mobile/src/components/ScreenShell.tsx`, `(tabs)/_layout.tsx`, `app/*` | Add SDK `<PersistentAssistantBar>` docked predictably at the bottom of screens (above tab bar or footer), with clear TalkBack order (Screen Title -> Content -> Persistent Assistant Bar), audio + haptic cues, stop/cancel, and text fallback. |
| **G-05** | **P1 High** | Single-shot voice interaction forces repeated mic tapping; risk of TTS/mic overlap | `packages/voice-engine`, `packages/accessibility-core`, `apps/mobile/app/assistant.tsx` | Implement multi-turn `ConversationManager` with opt-in `autoContinueListening` after TTS ends (guarded by `isSpeaking` + TalkBack cooldown), clear chime/haptic cues, interruption, cancellation, and conversation timeout. |
| **G-06** | **P1 High** | 3 Interaction Modes only tweak font sizes/colors, not interaction behavior | `packages/design-system`, `packages/accessibility-react-native`, `apps/mobile/app/(tabs)/index.tsx`, `ScreenShell.tsx` | Make `Voice-First` render a streamlined conversational command-first layout with auto-announced screen guidance & prominent voice action; `Low-Vision` render high-contrast, large-control, single-column layout with explicit text labels on every icon; `Standard` preserve Tidal Ledger. |
| **G-07** | **P1 High** | Transfers to new beneficiaries (bank + 10-digit account) & conversational queries incomplete | `packages/voice-engine/src/nlu.ts`, `packages/accessibility-core/src/FinSightSDK.ts` | Support full conversational transfer steps (saved or new beneficiary -> bank selection -> 10-digit NUBAN -> name verification -> amount/correction -> fee review -> explicit confirm -> host auth -> receipt/balance follow-up), plus all Section 12 & 18 queries. |
| **G-08** | **P1 High** | Partner demo (`NairaTrust`) did not showcase persistent SDK bar, first-launch, or multi-turn voice | `apps/mobile/app/partner-demo.tsx` | Refactor `NairaTrust` to mount the SDK's `<PersistentAssistantBar>` and host-controlled auth/capabilities cleanly without any FinSight branding. |
| **G-09** | **P2 Medium** | Missing `eas.json` / native Android Dev Build profile for testing `expo-speech-recognition` | `apps/mobile/eas.json`, `DEVELOPMENT_GUIDE.md` | Add `eas.json` (`development` APK with dev client + `preview` standalone APK) and step-by-step build instructions. |
