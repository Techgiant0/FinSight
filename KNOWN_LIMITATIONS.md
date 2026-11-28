# Known Limitations & Future Roadmap

## Current Prototype Limitations
1. **Simulated Financial Infrastructure:** No live CBN/NIBSS/bank rails; balances, NUBAN lookups, airtime, data, and DISCO electricity tokens are simulated deterministically.
2. **Stock Expo Go vs. Android Dev Build Microphone:** Stock Expo Go does not compile the native `ExpoSpeechRecognition` binary. FinSight now detects this cleanly without crashing and defaults to typed commands + clearly labelled simulated phrase shortcuts; live device microphone capture requires building the Android Development Build or APK via `apps/mobile/eas.json` (`eas build --profile development --platform android`).
3. **Post-Overhaul Visual & Physical Accessibility Gaps:**
   - Chrome DevTools visual QA of the post-overhaul Welcome, Guided Register, Voice-First Home, and Low-Vision Home timed out waiting for Chrome's `"Allow remote debugging?"` prompt.
   - Physical Android Expo Go confirmation, TalkBack gesture walkthrough, and blind/low-vision participant usability testing have not yet been executed (tracked in [ACCESSIBILITY_TEST_PLAN.md](ACCESSIBILITY_TEST_PLAN.md)).
4. **Local Android Build Toolchain:** Java JDK 17, Android Studio/SDK, ADB, Docker, and Supabase CLI are not installed locally on the Windows machine (cloud EAS build configuration is ready in `apps/mobile/eas.json`, and local setup steps remain in [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md)).
5. **Live Supabase & Gemini Credentials:** Migrations, RLS policies, and Edge Functions are code-complete and awaiting user's free-tier Supabase project & Gemini API key.
6. **Languages:** Nigerian English (`en-NG`) and Nigerian Pidgin (`pcm-NG`) are implemented and tested; Yoruba (`yo-NG`), Hausa (`ha-NG`), and Igbo (`ig-NG`) remain disabled (`supportedInPrototype: false`) pending native speaker NLU/TTS validation.

## Next Immediate Milestones
1. Verify crash-free launch & first-launch accessibility in Android Expo Go on your phone.
2. Build `eas build --profile development --platform android` to test live Android `SpeechRecognizer` + TalkBack across all user journeys (`ACCESSIBILITY_TEST_PLAN.md` Tier 4).
3. Deploy Supabase schema + `gemini-assistant` Edge Function and conduct blind/low-vision Nigerian participant usability evaluation (Tier 5).
