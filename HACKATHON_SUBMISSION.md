# FinSight — Hackathon Submission Package

## Project Name
FinSight

## Tagline
Banking beyond sight.

## Short Description
An AI-powered accessible banking prototype and bank-agnostic TypeScript Accessibility SDK designed primarily for blind and low-vision Nigerians, supporting Nigerian English, Nigerian Pidgin, TalkBack navigation, and an atomic double-entry simulated banking ledger.

## Full Description
Blind and low-vision Nigerians often face mobile banking interfaces built exclusively around rapid visual scanning—unlabeled icons, multi-step screen jumps, silent validation errors, and unreadable financial breakdowns that force users to ask others for help and expose sensitive credentials.

FinSight reimagines mobile banking as an accessibility-first, conversational experience grounded in strict financial safety:
1. **Accessibility First & Conversational Onboarding:** Automatically detects Android TalkBack on first launch, allows accessibility mode and language choices before account creation, and supports voice-guided onboarding with explicit readback confirmation while strictly pausing microphone capture on masked password and PIN screens.
2. **Nigerian English & Nigerian Pidgin Fluency:** Deterministic local financial NLU plus a Gemini-assisted educational/STT cloud boundary handle local expressions (*"How much remain for my account?"*, *"Abeg send five K give David"*, *"No be five thousand, na two thousand"*) paired with a Nigerian pronunciation dictionary (`MTN` -> `M T N`, `GTBank` -> `G T Bank`, spaced 10-digit NUBANs).
3. **Simulated Banking & Peer-to-Peer Transfers:** Independently registered users receive a unique 10-digit simulated FinSight NUBAN and `₦128,450.00` opening balance backed by PostgreSQL `BIGINT` kobo double-entry accounting, canonical lock ordering, single-use SHA-256 confirmation snapshots, PBKDF2 PIN verification, rate-limited recipient lookup, and live notifications.
4. **Bank-Agnostic SDK:** Reusable core accessibility and voice orchestration packages stay cleanly decoupled from Supabase and Gemini, demonstrated alongside a second mock institution (`NairaTrust MFB`).

## Technology Stack
- **Mobile:** React Native `0.88`, Expo SDK `58`, Expo Router, TypeScript, TanStack Query, Zustand, Expo SecureStore, `expo-speech-recognition`, `expo-audio`, `expo-speech`, `expo-haptics`, `expo-local-authentication`
- **Website (`apps/website`):** React `19`, Vite `6`, TypeScript, Accessible Semantic HTML/CSS
- **Backend & Ledger:** Supabase Auth, PostgreSQL (`BIGINT` kobo double-entry ledger, RLS, `SECURITY DEFINER` RPCs), Supabase Edge Functions (Deno)
- **AI / Voice:** Google Gemini (server-side only via Edge Functions), on-device native SpeechRecognition, `expo-audio` + `stt-transcribe` fallback, Android TTS (`expo-speech`)
- **Verification:** Node `--test`, Jest + `@testing-library/react-native`, PostgreSQL audit tests

## Links
- **Primary Project Link (Public Website):** https://finsight-five-gilt.vercel.app
- **Source Code Link (GitHub):** https://github.com/Techgiant0/FinSight
- **Release Page:** https://github.com/Techgiant0/FinSight/releases/tag/v1.0.0
- **Android APK Download:** https://github.com/Techgiant0/FinSight/releases/download/v1.0.0/FinSight-v1.0.0-android.apk (`FinSight-v1.0.0-android.apk`, `102.6 MB` / `107,611,963 bytes`, SHA-256 `41e2b8c38bc7162d69a8b2600b7622ae67282822430298ab810cac5bc694a58e`)
- **Demo Video:** *(No demonstration video provided yet)*

## Testing Instructions
1. Download and install `FinSight-v1.0.0-android.apk` on one or two Android phones (`Android 7.0+ / API 24+`).
2. Explore immediately via **Explore demo (₦128,450.00)** (Demo PIN: `1234`), or create two fresh cloud accounts via **Start voice-guided setup** / standard registration.
3. On two phones, copy or ask FinSight *"Read my account number"*, select **FinSight (Free · ₦0.00 fee)** as recipient bank, send `₦5,000.00` using your 4-digit PIN, and confirm sender drops from `₦128,450.00` to `₦123,450.00` while recipient rises to `₦133,450.00`, along with transaction history and notifications on both devices.

## Project Status and Limitations
- **Completed & Verified:** Workspace typechecks, unit/component/acceptance/integration/security tests, live two-user cloud `₦5,000` transfer & double-entry reconciliation, website accessibility build.
- **Simulated Only:** All money, banks, accounts, and transactions are simulated; no real money or commercial banks are connected.
- **Pending Physical Verification:** On-device testing of the freshly compiled v1.0.0 standalone APK, native Android `ExpoSpeechRecognition` mic loop, and TalkBack testing with blind/low-vision users. Accent authenticity depends on installed Google Speech Services `en-NG` voice data; Yoruba, Hausa, and Igbo remain disabled pending complete end-to-end pipeline verification.

## Team Information
*(To be completed with actual team member names, roles, and competition details by the user.)*
