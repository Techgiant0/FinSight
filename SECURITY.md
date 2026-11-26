# FinSight Security & Privacy Architecture

## Security Controls Implemented
1. **No AI -> Database or AI -> Execution Path:** Gemini returns validated JSON tool requests (`prepareTransfer`, `getAccountBalance`, etc.) inside `supabase/functions/gemini-assistant/index.ts`. It cannot mutate balances or bypass confirmation.
2. **Confirmation Integrity:** `computeConfirmationSnapshotHash()` binds sender, recipient name, account number, bank code, amount, fee, total debit, and narration. Editing any detail invalidates the active `confirmationSessionId`.
3. **Single-Use & Expiring Sessions:** Confirmation sessions expire (TTL) and transition to `'used'` atomically inside `execute_confirmed_transfer`.
4. **Idempotency & Concurrency Control:** Every transfer requires a unique `idempotencyKey` enforced by database `UNIQUE` constraint and in-memory in-flight locks.
5. **PIN Security:** PINs are never spoken aloud, never sent to Gemini, never stored in client state/logs, hashed server-side with PBKDF2 + `PIN_PEPPER`, and locked after 3 failed attempts.
6. **Secure Client Storage:** Supabase auth sessions use a chunked `ExpoSecureStore` adapter (`apps/mobile/src/lib/supabase.ts`).

## Nigeria Data Protection Act (NDPA) & Production Readiness Notes
*(This prototype is a simulated demonstration and does NOT claim regulatory certification.)*
Before any real-money deployment:
- Engage licensed Nigerian banking/PSP partners (CBN-regulated).
- Complete formal NDPA Data Protection Impact Assessment (DPIA) and obtain paid-tier AI/cloud DPAs ensuring zero prompt retention/training on customer financial data.
- Implement Tiered KYC/BVN/NIN verification, AML transaction monitoring, independent penetration testing, and formal incident response.

