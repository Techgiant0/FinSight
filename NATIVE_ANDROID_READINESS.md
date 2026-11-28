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

From `apps/mobile`, authenticate an authorized Expo account with `npx eas-cli login` and verify that the intended project is linked. Use `npx eas-cli build --profile development --platform android` for the development APK, then run `npx expo start --dev-client`. Use `npx eas-cli build --profile preview --platform android` for the standalone competition APK. Confirm available build quota and any credential prompts before the first remote build. Install via the build artifact or ADB and record the build ID, commit, Android version, TalkBack version, installed voice and speech engine.

A local Android build is another option once Android SDK, a compatible JDK, ADB and an authorized device/emulator are available. The repository contains no committed generated Android project. [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/) ? [Expo APK builds](https://docs.expo.dev/build-reference/apk/)
