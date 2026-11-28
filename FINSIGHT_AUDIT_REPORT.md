# FinSight audit

Baseline `3aeb3ac`, branch `finsight-audit`, 28 November 2026. Worktree was clean when the audit began. The independent baseline was 8 workspace checks and 32 automated tests. The security test uses the local simulator, so its pass does not establish hosted Supabase or Edge Function behavior.

## Initial findings before remediation

| ID | Severity | Evidence and impact | Verification |
|---|---|---|---|
| SEC-01 | Critical | `pin-setup` allows an existing credential to be replaced without checking the current PIN. An authenticated session alone crosses the transaction authorization boundary. | Verify creation and authenticated rotation separately, including missing proof and concurrent changes. |
| SEC-02 | High | `transfer-execute` updates failed PIN attempts from stale reads. Concurrent requests can lose failures. `pin-setup` has no shared lockout for current-PIN checks. | Check lockout serialization with concurrent requests in a disposable environment. |
| SEC-03 | High | `prepare_confirmed_transfer` persists client-supplied fee and snapshot hash. Backend fees and the confirmation token should come from the server. | Compare server preview to execution, including fee and snapshot rejection. |
| SEC-04 | High | Migration 004 grants profile-wide writes while `demo-reset` trusts the server-owned `is_demo` flag. Function grants in earlier migrations do not consistently revoke explicit API-role grants. Effective hosted grants require independent evidence. | Inspect effective role ACLs and exercise authorized profile and reset behavior on disposable Supabase. |
| SEC-05 | High | `FinSightSDK` passes recent banking replies and utterances into the LLM; the Edge Function only removes limited numeric patterns. `stt-transcribe` sends raw audio to Gemini. | Inspect the data boundary and test sensitive input filtering with fictional fixtures. |
| BANK-01 | High | The SQL replay lookup runs before validating the confirmation session and before taking locks. The mobile adapter can construct a successful receipt with fabricated zero principal when the transaction record is unavailable. | Check same-session retry, mismatched-session retry, and missing transaction reads. |
| A11Y-01 | Critical | Independent first-launch through transfer with TalkBack has no physical or participant evidence. A successful component test or bundle cannot establish the primary user journey. | Run the nonvisual device protocol with blind and low-vision Nigerian participants. |
| A11Y-02 | High | Native speech, automatic follow-up, privacy on backgrounding, and coordination with TalkBack remain unverified on Android. Several tests use stub speech providers. | Observe microphone lifecycle, speech overlap, and fallback on an installed APK and Expo Go. |
| APP-01 | High | Password recovery lacks a configured in-app redirect/exchange. Supabase URL detection is disabled; editable password screen does not prove a recovery link reached the current process. | Complete a new account and same-device recovery with a fictional inbox and installed APK. |
| AND-01 | High | EAS development profile requests a development client, but the app manifest has no `expo-dev-client` dependency. No Java/ADB or Android project was found at audit start. | Verify locked dependency, build APK, then install and exercise native modules. |
| FEAT-01 | Medium | The feature matrix groups locally simulated, cloud-backed, and partially implemented features under the same historical verified status. | Compare routes, actual adapter methods, and independently observed evidence. |

The assessment concerns simulated Nigerian banking. The cloud and physical launch gates remain open.


## Additional findings

| ID | Severity | Evidence and user impact | Status and verification |
|---|---|---|---|
| APP-02 | High | `apps/mobile/app/_layout.tsx` lacked financial route guards, and cloud sign-out changed adapters without clearing the signed-in application state. | Guards and cloud cache cleanup implemented. Test cold-start deep links, session restore, and logout on Android. |
| A11Y-03 | High | SDK financial replies and repeats did not consistently honor spoken privacy, and credential views included assistant controls. | Core reply privacy fixed for covered categories and the controls were removed from credential screens. Sweep screen-specific speech on Android. |
| A11Y-04 | Medium | `useScreenContext` registers context through effects on selected fields, leaving focus restoration and off-screen registration dependent on navigator behavior. | Open. Walk the focus sequence on-device and fix stale or duplicate announcements. |
| FEAT-02 | Medium | Cloud bill screens passed a local account identifier; cloud receive showed a local credit operation and could display a static account number. | Use the active account for bills and limit simulated incoming credit to explicit local mode. Verify each route against its intended adapter. |
| FEAT-03 | Medium | SDK history parsed date selectors and then discarded them, making today's or yesterday's requests return recent history for other dates. | Apply Lagos date windows in the SDK and date predicates in both primary adapters. Verify supported and unsupported phrases. |
| FEAT-04 | Medium | Cloud statement adapter uses the last 50 transactions and a fixed opening amount; the UI labels every statement November 2026. | Open. Design a reconciled statement range, pagination, and accessible zero-activity behavior. |
| SEC-06 | Medium | Source cannot attest to Gemini key revocation. The dependency install reported 22 moderate advisories. | Open. Verify revocation in the owner console and triage compatible patch releases. |
| SDK-01 | Low | Root package advertises a partner workspace that does not exist. NairaTrust runs as an embedded route. | Document the actual route and scope of the SDK demonstration. Validate an independent host separately. |

**Total: 19 findings.** Two critical, ten high, six medium and one low. The critical technical finding has a local fix. The critical accessibility acceptance gate remains open. See the [fix log](AUDIT_FIX_LOG.md) for verification coverage and the [remaining blockers](REMAINING_BLOCKERS.md) for the deployment and participant gates.

There are 39 tracked mobile route and layout source files, including two layouts, for 37 route screens. The earlier 42 count describes generated output and is not a source-screen count. The repository has eight TypeScript workspaces. It had five baseline migrations and five Edge entry points. The sixth migration is local to the audit branch. Supabase Auth settings responded over HTTPS; this audit did not independently establish which migration, function revision or Gemini credential is deployed.

The main user journey and platform checks are tracked in [Accessibility audit](ACCESSIBILITY_AUDIT_REPORT.md), [feature completeness](FEATURE_COMPLETENESS_REPORT.md), [security audit](SECURITY_AUDIT_REPORT.md), [regression evidence](REGRESSION_TEST_REPORT.md), [native Android readiness](NATIVE_ANDROID_READINESS.md) and [competition readiness](COMPETITION_READINESS_CHECKLIST.md).
