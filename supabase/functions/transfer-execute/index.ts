// Supabase Edge Function: transfer-execute
// Verifies transaction PIN server-side using PBKDF2 + PIN_PEPPER, enforces lockout,
// executes atomic ledger RPCs (transfer or bill payment), and optionally saves beneficiary.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { verifyTransactionPin } from '../_shared/transaction-pin.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const apiKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const pepper = Deno.env.get('PIN_PEPPER') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!pepper) {
    return jsonResponse({ code: 'SERVER_MISCONFIGURED', message: 'PIN_PEPPER secret missing on server' }, 500);
  }
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
  }

  const token = authHeader.slice(7).trim();
  const userClient = createClient(supabaseUrl, apiKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) {
    return jsonResponse({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse({ code: 'INVALID_INPUT', message: 'Expected a JSON object' }, 400);
  }
  const { action = 'transfer', pin, idempotencyKey, correlationId } = body;

  if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > 128 ||
      typeof pin !== 'string' || !/^\d{4}$/.test(pin) || !['bill', 'transfer'].includes(action)) {
    return jsonResponse({ code: 'INVALID_INPUT', message: 'Valid 4-digit PIN and idempotency key required' }, 400);
  }

  const validText = (value: unknown, max: number) =>
    typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  if ((correlationId != null && !validText(correlationId, 128)) ||
      (action === 'transfer' && (!validText(body.confirmationSessionId, 128) ||
       !validText(body.snapshotHash, 256) || (body.saveBeneficiary != null && typeof body.saveBeneficiary !== 'boolean'))) ||
      (action === 'bill' && (!validText(body.accountId, 128) || !['airtime', 'data', 'electricity'].includes(body.kind) ||
       !validText(body.providerName, 100) || !validText(body.customerIdentifier, 64) ||
       (body.narration != null && (typeof body.narration !== 'string' || body.narration.length > 240)) ||
       !Number.isSafeInteger(body.amountKobo) || body.amountKobo <= 0))) {
    return jsonResponse({ code: 'INVALID_INPUT', message: 'Review transaction details and try again.' }, 400);
  }
  const userId = authData.user.id;
  const verification = await verifyTransactionPin(adminClient, userId, pin, pepper);
  if (!verification.ok) {
    if (verification.code === 'PIN_INVALID' || verification.code === 'PIN_LOCKED') {
      await adminClient.from('security_events').insert({
        user_id: userId,
        event_type: verification.code === 'PIN_LOCKED' ? 'PIN_LOCKED' : 'PIN_FAILED',
        severity: verification.code === 'PIN_LOCKED' ? 'high' : 'warning',
        correlation_id: typeof correlationId === 'string' ? correlationId.slice(0, 128) : null,
      });
    }
    return jsonResponse({ code: verification.code, message: verification.message }, verification.status);
  }

  if (action === 'bill') {
    const { accountId, kind, providerName, customerIdentifier, amountKobo, narration } = body;
    if (!accountId || !kind || !providerName || !customerIdentifier || !Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
      return jsonResponse({ code: 'INVALID_INPUT', message: 'Missing bill payment fields' }, 400);
    }

    const { data: billResult, error: billErr } = await adminClient.rpc('execute_confirmed_bill_payment', {
      p_user_id: userId,
      p_account_id: accountId,
      p_kind: kind,
      p_provider_name: providerName,
      p_customer_identifier: customerIdentifier,
      p_amount_kobo: amountKobo,
      p_narration: narration ?? `${providerName} payment`,
      p_idempotency_key: idempotencyKey,
      p_correlation_id: correlationId ?? null,
    });

    if (billErr) {
      return jsonResponse({ code: 'TRANSFER_REJECTED', message: billErr.message }, 400);
    }
    return jsonResponse(billResult, 200);
  }

  const { confirmationSessionId, snapshotHash, saveBeneficiary } = body;
  if (!confirmationSessionId || !snapshotHash) {
    return jsonResponse({ code: 'INVALID_INPUT', message: 'Missing confirmation session or snapshot hash' }, 400);
  }

  const { data: result, error: rpcError } = await adminClient.rpc('execute_confirmed_transfer', {
    p_user_id: userId,
    p_confirmation_session_id: confirmationSessionId,
    p_snapshot_hash: snapshotHash,
    p_idempotency_key: idempotencyKey,
    p_correlation_id: correlationId ?? null,
  });

  if (rpcError) {
    return jsonResponse({ code: 'TRANSFER_REJECTED', message: rpcError.message }, 400);
  }

  if (saveBeneficiary && !result?.was_idempotent_replay) {
    const { data: sess } = await adminClient
      .from('confirmation_sessions')
      .select('payload')
      .eq('id', confirmationSessionId)
      .eq('user_id', userId)
      .single();

    if (sess?.payload) {
      await adminClient.from('beneficiaries').upsert(
        {
          user_id: userId,
          name: sess.payload.recipient_name,
          account_number: sess.payload.recipient_account_number,
          bank_code: sess.payload.recipient_bank_code,
          is_trusted: true,
          last_used_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,account_number,bank_code' },
      );
    }
  }

  return jsonResponse(result, 200);
});
