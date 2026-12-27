# Deployment and remediation plan

[Review branch](https://github.com/Techgiant0/FinSight/pull/1) · 27 December 2026 · Simulated funds only

**Pending approval.** Work ended at a pull request. No hosted migration, Edge deployment, secret change, authentication change, website publication, merge or APK release was performed. Do not distribute the new mobile client against an old database. It needs the new notification column, PIN status and savings RPCs.

## 1. Prepare an isolated staging environment

1. Confirm the candidate commit, the release signing owner and the target project. Compare migration history with the files in [supabase/migrations](supabase/migrations). Check actual RLS policies, grants, default privileges, function owners and search paths for drift. Stop on unexpected differences.
2. Take and validate a recoverable snapshot with access limited to the operator. Record opening and ledger balances, row counts, reconciliation results and existing notification counts privately. Retain the prior Edge bundles, mobile build and public website version. Never publish production rows in a ticket.
3. Run the [automated checks](REGRESSION_TEST_REPORT.md) in a clean environment. Inspect the remaining npm advisories for reachability. Update the compatible upstream Expo, test and SVG dependencies as available and rerun exports, tests and native build checks. No forced major upgrades.
4. Use approved staging values only. Mobile needs the project URL and public client key in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Confirm the server has the correct project URL, anon key, service role, existing PIN pepper and any already-approved Gemini configuration. Keep all private values server-side. If the mobile publishable key differs from the server anon key, verify the optional `FINSIGHT_PUBLISHABLE_KEY` mapping before enabling pre-auth transcription. Do not rotate the PIN pepper as part of this migration.

## 2. Apply in dependency order after approval

| Order | Change | Gate |
| --- | --- | --- |
| Database | For a new staging database apply 001–008 in order. For one already at 007, review the migration list and dry run, then apply only [008](supabase/migrations/202612270008_receipts_and_recovery.sql) once through the normal migration runner. | Atomic schema change. Nullable receipt link, unique index, read-flag-only updates, pinned function search paths, payment notification trigger, PIN presence check, atomic savings progress and updated preparation, lookup and execution. No historical balance, transaction or notice rewrite. |
| PostgREST and roles | Verify schema refresh and functions using synthetic signed-in users. Confirm anonymous operations and client ledger writes are denied. | Old alerts still render without a link. New debit and credit point at different owner receipts. Invalid lookups count against the caller. Service-role execution remains server-only. |
| Edge | Review and deploy only [transfer-execute](supabase/functions/transfer-execute/index.ts) and [stt-transcribe](supabase/functions/stt-transcribe/index.ts) with their shared imports. Compare all five staged handlers to source. | Confirm Auth rejects missing, expired and invalid user sessions at the handler. Onboarding issuance and scoped audio have separate admission checks. Test the actual gateway, quota response and timeouts. |
| Auth | Keep provider settings unchanged unless separately approved. Review the confirmation and recovery templates, callback allowlist, email delivery, OTP length and rate limits. | Local config sets `enable_confirmations = false`. A session can go straight to PIN setup. If verification is required, enable it explicitly in staging, provide the expected signup code or link and test resend. Allow `finsight://auth/reset-password` and verify same-device PKCE and code recovery separately. |
| Mobile | Build and sign a staging Android candidate with the actual Expo native modules. Test both a clean installation and an upgrade. | Complete the [phone checklist](ANDROID_MANUAL_TEST_CHECKLIST.md), including TalkBack and two independent registered accounts. Test the old client against the updated backend before broadening access. |
| Distribution | After a distinct release decision, allocate a new version and increasing Android version code. Verify signing, package ID, checksum, APK size and download before updating any website links. | Preserve the published v1.0.3 artifact. Require explicit approval before any website rollout, master merge or release. |

All five functions have gateway `verify_jwt = false` in the checked-in configuration. Confirm the deployed configuration and the in-handler `auth.getUser` path using [Supabase's function auth guidance](https://supabase.com/docs/guides/functions/auth). An onboarding token is never sufficient for banking. Per-worker in-memory speech quotas do not enforce a project-wide ceiling. Review a shared rate limit and cost controls before opening pre-auth audio to an unrestricted audience. No new provider, paid tier or Gemini Live migration is proposed.

## 3. Go or stop

- Pilot with fictional accounts only. Check one successful internal transfer, an opposing pair, wrong PIN, self-transfer, an expired review and a retry after a lost response. Reconcile both ledger balances and look up the corresponding debit, credit, notification owners and receipt references. Check a bill and a zero-fee internal transfer against an external transfer with a ₦10 fee.
- Watch aggregate failure rates, account refresh delays, duplicate confirmations, unbalanced transactions and permission errors. Foreground polling runs every 15 seconds and on reactivation. There is no push delivery promise. Watch for unnecessary traffic on slow networks. Exclude secrets, financial text, audio, email and account numbers from logs.
- Stop for a mismatched recipient, incorrect balance, cross-user data, broken recovery, live capture during secure entry or an inaccessible core route. Hold broad release until blind and low-vision participants can complete the journey. Document device and speech-engine differences.

## 4. Containment and rollback

First stop distribution and pause affected operations through existing operational controls. Save redacted identifiers, time, affected build and reconciliation evidence. Restore the previous approved client or function bundles only after verifying compatibility. Keep the additive column and preserved records. Do not drop linked receipts or indiscriminately restore an old financial snapshot. If a procedure needs rollback, review a forward corrective migration against staging with existing rows and pending confirmations. Reconcile before reopening. Investigate past reports read-only and obtain separate approval for any compensating entry. Never silently replay, reset, edit or delete historical transfers.
