# FinSight Test Report

*(Updated with actual observed tool results only — see [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) for pending physical-device checks.)*

## 1. Core SDK, Simulator, Ledger & Contracts (Node 24 Test Runner)
Run via `npm run typecheck` and `npm run test`:
- `@finsight/shared-types`: 3/3 passed (kobo precision, BIGINT overflow guards, spoken Naira words).
- `@finsight/banking-contracts`: 2/2 passed (10-state transition enforcement, snapshot hash sensitivity).
- `@finsight/banking-simulator`: 3/3 passed (`₦128,450.00` demo seed + ledger reconciliation, `₦75,500.00` -> `₦2,500.00` idempotent transfer + tamper rejection, `NairaTrustMockAdapter` capability subset).
- `@finsight/design-system`: 2/2 passed (Tidal Ledger tokens, 48dp minimum target, high-contrast/low-vision scaling).
- `@finsight/voice-engine`: 3/3 passed (Nigerian Pidgin/English NLU, confusable amount warnings, TalkBack privacy coordinator).
- `@finsight/accessibility-core`: 3/3 passed (Balance enquiry, `"David"` ambiguity resolution + `"Make it three thousand instead"` snapshot invalidation, NairaTrust unsupported capability guard).

## 2. Section 50 Acceptance & Security Suites
Run via `npm run test:acceptance` and `npm run test:security` (executed after final edits; exact results recorded in final turn output).

