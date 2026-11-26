-- FinSight Row Level Security & Privileged Atomic Ledger Functions
-- Hardened per Section 7 (controlled search_path, strict ownership & explicit grants).

-- Enable RLS on all tables
ALTER TABLE public.banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.confirmation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.beneficiaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accessibility_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_pin_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversation_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_records ENABLE ROW LEVEL SECURITY;

-- Public read for Nigerian banks directory
DROP POLICY IF EXISTS banks_select_all ON public.banks;
CREATE POLICY banks_select_all ON public.banks FOR SELECT TO authenticated USING (TRUE);

-- Strict user isolation policies
DROP POLICY IF EXISTS profiles_own ON public.profiles;
CREATE POLICY profiles_own ON public.profiles FOR ALL TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Accounts: read-only for owner; NO direct INSERT/UPDATE/DELETE by authenticated clients!
DROP POLICY IF EXISTS accounts_select_own ON public.accounts;
CREATE POLICY accounts_select_own ON public.accounts FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Transactions: read-only for owner; mutations ONLY via SECURITY DEFINER RPCs
DROP POLICY IF EXISTS transactions_select_own ON public.transactions;
CREATE POLICY transactions_select_own ON public.transactions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Ledger entries: read-only for owner via account ownership; no client writes
DROP POLICY IF EXISTS ledger_select_own ON public.ledger_entries;
CREATE POLICY ledger_select_own ON public.ledger_entries FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.accounts a
      WHERE a.id = ledger_entries.account_id AND a.user_id = auth.uid()
    )
  );

-- Confirmation sessions: read-only for owner
DROP POLICY IF EXISTS conf_sessions_select_own ON public.confirmation_sessions;
CREATE POLICY conf_sessions_select_own ON public.confirmation_sessions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Beneficiaries, preferences, settings, budgets, savings, notifications, AI history
DROP POLICY IF EXISTS beneficiaries_own ON public.beneficiaries;
CREATE POLICY beneficiaries_own ON public.beneficiaries FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS a11y_prefs_own ON public.accessibility_preferences;
CREATE POLICY a11y_prefs_own ON public.accessibility_preferences FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS user_settings_own ON public.user_settings;
CREATE POLICY user_settings_own ON public.user_settings FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS budgets_own ON public.budgets;
CREATE POLICY budgets_own ON public.budgets FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS budget_categories_own ON public.budget_categories;
CREATE POLICY budget_categories_own ON public.budget_categories FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS savings_goals_own ON public.savings_goals;
CREATE POLICY savings_goals_own ON public.savings_goals FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS notifications_own ON public.notifications;
CREATE POLICY notifications_own ON public.notifications FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS security_events_select_own ON public.security_events;
CREATE POLICY security_events_select_own ON public.security_events FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS ai_sessions_own ON public.ai_conversation_sessions;
CREATE POLICY ai_sessions_own ON public.ai_conversation_sessions FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS ai_messages_own ON public.ai_conversation_messages;
CREATE POLICY ai_messages_own ON public.ai_conversation_messages FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Note: system_accounts, transaction_pin_credentials, and audit_records intentionally have NO client policies.

