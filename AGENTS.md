# FinSight Engineering Rules & Agent Guide

- **Monetary precision:** Always represent Nigerian naira amounts in integer **kobo** (`BIGINT` in PostgreSQL, `KoboAmount` safe integers in TypeScript). Never use floating-point arithmetic.
- **SDK independence:** `packages/accessibility-core`, `packages/accessibility-react-native`, `packages/voice-engine`, and `packages/banking-contracts` must NEVER import Supabase, Gemini SDKs, or `apps/mobile`.
- **AI safety:** Language models never read/write the database directly and never execute transactions. Every transfer passes through `prepareTransfer` -> immutable `snapshotHash` review -> PIN/biometric authorisation -> atomic `executeTransfer`.
- **Credentials & privacy:** Never expose `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or `PIN_PEPPER` in `EXPO_PUBLIC_*` variables or mobile code. Never ask users to speak PINs, passwords, or OTPs.
- **Design truth:** Preserve **Tidal Ledger** (`Human Rhythm` `#FBF7EF`/`#073B3A`/`#F4B183` and `Ocean Rhythm` `#121A1E`/`#6CDED1`) with `DM Sans` UI type and `Atkinson Hyperlegible` tabular financial figures.

