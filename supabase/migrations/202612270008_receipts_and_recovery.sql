-- Keep historical receipts untouched. Only new notices carry a transaction link.
BEGIN;
ALTER TABLE public.notifications ADD COLUMN transaction_id UUID REFERENCES public.transactions(id);
CREATE UNIQUE INDEX notifications_transaction ON public.notifications(transaction_id) WHERE transaction_id IS NOT NULL;
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE(is_read) ON public.notifications TO authenticated;
-- Supabase projects may have additional default grants. Financial rows are RPC-only.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.accounts,
  public.transactions, public.ledger_entries, public.confirmation_sessions,
  public.banks, public.security_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.account_lookup_attempts FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.has_transaction_pin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$ SELECT EXISTS (SELECT 1 FROM public.transaction_pin_credentials WHERE user_id=auth.uid()) $$;
REVOKE ALL ON FUNCTION public.has_transaction_pin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_transaction_pin() TO authenticated;

-- Savings here tracks progress only. Apply increments in one row lock, never move account money.
CREATE FUNCTION public.record_goal_progress(p_goal_id UUID, p_amount_kobo BIGINT)
RETURNS public.savings_goals LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  goal public.savings_goals;
BEGIN
  IF p_amount_kobo IS NULL OR p_amount_kobo NOT BETWEEN 1 AND 9007199254740991 THEN
    RAISE EXCEPTION 'INVALID_INPUT: enter a positive amount';
  END IF;
  UPDATE public.savings_goals SET saved_kobo=saved_kobo+p_amount_kobo
  WHERE user_id=auth.uid() AND id=p_goal_id AND saved_kobo <= 9007199254740991-p_amount_kobo
  RETURNING * INTO goal;
  IF NOT FOUND THEN RAISE EXCEPTION 'Goal unavailable'; END IF;
  RETURN goal;