-- ============================================================================
-- Atomic Double-Entry Transfer Execution RPC (Single-Use Confirmation + Idempotency)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.execute_confirmed_transfer(
  p_user_id UUID,
  p_confirmation_session_id UUID,
  p_snapshot_hash TEXT,
  p_idempotency_key TEXT,
  p_correlation_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing_tx public.transactions%ROWTYPE;
  v_session public.confirmation_sessions%ROWTYPE;
  v_account public.accounts%ROWTYPE;
  v_clearing_bal BIGINT;
  v_fee_bal BIGINT;
  v_amount BIGINT;
  v_fee BIGINT;
  v_total BIGINT;
  v_new_balance BIGINT;
  v_tx_id UUID;
  v_reference TEXT;
  v_recipient_name TEXT;
  v_recipient_account TEXT;
  v_recipient_bank TEXT;
  v_narration TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: user_id is required';
  END IF;

  -- Idempotency check
  SELECT * INTO v_existing_tx
  FROM public.transactions
  WHERE idempotency_key = p_idempotency_key AND user_id = p_user_id;

  IF FOUND THEN
    SELECT * INTO v_account FROM public.accounts WHERE id = v_existing_tx.account_id;
    RETURN jsonb_build_object(
      'was_idempotent_replay', TRUE,
      'transaction_id', v_existing_tx.id,
      'reference', v_existing_tx.reference,
      'state', v_existing_tx.state,
      'available_balance_kobo', v_account.available_balance_kobo
    );
  END IF;

  -- Lock confirmation session and verify ownership + integrity
  SELECT * INTO v_session
  FROM public.confirmation_sessions
  WHERE id = p_confirmation_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_session.user_id <> p_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN: confirmation session not found or unauthorized';
  END IF;

  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'CONFIRMATION_INVALIDATED: session status is %', v_session.status;
  END IF;

  IF NOW() > v_session.expires_at THEN
    UPDATE public.confirmation_sessions SET status = 'expired' WHERE id = v_session.id;
    RAISE EXCEPTION 'CONFIRMATION_EXPIRED: confirmation session expired';
  END IF;

  IF v_session.snapshot_hash <> p_snapshot_hash THEN
    UPDATE public.confirmation_sessions SET status = 'invalidated' WHERE id = v_session.id;
    RAISE EXCEPTION 'CONFIRMATION_INVALIDATED: snapshot hash mismatch';
  END IF;

  -- Lock customer account row to prevent concurrent double spend
  SELECT * INTO v_account
  FROM public.accounts
  WHERE id = v_session.account_id
  FOR UPDATE;

  IF NOT FOUND OR v_account.user_id <> p_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN: account ownership verification failed';
  END IF;

  v_amount := (v_session.payload->>'amount_kobo')::BIGINT;
  v_fee := COALESCE((v_session.payload->>'fee_kobo')::BIGINT, 0);
  v_total := v_amount + v_fee;

  IF v_amount <= 0 OR v_fee < 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: invalid transaction amount';
  END IF;

  IF v_account.available_balance_kobo < v_total THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE: balance % less than total debit %', v_account.available_balance_kobo, v_total;
  END IF;

  v_recipient_name := v_session.payload->>'recipient_name';
  v_recipient_account := v_session.payload->>'recipient_account_number';
  v_recipient_bank := v_session.payload->>'recipient_bank_code';
  v_narration := COALESCE(v_session.payload->>'narration', 'Transfer');
  v_reference := 'FS-' || TO_CHAR(NOW(), 'YYMMDDHH24MISS') || '-' || SUBSTR(gen_random_uuid()::TEXT, 1, 6);

  -- Consume confirmation session (single-use)
  UPDATE public.confirmation_sessions
  SET status = 'used', used_at = NOW()
  WHERE id = v_session.id;

  -- Create successful transaction
  INSERT INTO public.transactions (
    account_id, user_id, idempotency_key, reference, direction, kind, state,
    amount_kobo, fee_kobo, total_debit_kobo, counterparty_name,
    counterparty_account_number, counterparty_bank_code, narration,
    category, confirmation_session_id, correlation_id, completed_at
  ) VALUES (
    v_account.id, p_user_id, p_idempotency_key, v_reference, 'debit', 'transfer_out', 'successful',
    v_amount, v_fee, v_total, v_recipient_name,
    v_recipient_account, v_recipient_bank, v_narration,
    'Transfers', v_session.id, p_correlation_id, NOW()
  )
  RETURNING id INTO v_tx_id;

  -- Debit customer principal -> Credit system clearing
  v_new_balance := v_account.ledger_balance_kobo - v_amount;
  INSERT INTO public.ledger_entries (transaction_id, account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
  VALUES (v_tx_id, v_account.id, 'debit', 'principal', v_amount, v_new_balance);

  UPDATE public.system_accounts SET balance_kobo = balance_kobo + v_amount, updated_at = NOW()
  WHERE id = 'sys_nibss_clearing' RETURNING balance_kobo INTO v_clearing_bal;

  INSERT INTO public.ledger_entries (transaction_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
  VALUES (v_tx_id, 'sys_nibss_clearing', 'credit', 'clearing', v_amount, v_clearing_bal);

  -- Debit customer fee -> Credit system fee revenue (if fee > 0)
  IF v_fee > 0 THEN
    v_new_balance := v_new_balance - v_fee;
    INSERT INTO public.ledger_entries (transaction_id, account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
    VALUES (v_tx_id, v_account.id, 'debit', 'fee', v_fee, v_new_balance);

    UPDATE public.system_accounts SET balance_kobo = balance_kobo + v_fee, updated_at = NOW()
    WHERE id = 'sys_fee_revenue' RETURNING balance_kobo INTO v_fee_bal;

    INSERT INTO public.ledger_entries (transaction_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
    VALUES (v_tx_id, 'sys_fee_revenue', 'credit', 'fee', v_fee, v_fee_bal);
  END IF;

  -- Update authoritative account balances
  UPDATE public.accounts
  SET available_balance_kobo = available_balance_kobo - v_total,
      ledger_balance_kobo = v_new_balance,
      updated_at = NOW()
  WHERE id = v_account.id;

  INSERT INTO public.audit_records (user_id, action, resource_type, resource_id, correlation_id, outcome, details)
  VALUES (p_user_id, 'TRANSFER_EXECUTED', 'transaction', v_tx_id::TEXT, p_correlation_id, 'success',
          jsonb_build_object('reference', v_reference, 'amount_kobo', v_amount, 'fee_kobo', v_fee));

  RETURN jsonb_build_object(
    'was_idempotent_replay', FALSE,
    'transaction_id', v_tx_id,
    'reference', v_reference,
    'state', 'successful',
    'available_balance_kobo', v_new_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.execute_confirmed_transfer(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.execute_confirmed_transfer(UUID, UUID, TEXT, TEXT, TEXT) TO service_role;

-- ============================================================================
-- Account Reconciliation Verification Function
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reconcile_account_balance(p_account_id UUID)
RETURNS TABLE (
  account_id UUID,
  recorded_ledger_kobo BIGINT,
  computed_ledger_kobo BIGINT,
  is_balanced BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_account public.accounts%ROWTYPE;
  v_computed BIGINT;
BEGIN
  SELECT * INTO v_account FROM public.accounts WHERE id = p_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: account % not found', p_account_id;
  END IF;

  IF auth.uid() IS NOT NULL AND v_account.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN: cannot reconcile another user account';
  END IF;

  SELECT COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount_kobo ELSE -amount_kobo END), 0)
  INTO v_computed
  FROM public.ledger_entries
  WHERE ledger_entries.account_id = p_account_id;

  RETURN QUERY SELECT v_account.id, v_account.ledger_balance_kobo, v_computed, (v_account.ledger_balance_kobo = v_computed);
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_account_balance(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reconcile_account_balance(UUID) TO authenticated, service_role;

