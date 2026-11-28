-- Run against an isolated PostgreSQL database with the FinSight migrations applied.
BEGIN;

DO $$
BEGIN
  IF has_table_privilege('authenticated', 'public.profiles', 'UPDATE')
     OR has_function_privilege('authenticated', 'public.execute_confirmed_transfer(uuid,uuid,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.reset_demo_account_ledger(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.execute_confirmed_transfer(uuid,uuid,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected API role privileges';
  END IF;
END;
$$;

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES ('93806726-0000-4000-8000-000000000001', 'audit-ledger@example.invalid', '{"full_name":"Audit Fixture"}');

SELECT set_config('request.jwt.claim.sub', '93806726-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  account UUID;
  preview JSONB;
BEGIN
  SELECT id INTO STRICT account FROM public.accounts;
  preview := public.prepare_confirmed_transfer(account, 'Audit Recipient', '0123456789', '058', 250000, 1000, NULL);
  IF length(preview->>'snapshot_hash') IS DISTINCT FROM 64
     OR (preview #>> '{payload,fee_kobo}')::BIGINT IS DISTINCT FROM 1000
     OR (preview #>> '{payload,total_debit_kobo}')::BIGINT IS DISTINCT FROM 251000 THEN
    RAISE EXCEPTION 'Invalid server review snapshot';
  END IF;
  PERFORM set_config('finsight.audit_preview', preview::TEXT, true);
END;
$$;

RESET ROLE;
SET LOCAL ROLE service_role;

DO $$
DECLARE
  preview JSONB := current_setting('finsight.audit_preview')::JSONB;
  uid UUID := auth.uid();
  confirmation UUID := (preview->>'confirmation_session_id')::UUID;
  snapshot TEXT := preview->>'snapshot_hash';
  first_result JSONB;
  second_result JSONB;
BEGIN
  first_result := public.execute_confirmed_transfer(uid, confirmation, snapshot, 'audit-valid-operation');
  second_result := public.execute_confirmed_transfer(uid, confirmation, snapshot, 'audit-valid-operation');
  IF first_result->>'transaction_id' IS DISTINCT FROM second_result->>'transaction_id'
     OR (second_result->>'was_idempotent_replay')::BOOLEAN IS DISTINCT FROM TRUE
     OR (first_result->>'available_balance_kobo')::BIGINT IS DISTINCT FROM 12594000 THEN
    RAISE EXCEPTION 'Unexpected transfer debit or replay';
  END IF;
END;
$$;

RESET ROLE;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.ledger_entries
    GROUP BY transaction_id
    HAVING SUM(CASE WHEN entry_type = 'credit' THEN amount_kobo ELSE -amount_kobo END) <> 0
  ) THEN
    RAISE EXCEPTION 'Unbalanced transaction ledger';
  END IF;
END;
$$;

ROLLBACK;
