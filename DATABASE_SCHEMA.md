# Database Schema & Double-Entry Ledger (`supabase/migrations/`)

## Monetary Representation
All balances, amounts, fees, budgets, and savings goals are stored in **PostgreSQL `BIGINT` integer kobo** (`100 kobo = ₦1.00`). Across TypeScript/JSON boundaries, `parseBigIntKobo()` validates safe integer bounds (`Number.MAX_SAFE_INTEGER`) and throws on precision overflow.

## Key Tables
- `banks`: Nigerian bank directory (`code`, `name`, `short_name`, `badge_color`, `badge_text`).
- `profiles`: Linked 1:1 to `auth.users`.
- `system_accounts`: System-owned ledger accounts (`sys_opening_equity`, `sys_nibss_clearing`, `sys_fee_revenue`, `sys_bill_settlement`) ensuring every transaction emits balanced double-entry postings.
- `accounts`: Customer NGN accounts (`available_balance_kobo >= 0`, `ledger_balance_kobo >= 0`).
- `confirmation_sessions`: Short-lived, single-use, `snapshot_hash`-bound transfer previews.
- `transactions`: Full 10-state lifecycle (`draft` -> `awaiting_confirmation` -> `awaiting_authentication` -> `pending` -> `processing` -> `successful | failed | cancelled | expired | reversed`) with `UNIQUE(idempotency_key)`.
- `ledger_entries`: Append-only double-entry journal referencing either `account_id` or `system_account_id`.
- `transaction_pin_credentials`: Salted PBKDF2 PIN hash + lockout counter (zero client RLS access).
- `beneficiaries`, `accessibility_preferences`, `user_settings`, `budgets`, `budget_categories`, `savings_goals`, `notifications`, `security_events`, `ai_conversation_sessions`, `ai_conversation_messages`, `audit_records`.

## Privileged Function Security
`execute_confirmed_transfer` and `reconcile_account_balance` use `SECURITY DEFINER SET search_path = public, pg_temp`, `REVOKE ALL FROM PUBLIC`, row-level `SELECT ... FOR UPDATE` locks, and caller ownership verification.

