# Regression results · 27 December 2026

[PR #1](https://github.com/Techgiant0/FinSight/pull/1) · `comprehensive-audit-remediation` · [commit list](COMPREHENSIVE_AUDIT_REPORT.md). The previous report remains [in master at the audited revision](https://github.com/Techgiant0/FinSight/blob/b9a07bcc1a0b12ae3bfecbc7b93eb50ac3e6da3e/REGRESSION_TEST_REPORT.md).

**91 automated cases passed, 0 failed.** Separate SQL, build and browser checks below are excluded from this count. Tests ran locally on Linux with Node 24.24.0 and npm 11.21.3. No hosted data, live credentials or paid requests were used.

| Check | Observed result | Scope and exclusions |
| --- | --- | --- |
| Locked install | Passed, 1,066 packages at clean installation | Separate temporary dependencies for PostgreSQL and browser testing. npm emitted deprecation and install-script warnings. |
| `npm run typecheck` | 9/9 | Seven shared packages, mobile and website. Deno Edge is outside these workspaces. |
| `npm test` | 73/73 | Node 44, React Native Jest 29 in three suites. Core 20, React Native bindings 1, contracts 2, simulator 7, design 2, shared types 4, voice 8. |
| `npm run test:integration` | 5/5 | Command validation, invented actions, failure recovery, preference/navigation bridge and corrected transfer. |
| `npm run test:acceptance` | 2/2 | Saved beneficiary and error scenarios. Privacy regression now requires initial silence, explicit consent and a successful repeat. |
| `npm run test:security` | 11/11 | Two ledger/PIN tests and nine local handler cases. See boundaries below. |
| `npx expo-doctor` in mobile | 20/20 after dependency alignment | Initially 19/20 with incompatible package versions. |
| `npm run build -w apps/website` | Passed | Vite production assets, local fonts. |
| Expo exports, web and Android | Passed | 12 MB Hermes entry on Android. No native compile, signed APK or installation. |
| Isolated PostgreSQL 19.0 | Passed | Migrations 001–008, existing SQL assertions, two-user and concurrent checks. |
| Chromium with axe-core 4.14.1 | Passed | All 17 checkpoints of the committed script returned zero tagged violations. Additional exploration below overlaps these states. |
| `npm audit --json` | **Open** | Initial 30 affected package entries (1 critical, 7 high, 22 moderate). Final 28 (0 critical, 6 high, 22 moderate). Exit nonzero. Counts include transitive advisories, not unique root causes. |
| Partner launcher | Delegates to mobile Expo CLI | `npm run partner-demo -- --help` verified. No separate partner workspace. |

## Settlement evidence

[The database harness](tests/isolated-ledger.cjs) creates an empty, temporary loopback cluster, separate authenticated connections for Ada Test and Bola Test, restricted roles, and minimal stand-ins for Auth users and `auth.uid()`. It applies the actual SQL and [existing cloud checks](tests/cloud-hardening.sql). The service-role connection models execution **after** PIN verification. This exercises PostgreSQL constraints, permissions, row locks and transactions. It does not exercise GoTrue, PostgREST, the Edge gateway or the network between two phones.

| Checkpoint | Sender kobo | Recipient kobo | Evidence |
| --- | ---: | ---: | --- |
| Independent provisioning | 12,845,000 | 12,845,000 | Separate users, accounts and ten-digit numbers |
| FinSight transfer of 500,000 kobo | 12,345,000 | 13,345,000 | Zero fee, exact recipient, separate debit and credit, four ledger rows, available equals ledger |
| Forced rollback of a later execution | 12,345,000 | 13,345,000 | Explicit transaction rollback undoes settlement |
| Concurrent identical retries, then opposing transfers | 12,345,000 | 13,345,000 | Duplicate returned one ID and one replay flag. Subsequent opposite directions brought the net change to zero. |
| Concurrent ₦80,000 approvals | 4,345,000 | 21,345,000 | One succeeded and one failed for insufficient funds |
| Two identical ₦200 airtime submissions | 4,325,000 | 21,345,000 | One charge, same receipt. Reusing the key for ₦300 failed. |
| Fixture reset of sender | 12,845,000 | 21,345,000 | Recipient unchanged. Both accounts reconciled and no grouped ledger imbalance remained. |

- The comparison run through migration 007 already settled the ₦5,000 internally. The incoming notice cited the debit reference. Migration 008 gave the recipient the credit's own `-CR` reference and ID. The sender saw only their outgoing link. A fresh authenticated connection for B retained B's read flag.
- Anonymous lookup, client execution, PIN-table reads, changing alert text, another user's account or goal, stale hash, wrong owner, self-transfer, invalid payee, wrong fee, insufficient funds, expiry and cross-operation key reuse were rejected. Lookup quota covered preparation. Two concurrent savings increments survived.
- No result establishes the migration state of an existing hosted project. The rollback case models an interrupted database transaction. A handset timeout **after commit** is a separate test.

## Reproduce the local checks

Run the npm commands in the table after `npm ci`. For the following optional checks use a private **non-root** test runner with local PostgreSQL including pgcrypto, Python Playwright and Chromium. Keep all test files outside the app bundles. No Supabase connection string is needed.

```sh
set -eu
LAB="$(mktemp -d)"
npm install --prefix "$LAB" --no-audit --no-fund pg@8.23.1 axe-core@4.14.1
PG_BIN="$(pg_config --bindir)" NODE_PATH="$LAB/node_modules" node tests/isolated-ledger.cjs
npm run build -w apps/website
(cd apps/mobile && CI=1 npx expo export -p android --output-dir "$LAB/android")
(cd apps/mobile && CI=1 npx expo export -p web --output-dir "$LAB/web")
python3 -m venv "$LAB/venv"
"$LAB/venv/bin/pip" install playwright==1.62.0
"$LAB/venv/bin/playwright" install chromium
AXE_JS="$LAB/node_modules/axe-core/axe.min.js" MOBILE_WEB="$LAB/web" \
  "$LAB/venv/bin/python" tests/browser-smoke.py
```

Here PostgreSQL came from a temporary embedded distribution, and Playwright used an available Chromium binary via `CHROMIUM_BIN`. Run the SQL harness only on an isolated runner. It creates temporary local trust authentication, stops the server and removes its cluster. Build an offline mobile preview without cloud configuration. The [browser script](tests/browser-smoke.py) rejects non-loopback requests and uses only simulator fixtures.

## What the walkthrough established

- Manual registration reached review and both masked password fields. No real registration was submitted. The separate Jest path rejects a mismatch. Five distinct mocked capture callbacks advanced voice registration into secure entry.
- Amina Yusuf at GTBank, ₦2,000 plus ₦10, reduced ₦128,450 to ₦126,440 and opened `FS-DEMO-101`. A separately reloaded offline demo credited Bola's ₦15,000 to ₦143,450, opened `FS-IN-101`, then charged ₦1,000 for data and ₦500 for electricity to reach ₦141,950. These are local simulator results.
- The typed Pidgin correction retained ₦2,000 while awaiting the choice of David. Only a review was offered. The seeded Chidi alert opened its own credit and the unread count went from two to one. Additional checks covered 19 mobile states including 320 × 640 and dark mode, plus both alternative modes, two website sizes and menu focus. Repeated states are not additional unit tests.
- The [SDK tests](packages/accessibility-core/src/sdk.test.ts) completed ten consecutive **mock** turns without microphone restarts. The [mobile suite](apps/mobile/src/__tests__/voice-regression.test.tsx) exercised readiness, permission, delayed results, audio fallback, playback, typed isolation and secure-entry microphone shutdown. This measures control flow, not recognition accuracy, voice quality or elapsed acoustic latency.
- [Edge tests](tests/edge-handlers.test.mjs) ran handler code with replaced Deno environment, Auth, service queries, PIN dependency and provider fetch. Missing credentials and mocked invalid/expired tokens failed, non-demo reset was denied, malformed requests stopped early, and scoped onboarding tokens and provider quota errors were checked. This is not a deployed JWT or penetration test.

**Unexecuted** — Android Gradle/EAS build, install, microphone, Expo Go runtime, TalkBack, biometric and screen-reader interactions, live model calls, real OTP/resend, hosted account recovery, hosted two-device refresh and blind-user usability. Android SDK, adb, emulator and device were unavailable. The [field checklist](ANDROID_MANUAL_TEST_CHECKLIST.md) and [rollout gates](DEPLOYMENT_AND_REMEDIATION_PLAN.md) cover them.
