# Remaining blockers

| Blocker | Needed to close |
|---|---|
| Independent use by blind and low-vision participants | Install a native APK and follow the 26-journey protocol with actual Nigerian participants. Record observed outcomes and fix journey-stopping issues. |
| Native build and installed speech stack | Use an authorized Expo project or provision a local Android SDK/JDK. Install the resulting APK and test launch, permission, microphone, TTS, biometric fallback, and recovery deep links. |
| Hosted banking rollout | Authorize a disposable Supabase project or staging deployment. Apply migration 006 and redeploy revised functions with the matching client. Use two fictional accounts, mailboxes, and non-destructive test cases. |
| Gemini key and production controls | Confirm the previously disclosed key was revoked and configure the replacement securely. Verify project-specific candidate availability, daily quotas and latency with public topics. Establish distributed request limits if it becomes a release feature. |
| Onboarding and account recovery | Configure the signup OTP email template and the native recovery redirect. Confirm mail accessibility, expiry, retry, PIN setup and sign-in on the same device. |
| Demo reliability | Verify preview APK in airplane mode, rehearse the full transfer flow with backup text and sample commands, and preserve a separate fictional cloud account if the hosted gates pass. |
| Cloud feature scope | Cloud statements, savings and notification parity, pay-bill uncertain-retry UX, and broad historical spending queries need implementation work. Keep those paths outside the essential competition sequence. |
| SDK handoff | Install the SDK in a separate sample host or bank sandbox and verify independent providers, theme ownership and full host authorization. Correct the stale partner workspace command before exposing this as an external integration. |
| Dependency security | Review the 22 moderate npm advisories by reachability and available compatible patch releases. |

## Release candidate and hosted approval

The original audit commit is already on `master`. The follow-up release branch carries the in-progress signup fixes plus session isolation, recovery session validation, and microphone lifecycle fixes. Hosted migration history and the read-only migration preview showed only `202611280006_audit_hardening.sql` pending on the FinSight project. All five older Edge Functions are still active there.

After explicit approval for the named project, apply migration 006 and deploy `pin-setup`, `transfer-execute`, `demo-reset`, `stt-transcribe`, and `gemini-assistant` in the same maintenance window. Old clients require an update for new cloud transfer confirmations. Use a separate authorized staging target when available. Verify provisioning and sign-in, PIN setup and rotation, a small simulated transfer from a reviewed snapshot, the same-operation retry and ledger reconciliation with fictional accounts. Verify Gemini using a public topic after confirming the previously shared key was revoked. Keep Auth-template and recovery redirect edits scoped to those settings. [Supabase deployment workflow](https://supabase.com/docs/guides/local-development/cli-workflows)

The Android host still lacks a local SDK and an authenticated EAS session. The first signed development build, microphone and TalkBack tests, and participant testing remain open. See [Native Android readiness](NATIVE_ANDROID_READINESS.md).
