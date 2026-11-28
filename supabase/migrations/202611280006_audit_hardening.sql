-- Audit hardening. Apply the app and PIN Edge Function changes with this migration.
BEGIN;

ALTER TABLE public.transaction_pin_credentials
  ADD COLUMN verification_version UUID NOT NULL DEFAULT gen_random_uuid();

ALTER TABLE public.transactions DROP CONSTRAINT transactions_idempotency_key_key;
ALTER TABLE public.transactions ADD UNIQUE (user_id, idempotency_key);

-- The app has no direct profile writers. Provisioning owns security-relevant flags.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM PUBLIC, anon, authenticated;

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
  v_fee CONSTANT BIGINT := 1000;
  v_payload JSONB;
  v_hash TEXT;
  v_session_id UUID;
  v_expires_at TIMESTAMPTZ := NOW() + INTERVAL '5 minutes';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: authentication required';
  END IF;

  IF p_amount_kobo IS NULL OR p_amount_kobo <= 0 OR p_amount_kobo > 9007199254739991 OR p_fee_kobo IS DISTINCT FROM v_fee THEN
    RAISE EXCEPTION 'INVALID_INPUT: invalid amount or fee';
  END IF;

  IF p_recipient_account_number IS NULL OR p_recipient_account_number !~ '^\d{10}$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: 10-digit NUBAN account number required';
  END IF;

  SELECT * INTO v_account FROM public.accounts WHERE id = p_account_id;
  IF NOT FOUND OR v_account.user_id <> v_uid OR v_account.status <> 'active' THEN
    RAISE EXCEPTION 'FORBIDDEN: account ownership check failed';
  END IF;

  SELECT * INTO v_bank FROM public.banks WHERE code = p_recipient_bank_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: bank code % not found', p_recipient_bank_code;
  END IF;

  v_total := p_amount_kobo + v_fee;
  IF v_account.available_balance_kobo < v_total THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE: available % is less than required %', v_account.available_balance_kobo, v_total;
  END IF;

  -- Keep the legacy RPC argument for request compatibility. Only the server produces the binding.
  v_payload := jsonb_build_object(
      'recipient_name', COALESCE(NULLIF(TRIM(p_recipient_name), ''), 'Verified Demo Recipient'),
      'recipient_account_number', p_recipient_account_number,
      'recipient_bank_code', v_bank.code,
      'recipient_bank_name', v_bank.short_name,
      'amount_kobo', p_amount_kobo,
      'fee_kobo', v_fee,
      'total_debit_kobo', v_total,
      'narration', COALESCE(NULLIF(TRIM(p_narration), ''), 'Transfer')
    );
  v_hash := encode(sha256(convert_to(jsonb_build_array(v_account.id, v_payload)::TEXT, 'UTF8')), 'hex');

  INSERT INTO public.confirmation_sessions (
    user_id, account_id, snapshot_hash, payload, status, expires_at
  ) VALUES (
    v_uid,
    v_account.id,
    v_hash,
    v_payload,
    'active',
    v_expires_at
  )
  RETURNING id INTO v_session_id;

  RETURN jsonb_build_object(
    'confirmation_session_id', v_session_id,
    'expires_at', v_expires_at,
    'bank_name', v_bank.short_name,
    'snapshot_hash', v_hash,
    'payload', v_payload
  );
END;
$$;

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

  -- Lock confirmation session and verify ownership + integrity
  SELECT * INTO v_session
  FROM public.confirmation_sessions
  WHERE id = p_confirmation_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_session.user_id <> p_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN: confirmation session not found or unauthorized';
  END IF;

  IF v_session.snapshot_hash IS DISTINCT FROM p_snapshot_hash THEN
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

  -- Idempotency check
  SELECT * INTO v_existing_tx
  FROM public.transactions
  WHERE idempotency_key = p_idempotency_key AND user_id = p_user_id;

  IF FOUND THEN
    IF v_existing_tx.confirmation_session_id IS DISTINCT FROM v_session.id THEN
      RAISE EXCEPTION 'INVALID_INPUT: idempotency key belongs to another operation';
    END IF;
    SELECT * INTO v_account FROM public.accounts WHERE id = v_existing_tx.account_id;
    RETURN jsonb_build_object(
      'was_idempotent_replay', TRUE,
      'transaction_id', v_existing_tx.id,
      'reference', v_existing_tx.reference,
      'state', v_existing_tx.state,
      'available_balance_kobo', v_account.available_balance_kobo
    );
  END IF;

  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'CONFIRMATION_INVALIDATED: session is not active';
  END IF;
  IF v_session.snapshot_hash IS DISTINCT FROM
    encode(sha256(convert_to(jsonb_build_array(v_session.account_id, v_session.payload)::TEXT, 'UTF8')), 'hex') THEN
    RAISE EXCEPTION 'CONFIRMATION_INVALIDATED: prepare a new review';
  END IF;
  IF clock_timestamp() >= v_session.expires_at THEN
    RAISE EXCEPTION 'CONFIRMATION_EXPIRED: confirmation session expired';
  END IF;

  IF v_account.status <> 'active' THEN
    RAISE EXCEPTION 'FORBIDDEN: account is not active';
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
  IF p_user_id IS NULL OR p_amount_kobo IS NULL OR p_amount_kobo <= 0
    OR p_amount_kobo > 9007199254740991 OR p_kind IS NULL OR p_kind NOT IN ('airtime', 'data', 'electricity') THEN
    RAISE EXCEPTION 'INVALID_INPUT: invalid bill payment parameters';
  END IF;

  SELECT * INTO v_account FROM public.accounts WHERE id = p_account_id FOR UPDATE;
  IF NOT FOUND OR v_account.user_id <> p_user_id OR v_account.status <> 'active' THEN
    RAISE EXCEPTION 'FORBIDDEN: account ownership verification failed';
  END IF;

  SELECT * INTO v_existing FROM public.transactions
  WHERE idempotency_key = p_idempotency_key AND user_id = p_user_id;
  IF FOUND THEN
    IF v_existing.account_id IS DISTINCT FROM p_account_id
      OR v_existing.kind IS DISTINCT FROM p_kind
      OR v_existing.amount_kobo IS DISTINCT FROM p_amount_kobo
      OR v_existing.counterparty_name IS DISTINCT FROM p_provider_name
      OR v_existing.narration IS DISTINCT FROM COALESCE(NULLIF(TRIM(p_narration), ''), p_provider_name)
      OR v_existing.counterparty_account_number IS DISTINCT FROM p_customer_identifier THEN
      RAISE EXCEPTION 'INVALID_INPUT: idempotency key belongs to another operation';
    END IF;
    RETURN jsonb_build_object(
      'was_idempotent_replay', TRUE,
      'transaction_id', v_existing.id,
      'reference', v_existing.reference,
      'state', v_existing.state,
      'available_balance_kobo', v_account.available_balance_kobo
    );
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
  SELECT * INTO v_account FROM public.accounts WHERE user_id = p_user_id AND is_demo LIMIT 1 FOR UPDATE;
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

REVOKE EXECUTE ON FUNCTION public.provision_user_workspace(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reset_demo_account_ledger(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.execute_confirmed_transfer(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.execute_confirmed_bill_payment(UUID, UUID, TEXT, TEXT, TEXT, BIGINT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ensure_user_workspace() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.prepare_confirmed_transfer(UUID, TEXT, TEXT, TEXT, BIGINT, BIGINT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.invalidate_confirmation_session(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reconcile_account_balance(UUID) FROM PUBLIC, anon;

COMMIT;
