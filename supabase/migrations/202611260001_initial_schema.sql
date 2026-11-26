-- FinSight PostgreSQL Initial Schema
-- All monetary columns use BIGINT integer kobo (100 kobo = 1 NGN). Never floats.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Banks directory
CREATE TABLE IF NOT EXISTS public.banks (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  badge_color TEXT NOT NULL,
  badge_text TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. User profiles (linked to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone_ng TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en-NG' CHECK (preferred_language IN ('en-NG', 'pcm-NG', 'yo-NG', 'ha-NG', 'ig-NG')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. System-owned clearing, opening equity & fee revenue accounts for balanced double-entry
CREATE TABLE IF NOT EXISTS public.system_accounts (
  id TEXT PRIMARY KEY,
  account_type TEXT NOT NULL CHECK (account_type IN ('opening_equity', 'clearing', 'fee_revenue', 'bill_settlement')),
  balance_kobo BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Customer accounts
CREATE TABLE IF NOT EXISTS public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_number TEXT NOT NULL UNIQUE CHECK (account_number ~ '^\d{10}$'),
  account_name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  available_balance_kobo BIGINT NOT NULL DEFAULT 0 CHECK (available_balance_kobo >= 0),
  ledger_balance_kobo BIGINT NOT NULL DEFAULT 0 CHECK (ledger_balance_kobo >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen', 'closed')),
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON public.accounts(user_id);

-- 5. Confirmation sessions (short-lived, single-use, snapshot-bound)
CREATE TABLE IF NOT EXISTS public.confirmation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  snapshot_hash TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'invalidated', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_conf_sessions_user_id ON public.confirmation_sessions(user_id, status);

-- 6. Financial transactions (full 10-state lifecycle + idempotency key)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  idempotency_key TEXT UNIQUE,
  reference TEXT NOT NULL UNIQUE,
  direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  kind TEXT NOT NULL CHECK (kind IN ('transfer_out', 'transfer_in', 'airtime', 'data', 'electricity', 'reversal')),
  state TEXT NOT NULL CHECK (state IN (
    'draft', 'awaiting_confirmation', 'awaiting_authentication',
    'pending', 'processing', 'successful', 'failed', 'cancelled', 'expired', 'reversed'
  )),
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  fee_kobo BIGINT NOT NULL DEFAULT 0 CHECK (fee_kobo >= 0),
  total_debit_kobo BIGINT NOT NULL DEFAULT 0 CHECK (total_debit_kobo >= 0),
  counterparty_name TEXT NOT NULL,
  counterparty_account_number TEXT,
  counterparty_bank_code TEXT REFERENCES public.banks(code),
  narration TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Transfers',
  confirmation_session_id UUID REFERENCES public.confirmation_sessions(id),
  correlation_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_transactions_account_created ON public.transactions(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON public.transactions(user_id);

-- 7. Authoritative double-entry ledger entries (append-only)
CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id BIGSERIAL PRIMARY KEY,
  transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE RESTRICT,
  account_id UUID REFERENCES public.accounts(id) ON DELETE RESTRICT,
  system_account_id TEXT REFERENCES public.system_accounts(id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('debit', 'credit')),
  bucket TEXT NOT NULL CHECK (bucket IN ('principal', 'fee', 'opening', 'clearing', 'reversal')),
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  balance_after_kobo BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_ledger_single_owner CHECK (
    (account_id IS NOT NULL AND system_account_id IS NULL) OR
    (account_id IS NULL AND system_account_id IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_ledger_account_id ON public.ledger_entries(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_tx_id ON public.ledger_entries(transaction_id);

-- 8. Beneficiaries
CREATE TABLE IF NOT EXISTS public.beneficiaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  alias TEXT,
  account_number TEXT NOT NULL CHECK (account_number ~ '^\d{10}$'),
  bank_code TEXT NOT NULL REFERENCES public.banks(code),
  is_trusted BOOLEAN NOT NULL DEFAULT TRUE,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, account_number, bank_code)
);
CREATE INDEX IF NOT EXISTS idx_beneficiaries_user_id ON public.beneficiaries(user_id);

-- 9. Accessibility preferences & user settings
CREATE TABLE IF NOT EXISTS public.accessibility_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  interaction_mode TEXT NOT NULL DEFAULT 'standard' CHECK (interaction_mode IN ('standard', 'low_vision', 'voice_first')),
  theme_mode TEXT NOT NULL DEFAULT 'light' CHECK (theme_mode IN ('light', 'dark', 'system')),
  high_contrast BOOLEAN NOT NULL DEFAULT FALSE,
  font_scale NUMERIC(3,2) NOT NULL DEFAULT 1.00 CHECK (font_scale >= 0.85 AND font_scale <= 2.00),
  reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
  speech_rate NUMERIC(3,2) NOT NULL DEFAULT 0.95 CHECK (speech_rate >= 0.50 AND speech_rate <= 1.75),
  preferred_language TEXT NOT NULL DEFAULT 'en-NG',
  haptics_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auto_read_balance BOOLEAN NOT NULL DEFAULT FALSE,
  auto_read_transactions BOOLEAN NOT NULL DEFAULT FALSE,
  speak_sensitive_info BOOLEAN NOT NULL DEFAULT FALSE,
  headphone_only_audio BOOLEAN NOT NULL DEFAULT FALSE,
  assistant_speech_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  hide_balances_visually BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  biometric_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  notify_incoming BOOLEAN NOT NULL DEFAULT TRUE,
  notify_outgoing BOOLEAN NOT NULL DEFAULT TRUE,
  notify_security BOOLEAN NOT NULL DEFAULT TRUE,
  notify_budgets BOOLEAN NOT NULL DEFAULT TRUE,
  notify_insights BOOLEAN NOT NULL DEFAULT TRUE,
  lockscreen_sensitive_hidden BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Server-side PIN credentials & lockout state (NEVER readable by client)
CREATE TABLE IF NOT EXISTS public.transaction_pin_credentials (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Budgets, budget categories, savings goals, notifications
CREATE TABLE IF NOT EXISTS public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_label TEXT NOT NULL,
  total_limit_kobo BIGINT NOT NULL CHECK (total_limit_kobo > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.budget_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_id UUID NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  limit_kobo BIGINT NOT NULL CHECK (limit_kobo > 0),
  alert_threshold_percent INTEGER NOT NULL DEFAULT 80 CHECK (alert_threshold_percent BETWEEN 10 AND 100),
  UNIQUE (budget_id, category)
);

CREATE TABLE IF NOT EXISTS public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  target_kobo BIGINT NOT NULL CHECK (target_kobo > 0),
  saved_kobo BIGINT NOT NULL DEFAULT 0 CHECK (saved_kobo >= 0),
  deadline_label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('incoming', 'outgoing', 'failed', 'security', 'budget', 'savings', 'insight')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, created_at DESC);

-- 12. Security events, AI sessions & immutable audit records
CREATE TABLE IF NOT EXISTS public.security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'high')),
  correlation_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_conversation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  consent_store_history BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_conversation_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.ai_conversation_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  redacted_content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_records (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  correlation_id TEXT,
  outcome TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

