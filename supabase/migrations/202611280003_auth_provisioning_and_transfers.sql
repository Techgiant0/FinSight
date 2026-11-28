-- FinSight User Provisioning, Cloud Transfer Preparation, Bill Payment & Balanced Demo Reset
-- Preserves integer BIGINT kobo double-entry guarantees and strict RLS boundaries.

ALTER TABLE public.accessibility_preferences
  ADD COLUMN IF NOT EXISTS auto_continue_listening BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS spoken_guidance_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS has_completed_first_launch BOOLEAN NOT NULL DEFAULT FALSE;

-- Seed idempotent system accounts & Nigerian banks baseline inside migrations as well
INSERT INTO public.system_accounts (id, account_type, balance_kobo) VALUES
  ('sys_opening_equity', 'opening_equity', 0),
  ('sys_nibss_clearing', 'clearing', 0),
  ('sys_fee_revenue', 'fee_revenue', 0),
  ('sys_bill_settlement', 'bill_settlement', 0)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.banks (code, name, short_name, badge_color, badge_text) VALUES
  ('058', 'Guaranty Trust Bank Plc', 'GTBank', '#DD4F05', 'GT'),
  ('044', 'Access Bank Plc', 'Access Bank', '#EF7D00', 'AB'),
  ('011', 'First Bank of Nigeria Ltd', 'FirstBank', '#003B6F', 'FB'),
  ('033', 'United Bank for Africa Plc', 'UBA', '#D52B1E', 'UBA'),
  ('057', 'Zenith Bank Plc', 'Zenith Bank', '#C8102E', 'Z'),
  ('50211', 'Kuda Microfinance Bank', 'Kuda', '#40196D', 'K'),
  ('999992', 'OPay Digital Services', 'OPay', '#1DCF9F', 'OP')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  short_name = EXCLUDED.short_name,
  badge_color = EXCLUDED.badge_color,
  badge_text = EXCLUDED.badge_text;