END;
$$;
REVOKE ALL ON FUNCTION public.record_goal_progress(UUID,BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_goal_progress(UUID,BIGINT) TO authenticated;

-- Keep notifications and bill receipts in the same commit.
CREATE FUNCTION public.notify_simulated_bill() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.notifications(user_id,transaction_id,category,title,body)
  VALUES (NEW.user_id, NEW.id, 'outgoing', 'Simulated payment completed',
    NEW.counterparty_name || ' payment. Ref: ' || NEW.reference || '.');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_simulated_bill() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_simulated_bill AFTER INSERT ON public.transactions FOR EACH ROW
  WHEN (NEW.state='successful' AND NEW.kind IN ('airtime','data','electricity'))
  EXECUTE FUNCTION public.notify_simulated_bill();

CREATE OR REPLACE FUNCTION public.resolve_finsight_recipient(p_account_number TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_recent_attempts INTEGER;
  v_acct public.accounts%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: authentication required';
  END IF;

  IF p_account_number IS NULL OR p_account_number !~ '^\d{10}$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: 10-digit NUBAN account number required';
  END IF;

  -- Serialize per caller so concurrent requests share the same quota.
  PERFORM 1 FROM public.profiles WHERE id = v_uid FOR UPDATE;
  -- Prune old lookup attempts & throttle to prevent automated account enumeration
  DELETE FROM public.account_lookup_attempts
  WHERE user_id = v_uid AND attempted_at < NOW() - INTERVAL '5 minutes';

  INSERT INTO public.account_lookup_attempts (user_id) VALUES (v_uid);

  SELECT COUNT(*) INTO v_recent_attempts
  FROM public.account_lookup_attempts
  WHERE user_id = v_uid AND attempted_at >= NOW() - INTERVAL '60 seconds';

  IF v_recent_attempts > 15 THEN
    RAISE EXCEPTION 'RATE_LIMITED: Too many account lookups. Please wait a minute before trying again.';
  END IF;

  SELECT * INTO v_acct
  FROM public.accounts
  WHERE account_number = p_account_number
  LIMIT 1;

  IF NOT FOUND OR v_acct.status <> 'active' THEN
    RETURN jsonb_build_object('found', FALSE);
  END IF;

  RETURN jsonb_build_object(
    'found', TRUE,
    'is_self', (v_acct.user_id = v_uid),
    'account_name', v_acct.account_name,
    'account_number', v_acct.account_number,
    'bank_code', '999001',
    'bank_name', 'FinSight'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_finsight_recipient(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_finsight_recipient(TEXT) TO authenticated;

-- 4. Update prepare_confirmed_transfer: ₦0.00 fee for FinSight ('999001'), authoritative recipient verification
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
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_account public.accounts%ROWTYPE;
  v_bank public.banks%ROWTYPE;
  v_lookup JSONB;
  v_is_internal BOOLEAN;
  v_fee BIGINT;
  v_total BIGINT;
  v_resolved_name TEXT;
  v_payload JSONB;
  v_hash TEXT;
  v_session_id UUID;
  v_expires_at TIMESTAMPTZ := NOW() + INTERVAL '5 minutes';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: authentication required';
  END IF;

  IF p_recipient_account_number IS NULL OR p_recipient_account_number !~ '^\d{10}$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: 10-digit NUBAN account number required';
  END IF;

  SELECT * INTO v_account FROM public.accounts WHERE id = p_account_id;
  IF NOT FOUND OR v_account.user_id <> v_uid OR v_account.status <> 'active' THEN
    RAISE EXCEPTION 'FORBIDDEN: account ownership check failed';
  END IF;

  SELECT * INTO v_bank FROM public.banks WHERE code = p_recipient_bank_code AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: bank code % not found', p_recipient_bank_code;
  END IF;

  v_is_internal := (v_bank.code = '999001');
  v_fee := CASE WHEN v_is_internal THEN 0 ELSE 1000 END;

  IF p_amount_kobo IS NULL OR p_amount_kobo <= 0 OR p_amount_kobo > 9007199254739991 OR p_fee_kobo IS DISTINCT FROM v_fee THEN
    RAISE EXCEPTION 'INVALID_INPUT: invalid amount or fee';
  END IF;

  v_total := p_amount_kobo + v_fee;
  IF v_account.available_balance_kobo < v_total THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE: check your available balance';
  END IF;
  IF v_is_internal THEN
    -- Missing numbers must consume quota too. Raising here would roll back the attempt.
    v_lookup := public.resolve_finsight_recipient(p_recipient_account_number);
    IF NOT (v_lookup->>'found')::BOOLEAN THEN
      RETURN jsonb_build_object('error', 'Recipient unavailable');
    END IF;
    IF (v_lookup->>'is_self')::BOOLEAN THEN
      RAISE EXCEPTION 'INVALID_INPUT: You cannot transfer to your own FinSight account';
    END IF;
    v_resolved_name := v_lookup->>'account_name';
  ELSE
    v_resolved_name := COALESCE(NULLIF(TRIM(p_recipient_name), ''), 'Verified Demo Recipient');
  END IF;

  v_payload := jsonb_build_object(
    'recipient_name', v_resolved_name,
    'recipient_account_number', p_recipient_account_number,
    'recipient_bank_code', v_bank.code,
    'recipient_bank_name', v_bank.short_name,
    'amount_kobo', p_amount_kobo,
    'fee_kobo', v_fee,
    'total_debit_kobo', v_total,
    'narration', COALESCE(NULLIF(TRIM(p_narration), ''), 'Transfer'),
    'is_internal_finsight', v_is_internal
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

-- 5. Update execute_confirmed_transfer: atomic P2P debit+credit with deadlock-safe ordered row locking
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
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_existing_tx public.transactions%ROWTYPE;
  v_session public.confirmation_sessions%ROWTYPE;
  v_account public.accounts%ROWTYPE;
  v_recipient_acct public.accounts%ROWTYPE;
  v_recipient_acct_id UUID;
  v_clearing_bal BIGINT;
  v_fee_bal BIGINT;
  v_amount BIGINT;
  v_fee BIGINT;
  v_total BIGINT;
  v_new_balance BIGINT;
  v_recipient_new_balance BIGINT;
  v_tx_id UUID;
  v_recipient_tx_id UUID;
  v_reference TEXT;
  v_recipient_name TEXT;
  v_recipient_account TEXT;
  v_recipient_bank TEXT;
  v_narration TEXT;
  v_is_internal BOOLEAN;
  v_amount_display TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: user_id is required';
  END IF;

  IF NULLIF(trim(p_idempotency_key), '') IS NULL OR length(p_idempotency_key) > 128 THEN
    RAISE EXCEPTION 'INVALID_INPUT: valid request key required';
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

  v_recipient_bank := v_session.payload->>'recipient_bank_code';
  v_recipient_account := v_session.payload->>'recipient_account_number';
  v_is_internal := (v_recipient_bank = '999001');

  IF v_is_internal THEN
    SELECT id INTO v_recipient_acct_id
    FROM public.accounts
    WHERE account_number = v_recipient_account
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: internal FinSight recipient account not found';
    END IF;
    IF v_recipient_acct_id = v_session.account_id THEN
      RAISE EXCEPTION 'INVALID_INPUT: cannot transfer to own account';
    END IF;

    -- Lock sender & recipient accounts in canonical UUID order to prevent deadlocks
    PERFORM 1 FROM public.accounts
    WHERE id IN (v_session.account_id, v_recipient_acct_id)
    ORDER BY id ASC
    FOR UPDATE;

    SELECT * INTO v_account FROM public.accounts WHERE id = v_session.account_id;
    SELECT * INTO v_recipient_acct FROM public.accounts WHERE id = v_recipient_acct_id;
  ELSE
    SELECT * INTO v_account
    FROM public.accounts
    WHERE id = v_session.account_id
    FOR UPDATE;
  END IF;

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

  IF v_is_internal AND (v_recipient_acct.status IS DISTINCT FROM 'active'
      OR v_recipient_acct.user_id = p_user_id
      OR v_recipient_acct.account_number IS DISTINCT FROM v_recipient_account
      OR v_recipient_acct.account_name IS DISTINCT FROM (v_session.payload->>'recipient_name')) THEN
    RAISE EXCEPTION 'CONFIRMATION_INVALIDATED: verify recipient again';
  END IF;

  v_amount := (v_session.payload->>'amount_kobo')::BIGINT;
  v_fee := COALESCE((v_session.payload->>'fee_kobo')::BIGINT, 0);
  v_total := v_amount + v_fee;

  IF v_amount IS NULL OR v_amount <= 0 OR v_fee IS DISTINCT FROM (CASE WHEN v_is_internal THEN 0 ELSE 1000 END)
    OR (v_is_internal AND v_recipient_acct.ledger_balance_kobo > 9007199254740991 - v_amount) THEN
    RAISE EXCEPTION 'INVALID_INPUT: invalid transaction amount or fee';
  END IF;

  IF v_account.available_balance_kobo < v_total OR v_account.ledger_balance_kobo < v_total THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE: balance % less than total debit %', v_account.available_balance_kobo, v_total;
  END IF;

  v_recipient_name := CASE WHEN v_is_internal THEN v_recipient_acct.account_name ELSE v_session.payload->>'recipient_name' END;
  v_narration := COALESCE(v_session.payload->>'narration', 'Transfer');
  v_reference := 'FS-' || TO_CHAR(NOW(), 'YYMMDDHH24MISS') || '-' || SUBSTR(gen_random_uuid()::TEXT, 1, 6);
  v_amount_display := '₦' || TO_CHAR(v_amount / 100.0, 'FM999,999,999,999,990.00');

  -- Consume confirmation session (single-use)
  UPDATE public.confirmation_sessions
  SET status = 'used', used_at = NOW()
  WHERE id = v_session.id;

  -- Insert authoritative outgoing debit transaction for sender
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

  IF v_is_internal THEN
    -- Internal P2P atomic double-entry (each transaction balances to 0 per transaction_id;
    -- clearing nets to 0 across the matched debit+credit pair)
    v_new_balance := v_account.ledger_balance_kobo - v_amount;
    v_recipient_new_balance := v_recipient_acct.ledger_balance_kobo + v_amount;

    INSERT INTO public.transactions (
      account_id, user_id, idempotency_key, reference, direction, kind, state,
      amount_kobo, fee_kobo, total_debit_kobo, counterparty_name,
      counterparty_account_number, counterparty_bank_code, narration,
      category, confirmation_session_id, correlation_id, completed_at
    ) VALUES (
      v_recipient_acct.id, v_recipient_acct.user_id, 'in_' || v_tx_id::TEXT, v_reference || '-CR',
      'credit', 'transfer_in', 'successful',
      v_amount, 0, 0, v_account.account_name,
      v_account.account_number, '999001', v_narration,
      'Transfers', NULL, p_correlation_id, NOW()
    )
    RETURNING id INTO v_recipient_tx_id;

    UPDATE public.system_accounts
    SET balance_kobo = balance_kobo + v_amount, updated_at = NOW()
    WHERE id = 'sys_nibss_clearing'
    RETURNING balance_kobo INTO v_clearing_bal;

    INSERT INTO public.ledger_entries (transaction_id, account_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
    VALUES
      (v_tx_id, v_account.id, NULL, 'debit', 'principal', v_amount, v_new_balance),
      (v_tx_id, NULL, 'sys_nibss_clearing', 'credit', 'clearing', v_amount, v_clearing_bal);

    UPDATE public.system_accounts
    SET balance_kobo = balance_kobo - v_amount, updated_at = NOW()
    WHERE id = 'sys_nibss_clearing'
    RETURNING balance_kobo INTO v_clearing_bal;

    INSERT INTO public.ledger_entries (transaction_id, account_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
    VALUES
      (v_recipient_tx_id, NULL, 'sys_nibss_clearing', 'debit', 'clearing', v_amount, v_clearing_bal),
      (v_recipient_tx_id, v_recipient_acct.id, NULL, 'credit', 'principal', v_amount, v_recipient_new_balance);

    UPDATE public.accounts
    SET available_balance_kobo = available_balance_kobo - v_amount,
        ledger_balance_kobo = v_new_balance,
        updated_at = NOW()
    WHERE id = v_account.id;

    UPDATE public.accounts
    SET available_balance_kobo = available_balance_kobo + v_amount,
        ledger_balance_kobo = v_recipient_new_balance,
        updated_at = NOW()
    WHERE id = v_recipient_acct.id;

    INSERT INTO public.notifications (user_id, category, title, body, transaction_id) VALUES
      (
        p_user_id,
        'outgoing',
        'Simulated FinSight Transfer Sent',
        'You sent ' || v_amount_display || ' to ' || v_recipient_name || ' (' || v_recipient_account || ') at ₦0.00 fee. Ref: ' || v_reference || '.', v_tx_id
      ),
      (
        v_recipient_acct.user_id,
        'incoming',
        'Simulated FinSight Transfer Received',
        v_account.account_name || ' (' || v_account.account_number || ') sent you ' || v_amount_display || '. Ref: ' || v_reference || '-CR.', v_recipient_tx_id
      );
  ELSE
    -- External simulated bank transfer: debit customer -> system clearing + fee revenue
    v_new_balance := v_account.ledger_balance_kobo - v_amount;
    INSERT INTO public.ledger_entries (transaction_id, account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
    VALUES (v_tx_id, v_account.id, 'debit', 'principal', v_amount, v_new_balance);

    UPDATE public.system_accounts SET balance_kobo = balance_kobo + v_amount, updated_at = NOW()
    WHERE id = 'sys_nibss_clearing' RETURNING balance_kobo INTO v_clearing_bal;

    INSERT INTO public.ledger_entries (transaction_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
    VALUES (v_tx_id, 'sys_nibss_clearing', 'credit', 'clearing', v_amount, v_clearing_bal);

    IF v_fee > 0 THEN
      v_new_balance := v_new_balance - v_fee;
      INSERT INTO public.ledger_entries (transaction_id, account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
      VALUES (v_tx_id, v_account.id, 'debit', 'fee', v_fee, v_new_balance);

      UPDATE public.system_accounts SET balance_kobo = balance_kobo + v_fee, updated_at = NOW()
      WHERE id = 'sys_fee_revenue' RETURNING balance_kobo INTO v_fee_bal;

      INSERT INTO public.ledger_entries (transaction_id, system_account_id, entry_type, bucket, amount_kobo, balance_after_kobo)
      VALUES (v_tx_id, 'sys_fee_revenue', 'credit', 'fee', v_fee, v_fee_bal);
    END IF;

    UPDATE public.accounts
    SET available_balance_kobo = available_balance_kobo - v_total,
        ledger_balance_kobo = v_new_balance,
        updated_at = NOW()
    WHERE id = v_account.id;

    INSERT INTO public.notifications (user_id, category, title, body, transaction_id)
    VALUES (
      p_user_id,
      'outgoing',
      'Simulated Transfer Sent',
      'Sent ' || v_amount_display || ' to ' || v_recipient_name || ' (' || v_recipient_account || '). Ref: ' || v_reference || '.', v_tx_id
    );
  END IF;

  INSERT INTO public.audit_records (user_id, action, resource_type, resource_id, correlation_id, outcome, details)
  VALUES (
    p_user_id,
    'TRANSFER_EXECUTED',
    'transaction',
    v_tx_id::TEXT,
    p_correlation_id,
    'success',
    jsonb_build_object('reference', v_reference, 'amount_kobo', v_amount, 'fee_kobo', v_fee, 'is_internal_finsight', v_is_internal)
  );

  RETURN jsonb_build_object(
    'was_idempotent_replay', FALSE,
    'transaction_id', v_tx_id,
    'reference', v_reference,
    'state', 'successful',
    'available_balance_kobo', v_new_balance,
    'is_internal_finsight', v_is_internal
  );
END;
$$;

REVOKE ALL ON FUNCTION public.execute_confirmed_transfer(UUID,UUID,TEXT,TEXT,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.execute_confirmed_transfer(UUID,UUID,TEXT,TEXT,TEXT) TO service_role;
COMMIT;
