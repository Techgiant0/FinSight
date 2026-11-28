# FinSight Beginner-Friendly Development & Android Setup Guide

## 1. Prerequisites Checked on This Machine
- **Node.js:** `v24.13.1` (Expo SDK 58 officially supports `22.13+` and `24.3+`)
- **npm:** `11.15.0`
- **Git:** `2.53.0`
- **Not yet installed locally:** Java JDK 17, Android Studio / Android SDK / ADB, Docker, Supabase CLI.

## 2. Installing a Local Android Development Environment (Windows)
1. **Install JDK 17 (Temurin):**
   `winget install EclipseAdoptium.Temurin.17.JDK`
2. **Install Android Studio:**
   `winget install Google.AndroidStudio`
   Open Android Studio -> *More Actions -> SDK Manager* -> install **Android 15 (API 35) SDK**, **Android SDK Platform-Tools**, and **Android Emulator**.
3. **Set Windows Environment Variables** (User Environment Variables):
   - `ANDROID_HOME` = `%LOCALAPPDATA%\Android\Sdk`
   - Add to `Path`: `%LOCALAPPDATA%\Android\Sdk\platform-tools` and `%LOCALAPPDATA%\Android\Sdk\emulator`
4. **Verify ADB & Emulator:**
   Restart PowerShell and run `adb version` and `emulator -list-avds`.
5. **Run Development Build Locally (needed for native on-device STT):**
   ```bash
   cd apps/mobile
   npx expo prebuild --platform android
   npx expo run:android
   ```
   *(Or for quick UI preview without native STT, run `npm run mobile` and scan with Expo Go on a physical Android device.)*

## 3. Cloud Android Dev Build & APK Alternative (EAS Free Tier)
To test **live native Android Speech Recognition (`expo-speech-recognition`) and full TalkBack audio** without installing Android Studio locally:
1. Install EAS CLI & sign in to a free Expo account:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Build an **Android Development Build APK** (includes `ExpoSpeechRecognition` native binary + Dev Client for connecting to your local Expo Metro server):
   ```bash
   cd apps/mobile
   eas build --profile development --platform android
   ```
3. Or build a standalone installable preview APK:
   ```bash
   cd apps/mobile
   eas build --profile preview --platform android
   ```
   > **Note on Stock Expo Go:** Opening FinSight in stock **Expo Go** is safe and will NOT crash (it uses `requireOptionalNativeModule` to detect missing native speech binaries cleanly). In Expo Go, voice interaction falls back gracefully to typed commands and clearly labelled sample phrase shortcuts.

## 4. Obtaining & Wiring Live Supabase + Gemini Credentials (Free Tier)
1. **Supabase:** Create a free project at https://supabase.com -> copy **Project URL** and **anon public key** into `apps/mobile/.env`:
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   ```
2. **Apply Database Migrations:** Install Supabase CLI (`winget install Supabase.CLI`) and run:
   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
3. **Google Gemini API Key:** Create a free API key at https://aistudio.google.com/apikey.
   > **Privacy Note:** Google's free AI Studio tier may use prompts for product improvement outside EEA/UK. Never send real customer PII, passwords, or PINs; FinSight's `gemini-assistant` Edge Function automatically redacts sensitive patterns and only accepts synthetic demo data.
4. **Set Server-Only Secrets on Supabase (NEVER in mobile `.env`):**
   ```bash
   supabase secrets set GEMINI_API_KEY=your-gemini-key PIN_PEPPER=random-secret-hex
   supabase functions deploy gemini-assistant transfer-execute demo-reset stt-transcribe
   ```

## 5. Common Errors & Troubleshooting
- **Signup sent a link to localhost instead of a code:** In the hosted Supabase project, open **Authentication → Email Templates → Confirm sign up**. Set the subject to `Your FinSight verification code` and paste [the confirmation template](supabase/templates/confirm-signup.html) into the HTML body. Save it with email confirmation enabled. On FinSight's verification screen, choose **Resend verification code** and use the newest email. If the earlier link already confirmed the address, sign in using the same account. The local Supabase stack reads this template from `supabase/config.toml`. Hosted projects require the template to be saved separately. [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates)
- **Metro cannot find workspace package:** Run `npm install` from the repo root (`c:\Users\User\Desktop\Finsight`), not inside `apps/mobile`.
- **Native speech recognition says unavailable in Expo Go:** Stock Expo Go does not include `expo-speech-recognition`. Use the built-in text composer or quick voice chips in Expo Go, or build an Android Dev Build (`expo run:android` / EAS preview APK) for full on-device Android `SpeechRecognizer`.
- **Node version errors:** Ensure Node is `>= 22.13.0` or `>= 24.3.0`.

