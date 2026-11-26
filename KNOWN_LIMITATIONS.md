# Known Limitations & Future Roadmap

## Current Prototype Limitations
1. **Simulated Financial Infrastructure:** No live CBN/NIBSS/bank rails; all balances, NUBAN lookups, airtime, data, and electricity tokens are simulated.
2. **Stock Expo Go vs. Native STT:** `expo-speech-recognition` requires an Android Dev Build (`expo run:android` or EAS Preview APK) for on-device `SpeechRecognizer`. In stock Expo Go, the assistant provides full text input, quick voice-sample chips, and optional cloud audio fallback (`stt-transcribe`).
3. **Local Android Build Environment:** JDK 17, Android Studio/SDK, Docker, and Supabase CLI are not yet installed on this Windows machine (setup steps provided in [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md)).
4. **Live Supabase & Gemini Execution:** Migrations, RLS policies, and Edge Functions are implemented and ready, awaiting user's free-tier Supabase project & Gemini API key.
5. **Human Accessibility Testing:** Formal usability testing with blind and low-vision Nigerian participants and physical Android TalkBack verification remain required before production launch.
6. **Languages:** Nigerian English and Nigerian Pidgin are implemented and tested; Yoruba, Hausa, and Igbo have architecture slots in `LANGUAGE_REGISTRY` but are marked `supportedInPrototype: false` until tested.

## Future Roadmap
- Deploy live Supabase project + Gemini 2.5 Flash Edge Function.
- Generate Android APK via EAS Cloud Build or local Android SDK + run full TalkBack & Maestro E2E suite on physical Android hardware.
- Conduct usability sessions with blind/low-vision users in Nigeria.
- Expand NLU & TTS datasets for Yoruba, Hausa, and Igbo.

