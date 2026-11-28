# Native Android readiness

FinSight uses Expo SDK 58, React Native 0.88, `ng.finsight.mobile`, and the `finsight` scheme. The native dependency list now includes the SDK-matched `expo-dev-client`. Configuration includes speech recognition, SecureStore, local authentication and microphone permissions.

| Check | Evidence |
|---|---|
| Expo config | Public config and plugin introspection commands executed. |
| Expo Doctor | See the independently rerun results in [REGRESSION_TEST_REPORT.md](REGRESSION_TEST_REPORT.md). |
| Android JavaScript/Hermes export | See the recorded export result in [REGRESSION_TEST_REPORT.md](REGRESSION_TEST_REPORT.md). |
| APK build and install | Pending. The audit host had no Java/ADB or Android SDK path available, and no signed EAS build was started. |
| Stock Expo Go | Optional native module guard covered by tests. Try typed and sample commands in Expo Go. Real STT belongs in the app's native build. |
| Recovery callback | Allowlist `finsight://auth/reset-password` in the Supabase development project and verify the same-device email link and PKCE exchange. |
| Native microphone, TalkBack and biometrics | Pending physical device evidence. |

## APK procedure

1. From `apps/mobile`, run `npx eas-cli login` and `npx eas-cli whoami`. Link the intended Expo project with `npx eas-cli init` if it has no project ID. Select the intended Expo account and check its available build quota before starting a remote build.
2. Run `npx eas-cli build --profile development --platform android`. EAS may prompt for Android signing credentials. On the Android phone, open the resulting EAS build link, download the APK, and install it. Follow Android's install prompt if it asks whether this source can install apps.
3. From `apps/mobile`, run `npx expo start --dev-client`. Put the PC and phone on the same Wi-Fi, open the installed FinSight development client, and scan Metro's QR code from the device. Use the cloud Supabase project only after rollout verification. Choose the local demo in FinSight to test Android speech and transfers independently of cloud rollout.
4. Grant microphone permission from the assistant. Ask for a balance, then say “Abeg send two thousand give David” and choose a beneficiary. Try a follow-up with auto-listen enabled and TalkBack off. Repeat the journey with TalkBack on using an explicit microphone action for each follow-up. Check the spoken recipient, amount, fee and total, enter the fictional transaction PIN with the keypad, and verify the result and receipt. Use the English and Pidgin settings and note what Android actually recognizes and pronounces.
5. Record the build ID, commit, Android version, TalkBack version, installed voice and speech engine. For a standalone competition APK without a Metro connection, use `npx eas-cli build --profile preview --platform android` after testing the development build.

A local Android build is another option once Android SDK, a compatible JDK, ADB and an authorized device/emulator are available. The repository contains no committed generated Android project. [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/) ? [Expo APK builds](https://docs.expo.dev/build-reference/apk/)
