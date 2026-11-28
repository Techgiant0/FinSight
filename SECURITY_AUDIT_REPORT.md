# FinSight security audit

The application models bank activity in integer kobo and moves simulated funds. Review covered the five original migrations, migration 006, all five Edge entry points, the cloud adapter, session handling, SDK tool routing, simulator, tests, and credential boundaries.

| ID | Severity | Evidence and impact | Branch result and verification |
|---|---|---|---|
| SEC-01 | Critical | `pin-setup/index.ts` previously allowed an existing PIN to be replaced without current proof. This weakened transaction authorization. | Create is insert-only, rotate requires the current PIN, and competing changes use a version check. Hosted rotation and account recovery are pending. |
| SEC-02 | High | The former attempt counter used separate reads and writes, and PIN change had its own unchecked verification path. | Shared compare-and-swap counter and lockout in `_shared/transaction-pin.ts`. The fake-persistence concurrency regression passes independently of the PostgreSQL fixture. Verify real Edge Function concurrency and durable rate limits. |
| SEC-03 | High | Transfer preparation accepted a client fee and hash. | Server enforces 1,000 kobo and returns the immutable payload and SHA-256 binding. The app uses the server response for review. Recipient lookup remains a simulated directory. |
| SEC-04 | High | Original grants allowed authenticated profile writes while reset relied on the demo flag. Earlier function revocations were inconsistent about explicit API role grants. | Local migration revokes explicit privileges and checks the account flag during reset. Isolated role fixture verifies selected ACLs. Audit hosted effective role ACLs in a disposable project. |
| SEC-05 | High | Edge requests accepted raw assistant context and audio that could contain credentials or financial details. The shipped adapter sent raw utterances and screen context. | FinSight cloud AI is now an educational provider with a fixed public-topic allowlist and no tool calls. STT stays with the platform recognizer or typing. Android recognizer network/on-device behavior depends on the installed provider. |
| BANK-01 | High | Replay lookup previously preceded confirmation validation. Transfer receipt fallback could display successful invented amounts. | Migration binds replay to the same locked session, and the app retains the original confirmation after an uncertain result. PostgreSQL checks one debit and balanced entries. |
| APP-02 | High | The original index redirect was the only app-level auth gate on direct banking navigation. Session loss could leave authenticated screens backed by the local adapter. | Protected stack routes and auth event cleanup. Check restored sessions, sign-out and deep links on an installed build. |
| SEC-06 | Medium | Secret revocation and hosted rate limits cannot be inferred from source. Dependency installation also reported 22 moderate advisories in the resolved tree. | Reviewed ignore rules and tracked history indicators. Rotate the previously disclosed Gemini key and verify revocation in the owner console. Triage dependency advisories before release. |

## Edge Function checks

All five handlers derive identity using Supabase Auth `getUser(token)` and use the server-configured public API key for that call. Privileged handlers create their service clients only in Edge code. Gateway verification remains configured separately in `supabase/config.toml`. Source review and isolated database tests establish local controls. Invalid, expired and wrong-type sessions, authenticated deployment parity, live isolation, and concurrent executions still require fictional accounts in an authorized environment.

## Credentials and rollout

The configured local mobile environment contained three expected public key names. No values are recorded here. The working environment files are ignored. A tracked history pattern matched example/documentation paths and does not establish whether any previously shared key was revoked. Retain privileged keys and PIN pepper in the backend secret store. Coordinate migration 006 with the app and Edge redeployment. Active reviews prepared before the transition should be discarded and prepared again.

The final Android bytecode contained none of the three privileged environment variable names. A raw byte scan found a Supabase-prefixed candidate that did not match the configured environment. The Supabase SDK contains the generic prefix; the logical bytecode-string scan could not establish the boundary, so the raw hit remains unclassified. Verify bytecode strings and key provenance before release.

Further review should cover configurable server fees, stale or contradictory roles, idempotency across separate accounts and bill flows, biometric host proof, PIN rotation versus an already authorized request, secret lifecycle, rate limits across Edge isolates, and secure-session storage failure recovery.