-- ============================================================================
-- Provision Authenticated User Demo Workspace (₦128,450.00 balanced opening)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.provision_user_workspace(
  p_user_id UUID,
  p_email TEXT DEFAULT NULL,
  p_full_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_account public.accounts%ROWTYPE;
  v_budget_id UUID;
  v_tx_id UUID;
  v_sys_open_bal BIGINT;
  v_clean_name TEXT;
  v_clean_email TEXT;
  v_acct_num TEXT;
  v_opening_kobo BIGINT := 12845000; -- ₦128,450.00
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: user_id required';
  END IF;

  v_clean_email := COALESCE(NULLIF(TRIM(p_email), ''), 'user@finsight.demo');
  v_clean_name := COALESCE(NULLIF(TRIM(p_full_name), ''), SPLIT_PART(v_clean_email, '@', 1));

  INSERT INTO public.profiles (id, full_name, email, preferred_language, is_demo)
  VALUES (p_user_id, v_clean_name, v_clean_email, 'en-NG', TRUE)
  ON CONFLICT (id) DO UPDATE SET
    full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name),
    email = COALESCE(NULLIF(public.profiles.email, ''), EXCLUDED.email),
    updated_at = NOW();

  INSERT INTO public.accessibility_preferences (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_settings (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  -- Check if checking account already exists
  SELECT * INTO v_account FROM public.accounts WHERE user_id = p_user_id LIMIT 1;
  IF NOT FOUND THEN
    -- Generate deterministic-length unique 10-digit simulated NUBAN
    v_acct_num := '80' || LPAD((ABS(('x' || SUBSTR(REPLACE(p_user_id::TEXT, '-', ''), 1, 8))::BIT(32)::BIGINT) % 100000000)::TEXT, 8, '0');
    -- Ensure uniqueness if collision ever happens
    WHILE EXISTS (SELECT 1 FROM public.accounts WHERE account_number = v_acct_num) LOOP
      v_acct_num := '80' || LPAD((FLOOR(RANDOM() * 99999999))::BIGINT::TEXT, 8, '0');
    END LOOP;

    INSERT INTO public.accounts (
      user_id, account_number, account_name, currency,
      available_balance_kobo, ledger_balance_kobo, status, is_demo
    ) VALUES (
      p_user_id, v_acct_num, v_clean_name, 'NGN',
      v_opening_kobo, v_opening_kobo, 'active', TRUE
    )
    RETURNING * INTO v_account;

    -- Record balanced opening double-entry transaction
    INSERT INTO public.transactions (
      account_id, user_id, idempotency_key, reference, direction, kind, state,
      amount_kobo, fee_kobo, total_debit_kobo, counterparty_name,
      counterparty_account_number, counterparty_bank_code, narration, category, completed_at
    ) VALUES (
      v_account.id, p_user_id, 'open_' || p_user_id::TEXT,
      'FS-OPEN-' || SUBSTR(REPLACE(p_user_id::TEXT, '-', ''), 1, 8),
      'credit', 'transfer_in', 'successful',
      v_opening_kobo, 0, 0, 'FinSight Opening Demo Deposit',
      '0123456789', '058', 'Simulated demo opening balance', 'Income', NOW()
    )
    RETURNING id INTO v_tx_id;

    UPDATE public.system_accounts
    SET balance_kobo = balance_kobo - v_opening_kobo, updated_at = NOW()
    WHERE id = 'sys_opening_equity'
    RETURNING balance_kobo INTO v_sys_open_bal;

    INSERT INTO public.ledger_entries (transaction_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
    VALUES (v_tx_id, 'sys_opening_equity', 'debit', 'opening', v_opening_kobo, v_sys_open_bal);

    INSERT INTO public.ledger_entries (transaction_id, account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
    VALUES (v_tx_id, v_account.id, 'credit', 'opening', v_opening_kobo, v_opening_kobo);

    -- Default saved Nigerian beneficiaries for testing voice & manual flows
    INSERT INTO public.beneficiaries (user_id, name, alias, account_number, bank_code, is_trusted, last_used_at)
    VALUES
      (p_user_id, 'Amina Yusuf', 'Amina', '0123456789', '058', TRUE, NOW() - INTERVAL '2 days'),
      (p_user_id, 'David Adeyemi', 'David', '0234567891', '044', TRUE, NOW() - INTERVAL '4 days'),
      (p_user_id, 'David Okafor', 'David Brother', '0345678912', '057', TRUE, NOW() - INTERVAL '7 days'),
      (p_user_id, 'Tunde Bakare', 'Tunde', '0789123456', '058', TRUE, NOW() - INTERVAL '10 days')
    ON CONFLICT (user_id, account_number, bank_code) DO NOTHING;

    -- Default monthly budgets & categories
    INSERT INTO public.budgets (user_id, period_label, total_limit_kobo)
    VALUES (p_user_id, 'November 2026', 6500000)
    RETURNING id INTO v_budget_id;

    INSERT INTO public.budget_categories (budget_id, user_id, category, limit_kobo, alert_threshold_percent)
    VALUES
      (v_budget_id, p_user_id, 'Food', 2200000, 80),
      (v_budget_id, p_user_id, 'Bills & Data', 1500000, 80),
      (v_budget_id, p_user_id, 'Transport', 1800000, 80)
    ON CONFLICT (budget_id, category) DO NOTHING;

    -- Default savings goals
    INSERT INTO public.savings_goals (user_id, title, target_kobo, saved_kobo, deadline_label)
    VALUES
      (p_user_id, 'Emergency Cushion', 15000000, 4800000, 'Mar 2027'),
      (p_user_id, 'Assistive Tech Fund', 10000000, 3200000, 'Jun 2027');

    INSERT INTO public.notifications (user_id, category, title, body)
    VALUES (p_user_id, 'incoming', 'Simulated Demo Account Ready', 'Your FinSight cloud demo balance of ₦128,450.00 is ready. Set your 4-digit PIN before sending transfers.');
  END IF;

  RETURN jsonb_build_object(
    'account_id', v_account.id,
    'account_number', v_account.account_number,
    'available_balance_kobo', v_account.available_balance_kobo
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_user_workspace()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: must be signed in';
  END IF;

  SELECT email, raw_user_meta_data->>'full_name'
  INTO v_email, v_name
  FROM auth.users
  WHERE id = v_uid;

  RETURN public.provision_user_workspace(v_uid, v_email, v_name);
END;
$$;

REVOKE ALL ON FUNCTION public.provision_user_workspace(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provision_user_workspace(UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.ensure_user_workspace() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_user_workspace() TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.provision_user_workspace(
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', SPLIT_PART(COALESCE(NEW.email, ''), '@', 1))
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- Prepare Confirmation Session RPC (Authenticated users cannot insert directly)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.prepare_confirmed_transfer(
  p_account_id UUID,
  p_recipient_name TEXT,
  p_recipient_account_number TEXT,
  p_recipient_bank_code TEXT,
  p_amount_kobo BIGINT,
  p_fee_kobo BIGINT,
  p_snapshot_hash TEXT,
  p_narration TEXT DEFAULT 'Transfer'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_account public.accounts%ROWTYPE;
  v_bank public.banks%ROWTYPE;
  v_total BIGINT;
  v_session_id UUID;
  v_expires_at TIMESTAMPTZ := NOW() + INTERVAL '5 minutes';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: authentication required';
  END IF;

  IF p_amount_kobo <= 0 OR p_fee_kobo < 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: invalid amount or fee';
  END IF;

  IF p_recipient_account_number !~ '^\d{10}$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: 10-digit NUBAN account number required';
  END IF;

  SELECT * INTO v_account FROM public.accounts WHERE id = p_account_id;
  IF NOT FOUND OR v_account.user_id <> v_uid THEN
    RAISE EXCEPTION 'FORBIDDEN: account ownership check failed';
  END IF;

  SELECT * INTO v_bank FROM public.banks WHERE code = p_recipient_bank_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: bank code % not found', p_recipient_bank_code;
  END IF;

  v_total := p_amount_kobo + p_fee_kobo;
  IF v_account.available_balance_kobo < v_total THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE: available % is less than required %', v_account.available_balance_kobo, v_total;
  END IF;

  INSERT INTO public.confirmation_sessions (
    user_id, account_id, snapshot_hash, payload, status, expires_at
  ) VALUES (
    v_uid,
    v_account.id,
    p_snapshot_hash,
    jsonb_build_object(
      'recipient_name', COALESCE(NULLIF(TRIM(p_recipient_name), ''), 'Verified Demo Recipient'),
      'recipient_account_number', p_recipient_account_number,
      'recipient_bank_code', v_bank.code,
      'recipient_bank_name', v_bank.short_name,
      'amount_kobo', p_amount_kobo,
      'fee_kobo', p_fee_kobo,
      'total_debit_kobo', v_total,
      'narration', COALESCE(NULLIF(TRIM(p_narration), ''), 'Transfer')
    ),
    'active',
    v_expires_at
  )
  RETURNING id INTO v_session_id;

  RETURN jsonb_build_object(
    'confirmation_session_id', v_session_id,
    'expires_at', v_expires_at,
    'bank_name', v_bank.short_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_confirmed_transfer(UUID, TEXT, TEXT, TEXT, BIGINT, BIGINT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prepare_confirmed_transfer(UUID, TEXT, TEXT, TEXT, BIGINT, BIGINT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.invalidate_confirmation_session(p_session_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.confirmation_sessions
  SET status = 'invalidated'
  WHERE id = p_session_id AND user_id = auth.uid() AND status = 'active';
END;
$$;

REVOKE ALL ON FUNCTION public.invalidate_confirmation_session(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invalidate_confirmation_session(UUID) TO authenticated;

-- ============================================================================
-- Balanced Demo Reset RPC (maintains exact double-entry ledger invariant)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reset_demo_account_ledger(p_user_id UUID)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_account public.accounts%ROWTYPE;
  v_target_kobo BIGINT := 12845000;
  v_delta BIGINT;
  v_tx_id UUID;
  v_sys_open BIGINT;
BEGIN
  SELECT * INTO v_account FROM public.accounts WHERE user_id = p_user_id FOR UPDATE LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: account not found';
  END IF;

  v_delta := v_target_kobo - v_account.ledger_balance_kobo;
  IF v_delta <> 0 THEN
    INSERT INTO public.transactions (
      account_id, user_id, idempotency_key, reference, direction, kind, state,
      amount_kobo, fee_kobo, total_debit_kobo, counterparty_name,
      counterparty_account_number, counterparty_bank_code, narration, category, completed_at
    ) VALUES (
      v_account.id, p_user_id, 'reset_' || gen_random_uuid()::TEXT,
      'FS-RESET-' || SUBSTR(gen_random_uuid()::TEXT, 1, 6),
      CASE WHEN v_delta > 0 THEN 'credit' ELSE 'debit' END,
      CASE WHEN v_delta > 0 THEN 'transfer_in' ELSE 'transfer_out' END,
      'successful',
      ABS(v_delta), 0, CASE WHEN v_delta > 0 THEN 0 ELSE ABS(v_delta) END,
      'FinSight Demo Reset Adjustment', '0123456789', '058', 'Demo balance reset to ₦128,450.00', 'Transfers', NOW()
    )
    RETURNING id INTO v_tx_id;

    IF v_delta > 0 THEN
      UPDATE public.system_accounts SET balance_kobo = balance_kobo - v_delta, updated_at = NOW()
      WHERE id = 'sys_opening_equity' RETURNING balance_kobo INTO v_sys_open;

      INSERT INTO public.ledger_entries (transaction_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
      VALUES (v_tx_id, 'sys_opening_equity', 'debit', 'opening', v_delta, v_sys_open);

      INSERT INTO public.ledger_entries (transaction_id, account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
      VALUES (v_tx_id, v_account.id, 'credit', 'opening', v_delta, v_target_kobo);
    ELSE
      UPDATE public.system_accounts SET balance_kobo = balance_kobo + ABS(v_delta), updated_at = NOW()
      WHERE id = 'sys_opening_equity' RETURNING balance_kobo INTO v_sys_open;

      INSERT INTO public.ledger_entries (transaction_id, account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
      VALUES (v_tx_id, v_account.id, 'debit', 'opening', ABS(v_delta), v_target_kobo);

      INSERT INTO public.ledger_entries (transaction_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
      VALUES (v_tx_id, 'sys_opening_equity', 'credit', 'opening', ABS(v_delta), v_sys_open);
    END IF;

    UPDATE public.accounts
    SET available_balance_kobo = v_target_kobo,
        ledger_balance_kobo = v_target_kobo,
        updated_at = NOW()
    WHERE id = v_account.id;
  END IF;

  RETURN v_target_kobo;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_demo_account_ledger(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_demo_account_ledger(UUID) TO service_role;

-- ============================================================================
-- Atomic Bill Payment RPC (Airtime / Data / Electricity via Edge Function)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.execute_confirmed_bill_payment(
  p_user_id UUID,
  p_account_id UUID,
  p_kind TEXT,
  p_provider_name TEXT,
  p_customer_identifier TEXT,
  p_amount_kobo BIGINT,
  p_narration TEXT,
  p_idempotency_key TEXT,
  p_correlation_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.transactions%ROWTYPE;
  v_account public.accounts%ROWTYPE;
  v_new_balance BIGINT;
  v_bill_bal BIGINT;
  v_tx_id UUID;
  v_reference TEXT;
BEGIN
  IF p_user_id IS NULL OR p_amount_kobo <= 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: invalid bill payment parameters';
  END IF;

  SELECT * INTO v_existing FROM public.transactions
  WHERE idempotency_key = p_idempotency_key AND user_id = p_user_id;
  IF FOUND THEN
    SELECT * INTO v_account FROM public.accounts WHERE id = v_existing.account_id;
    RETURN jsonb_build_object(
      'was_idempotent_replay', TRUE,
      'transaction_id', v_existing.id,
      'reference', v_existing.reference,
      'state', v_existing.state,
      'available_balance_kobo', v_account.available_balance_kobo
    );
  END IF;

  SELECT * INTO v_account FROM public.accounts WHERE id = p_account_id FOR UPDATE;
  IF NOT FOUND OR v_account.user_id <> p_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN: account ownership verification failed';
  END IF;

  IF v_account.available_balance_kobo < p_amount_kobo THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE: available % < required %', v_account.available_balance_kobo, p_amount_kobo;
  END IF;

  v_new_balance := v_account.ledger_balance_kobo - p_amount_kobo;
  v_reference := 'FS-BILL-' || TO_CHAR(NOW(), 'YYMMDDHH24MISS') || '-' || SUBSTR(gen_random_uuid()::TEXT, 1, 5);

  INSERT INTO public.transactions (
    account_id, user_id, idempotency_key, reference, direction, kind, state,
    amount_kobo, fee_kobo, total_debit_kobo, counterparty_name,
    counterparty_account_number, narration, category, correlation_id, completed_at
  ) VALUES (
    v_account.id, p_user_id, p_idempotency_key, v_reference, 'debit', p_kind, 'successful',
    p_amount_kobo, 0, p_amount_kobo, p_provider_name,
    p_customer_identifier, COALESCE(NULLIF(TRIM(p_narration), ''), p_provider_name),
    'Bills & Data', p_correlation_id, NOW()
  )
  RETURNING id INTO v_tx_id;

  INSERT INTO public.ledger_entries (transaction_id, account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
  VALUES (v_tx_id, v_account.id, 'debit', 'principal', p_amount_kobo, v_new_balance);

  UPDATE public.system_accounts SET balance_kobo = balance_kobo + p_amount_kobo, updated_at = NOW()
  WHERE id = 'sys_bill_settlement' RETURNING balance_kobo INTO v_bill_bal;

  INSERT INTO public.ledger_entries (transaction_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
  VALUES (v_tx_id, 'sys_bill_settlement', 'credit', 'clearing', p_amount_kobo, v_bill_bal);

  UPDATE public.accounts
  SET available_balance_kobo = available_balance_kobo - p_amount_kobo,
      ledger_balance_kobo = v_new_balance,
      updated_at = NOW()
  WHERE id = v_account.id;

  RETURN jsonb_build_object(
    'was_idempotent_replay', FALSE,
    'transaction_id', v_tx_id,
    'reference', v_reference,
    'state', 'successful',
    'available_balance_kobo', v_new_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.execute_confirmed_bill_payment(UUID, UUID, TEXT, TEXT, TEXT, BIGINT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.execute_confirmed_bill_payment(UUID, UUID, TEXT, TEXT, TEXT, BIGINT, TEXT, TEXT, TEXT) TO service_role;
