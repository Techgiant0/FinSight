# FinSight Accessibility Architecture

## 1. Accessibility-First Core Principle
FinSight is architected so a blind, low-vision, or first-time assistive-tech user can independently open the application, configure interaction preferences before sign-up, authenticate securely without visual barriers or speaking secrets aloud, understand every screen, and complete simulated transfers. Visual sophistication (`Tidal Ledger` Human & Ocean Rhythm) coexists cleanly with voice-first and low-vision experiences through strict separation between core accessibility intelligence and host UI layers.

## 2. Layered SDK & Application Architecture

```
+-------------------------------------------------------------------+
| Host Banking UI (FinSight Mobile App OR Third-Party Partner App)  |
| - Welcome / First-Launch Card (<FirstLaunchAccessibilityCard>)    |
| - Guided Onboarding / Auth / Dashboard (3 Interaction Modes)      |
| - Persistent Assistant Dock (<PersistentAssistantBar>)            |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| @finsight/accessibility-react-native (RN Provider & Components)   |
| - FinSightProvider (TalkBack listener, preferences, SDK wiring)   |
| - useScreenContext (title, summary, actions, nextStepHint, error) |
| - Adaptive RN Providers: ExpoTTS, Safe Optional Native STT,       |
|   ExpoHaptics, EdgeFunctionLLMProvider                            |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| @finsight/accessibility-core (Bank- & UI-Agnostic Brain)          |
| - FinSightSDK (capability-aware intent orchestration)             |
| - AccessibleOnboardingEngine (step-by-step spoken/typed onboarding)|
| - NewBeneficiaryDraft (multi-turn NUBAN + bank parsing)           |
| - Speech-before-listening & Barging-in control                    |
+---------------------------------+---------------------------------+
        |                                       |
        v                                       v
+---------------------------+     +---------------------------------+
| @finsight/voice-engine    |     | @finsight/banking-contracts     |
| - 9-state Voice State     |     | - BankingAdapter interface      |
| - Nigerian English &      |     | - BankingCapabilities flags     |
|   Pidgin NLU              |     | - Immutable SnapshotHash &      |
| - AnnouncementCoordinator |     |   10-state transfer lifecycle   |
+---------------------------+     +---------------------------------+
```

## 3. Adaptive Mode System (`InteractionMode`)
Every screen honours `AccessibilityPreferences.interactionMode` stored in Zustand & SDK preferences:
1. **`voice_first`:** Prioritises conversational command decks (`"Hear balance & guidance"`, `"Start voice transfer"`, `"Open full voice assistant"`), enables `spokenGuidanceEnabled` + `autoContinueListening`, expands `<PersistentAssistantBar>` controls, and hides purely decorative background artwork.
2. **`low_vision`:** Enables `highContrast` palette (`2px` borders, unambiguous foreground/background contrast), `fontScale = 1.2`, solid uncluttered balance containers (disabling overlapping wave artwork), full-width single-column primary buttons, and explicit text labels alongside icons.
3. **`standard`:** Preserves the complete **Tidal Ledger** visual aesthetic (`Human Rhythm` `#FBF7EF`/`#073B3A`/`#F4B183` and `Ocean Rhythm` `#121A1E`/`#6CDED1`, `DM Sans` UI typography, `Atkinson Hyperlegible` tabular financial figures) while keeping the persistent accessible assistant bar docked for on-demand assistance.

## 4. Safe Native Speech Architecture (Expo Go vs. Android Dev Build / APK)
- Root crash fixed in [`rnProviders.ts`](packages/accessibility-react-native/src/rnProviders.ts): `probeOptionalNativeSpeechModule()` inspects `expo-modules-core`'s `requireOptionalNativeModule('ExpoSpeechRecognition')` **before** importing `expo-speech-recognition` on native Android/iOS.
- Inside stock **Expo Go** (where `ExpoSpeechRecognition` native binary is absent), `isNativeSpeechAvailable` evaluates safely to `false` without throwing. The assistant, onboarding, and persistent bar automatically unlock typed input, simulated phrase shortcuts, and clear messaging explaining how to enable live native mic input via an Android Dev Build (`npx expo run:android` or EAS `development` / `preview` APK).
- Inside an **Android Development Build or APK**, native `ExpoSpeechRecognition` activates seamlessly for real hardware microphone capture.

## 5. TalkBack & Focus Order Rules
- **Docked After Content:** `<PersistentAssistantBar>` is deliberately mounted *after* screen content and scroll containers in both `ScreenShell` and all bottom-tab screens so Android TalkBack naturally reads `Toolbar -> Heading -> Primary Content -> Footer -> Assistant Bar` instead of trapping users on a header microphone pill.
- **No Unsolicited Speech Collisions:** When `AccessibilityInfo.isScreenReaderEnabled()` is active, FinSight avoids auto-speaking overlapping orientation prompts on top of TalkBack and relies on `accessibilityRole`, `accessibilityLabel`, `accessibilityHint`, `accessibilityState`, and `accessibilityLiveRegion`.
- **Speech-before-Listening Lock:** `FinSightSDK.startVoiceListening` stops any active TTS (`stopSpeaking()`) and waits `180ms` before activating `STTProvider.startListening()` so hardware speakers do not feed assistant speech back into the microphone.

## 6. AI & Security Boundary
- Language models (`EdgeFunctionLLMProvider` -> Supabase `gemini-assistant`) and the deterministic NLU **never** execute transactions or access PostgreSQL directly.
- Every transfer prepared by voice or UI must pass through `BankingAdapter.prepareTransfer` -> immutable `snapshotHash` review -> explicit on-screen masked PIN (`1234` in demo) or biometric authorisation -> atomic `BankingAdapter.executeTransfer`.
- Sensitive inputs (`password`, `PIN`, `OTP`) are always entered via masked/keypad controls (`secureTextEntry`) and never requested via voice.
