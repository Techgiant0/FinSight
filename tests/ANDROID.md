# Android journeys

Run **Android journeys** from GitHub Actions or push mobile, shared, Supabase or test changes to master. The workflow builds from that commit. Its emulator APK is only for CI. Do not distribute it.

- **checks** runs workspace type checks and tests, acceptance, integration, security and a fresh PostgreSQL ledger test.
- **build** uses an x86_64 release bundle. The runner temporarily changes the API allowlist and Android networking for its own loopback endpoint. The shipped app keeps its HTTPS requirement.
- **emulator** uses Android 14, the accessibility tree and UI bounds. It starts a separate local Supabase stack with empty storage and the same CLI development key. No hosted project, external email, real payment or repository secret is required. A local inbox supplies the verification code. Two fictional accounts exercise the transfer path. SQL independently checks balances, transaction records, ledger rows and the incoming notice.
- The android-screens artifact contains only staged test screens. Avoid collecting UI dumps, credentials or raw logs from a personal device. If a selector fails, compare the visible labels with the intended interaction mode before changing assertions.

These tests do not run TalkBack, record human speech or measure navigation by blind users. Use the [device checklist](../ANDROID_MANUAL_TEST_CHECKLIST.md) for those checks. On a physical phone, use a test account and never speak or share credentials.
