# Feature verification matrix

[FinSight review #1](https://github.com/Techgiant0/FinSight/pull/1) · 27 December 2026

**Verified locally** means the named path was exercised. **Partial** means a boundary, environment or feature is missing. **Source only** means the implementation was traced without completing the journey. **Missing** means no working implementation was identified. Every amount and financial action is simulated. Browser results refer to a local Expo web export. Only staging and participant testing can establish end-to-end readiness.

## Entry and account lifecycle

| Capability | Status | Evidence and limitation |
| --- | --- | --- |
| Welcome and preferences before sign-in | Verified locally | Browser found entry actions, switched modes and re-entered the demo. React Native tests found no persistent footer. Actual TalkBack order pending. |
| Manual signup | Partial | Blank name and email, validation, review, change controls, masked password and mismatch tested. Offline preview identifies itself. A real address was never submitted. |
| Voice signup and mode switching | Partial | Five consecutive mock captures through name and email confirmation. Corrected spoken names and addresses supported by state machine. No credential capture is requested. No physical recording or recognition accuracy test. |
| Verification, resend, duplicates | Partial | `auth/verify.tsx` calls Auth verification and resend. Link-based email can continue via sign-in. Confirmation disabled in repository config. Duplicate and obfuscated responses depend on the Auth project. |
| Interrupted registration | Partial | Draft retained while changing modes. Unsubmitted drafts are memory-only. Existing session can detect a missing PIN and resume setup. No guarantee after process death before signup. |
| Password login, logout and expiry | Partial | Voice email only, typed password, session subscription, guarded routes and cache cleanup by session. Physical secure storage, offline sign-out, expired refresh and relaunch need staging. |
| Recovery | Source only | Same-phone PKCE and typed recovery code supported with a separate recovery client. Delivery, template and callback configuration unverified. |
| PIN creation and rotation | Partial | Two typed entries for creation. Current PIN needed for rotation. Local service tests cover shared failure accounting and lockout. Remote initial setup and rotation still require a device. |
| Biometrics | Simulated, partial | Optional local demo prompt only. Cloud transfers require a PIN. Hardware and fallback not exercised. |
| Account provisioning | Verified locally | SQL Auth-user fixture trigger created two independent accounts, each with ₦128,450 and a distinct account number. Real signup hook still needs confirmation. |

## Money, records and planning

| Capability | Status | Evidence and limitation |
| --- | --- | --- |
| Account and available balance | Verified locally | PostgreSQL available and ledger balances matched. Demo balances updated after a debit, a simulated credit and purchases. No hosted balance was accessed. |
| Registered FinSight transfer | Verified locally at SQL boundary | Code 999001, server name resolution, ₦0 fee, review hash, service-only execution, recipient credit, four entries, owner receipts and notifications. Edge and database tested separately. |
| External transfers | Verified locally, simulated | Saved GTBank payee, ₦2,000 plus ₦10 sent in Chromium, ending ₦126,440. Settlement posts to internal clearing and fee accounts. No external payout. |
| Beneficiaries | Partial | Saved selection and ambiguous name resolution tested. Add flow now selects bank and checks account. Cloud add, nickname, delete and reload need staging. External names are fictional. |
| Receive | Verified locally, simulated | Offline practice number cannot receive from registered users. The separate simulate action created a new ₦15,000 credit and linked receipt. Registered credit tested with SQL. OS copying and sharing pending. |
| History and filters | Partial | Owner-specific credit and debit rows inspected. Cloud pagination and period filters updated. Large cloud datasets and changing pages during a refresh unverified. |
| Details and receipts | Verified locally | Browser opened debit, seeded incoming and new incoming receipts. Native speech and share sheets unverified. |
| Statements | Partial | Full-activity summary and text sharing path. Uses transaction totals, fees and account balance. Historical range selection and independently reconciled exported statements remain incomplete. |
| Airtime | Verified locally, simulated | Two concurrent SQL requests for ₦200 settled once. Local purchase and idempotency paths covered. No network airtime is delivered. |
| Mobile data | Verified locally, simulated | Browser selected Airtel 1.5 GB and charged ₦1,000 once. Two hardcoded plan options, no live catalogue or fulfilment. |
| Electricity | Verified locally, simulated | Browser selected IKEDC and charged ₦500. Fixed provider list. No real meter lookup or token delivery. |
| Bill approval | Partial | Typed PIN with service, amount, identifier and key. Same-screen repeat protection. No independent expiring two-phase bill review equivalent to the transfer snapshot. No durable recovery journal after force-stop. |
| Spending insights | Partial | Daily, weekly and monthly requests, Lagos boundary tests, fees and credit direction. Seeded November activity can legitimately fall outside today's period. Multi-page totals on staging unverified. |
| Budgets | Partial | Read categories and edit Food limit. Demo percentages and budget alert examples are seeded. Full category editing and continual threshold alerts not established. |
| Savings goals | Verified locally as tracking only | Fixed ₦2,000 UI increments. Atomic progress RPC tested under concurrency. No funds moved, no interest or savings product. No complete goal-management workflow. |
| Transfer limits | Missing as a configurable feature | Ownership, positive integer kobo, fee, available balance, expiry and PIN apply. No configurable daily cap or account-tier implementation verified. |
| Reset and reconciliation | Verified locally | Fresh isolated database reset only the intended fixture. Accounts reconciled. UI requests confirmation. Non-demo handler denial tested. No production or historical correction performed. |
| Profile, Help, general and security settings | Partial | Source and component checks. Offline-only failure/biometric toggles labelled. Headphone option shows a reminder, with audio routing controlled by the OS. No full profile editor verified. |

## Notifications, voice, partner and distribution

| Capability | Status | Evidence and limitation |
| --- | --- | --- |
| In-app notifications | Verified locally | Sender and receiver links, unread changes, mark-read persistence on a fresh SQL connection and other-owner isolation. Historical alerts with null IDs remain readable. No historical matching by text. |
| Incoming refresh | Partial | Authenticated foreground polling every 15 seconds plus activation and mutation refresh. Timer and cleanup tested. Network reconnection and delivery across two actual installations unverified. |
| Supabase Realtime / Android push | Missing | No live socket delivery or complete native push registration and delivery chain. Background delivery is not promised. |
| Continuous voice | Partial | Ten automated turns, permission and startup handling, stale callbacks, interrupted speech and bounded retries. Real Android recognition, VAD, speaker feedback and Expo Go not verified. |
| Typed commands | Verified locally | Browser corrected a pending Pidgin amount and resolved a beneficiary. Mocked provider starts stayed unchanged during typed input. |
| Nigerian English and Pidgin | Partial | Listed phrases tested as text. English and Pidgin outputs and word/number formatting checked. Real accent, speed, comprehension and adaptation to noisy environments need users. |
| AI and explanations | Partial | Banking facts and actions come from app logic and adapters. Cloud education is restricted to NUBAN, compound interest, inflation and deposit insurance. Malformed or unsupported actions tested offline. Gemini availability, cost and quality not exercised. |
| NairaTrust | Verified locally as a fixture | Embedded route, same provider, screen context and SDK commands. Separate simulated accounts, ₦25 fee and limited capabilities. Adapter and host authorisation tests passed. No independent partner app or integration claim. |
| Design system and SDK | Partial | Token/contrast/scale tests, shared types and banking contract tests. Provider injection and package boundaries reviewed. Older optional UI exports and a large central SDK remain. |
| Website | Verified locally | Production build, mobile/desktop/menu scans, anchors, Escape focus restoration. Live website and published links checked separately. Updated copy is on the branch. |
| APK | Existing release verified as a download | v1.0.3 checksum and size matched the release. APK not installed or signature-audited. Branch exported to Hermes only. |

See [test evidence](REGRESSION_TEST_REPORT.md), [accessibility findings](ACCESSIBILITY_AUDIT_REPORT.md), [phone checks](ANDROID_MANUAL_TEST_CHECKLIST.md) and [deployment order](DEPLOYMENT_AND_REMEDIATION_PLAN.md).
