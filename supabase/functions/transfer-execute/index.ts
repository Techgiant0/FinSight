// Supabase Edge Function: transfer-execute
// Verifies transaction PIN server-side using PBKDF2 + PIN_PEPPER, enforces lockout,
// executes atomic ledger RPCs (transfer or bill payment), and optionally saves beneficiary.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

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

async function hashPin(pin: string, salt: string, pepper: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(`${pin}:${pepper}`), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100_000, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const apiKey = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';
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
  const body = await req.json();
  const { action = 'transfer', pin, idempotencyKey, correlationId } = body;

  if (!idempotencyKey || !/^\d{4}$/.test(String(pin ?? ''))) {
    return jsonResponse({ code: 'INVALID_INPUT', message: 'Valid 4-digit PIN and idempotency key required' }, 400);
  }

  const userId = authData.user.id;
  const { data: cred } = await adminClient
    .from('transaction_pin_credentials')
    .select('pin_hash, pin_salt, failed_attempts, locked_until')
    .eq('user_id', userId)
    .single();

  if (!cred) {
    return jsonResponse({ code: 'PIN_NOT_CONFIGURED', message: 'Please set up your 4-digit transaction PIN first' }, 403);
  }

  if (cred.locked_until && new Date(cred.locked_until).getTime() > Date.now()) {
    return jsonResponse({ code: 'PIN_LOCKED', message: 'PIN temporarily locked due to failed attempts' }, 423);
  }

  const candidateHash = await hashPin(String(pin), cred.pin_salt, pepper);
  if (candidateHash !== cred.pin_hash) {
    const nextAttempts = cred.failed_attempts + 1;
    const lockedUntil = nextAttempts >= 3 ? new Date(Date.now() + 5 * 60 * 1000).toISOString() : null;
    await adminClient
      .from('transaction_pin_credentials')
      .update({ failed_attempts: nextAttempts, locked_until: lockedUntil, updated_at: new Date().toISOString() })
      .eq('user_id', userId);

    await adminClient.from('security_events').insert({
      user_id: userId,
      event_type: lockedUntil ? 'PIN_LOCKED' : 'PIN_FAILED',
      severity: lockedUntil ? 'high' : 'warning',
      correlation_id: correlationId ?? null,
    });

    return jsonResponse(
      {
        code: lockedUntil ? 'PIN_LOCKED' : 'PIN_INVALID',
        message: lockedUntil ? 'PIN locked for 5 minutes' : 'Incorrect transaction PIN',
      },
      lockedUntil ? 423 : 403,
    );
  }

  // Reset failed attempts on valid PIN
  await adminClient
    .from('transaction_pin_credentials')
    .update({ failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() })
    .eq('user_id', userId);

  if (action === 'bill') {
    const { accountId, kind, providerName, customerIdentifier, amountKobo, narration } = body;
    if (!accountId || !kind || !providerName || !customerIdentifier || !amountKobo) {
      return jsonResponse({ code: 'INVALID_INPUT', message: 'Missing bill payment fields' }, 400);
    }

    const { data: billResult, error: billErr } = await adminClient.rpc('execute_confirmed_bill_payment', {
      p_user_id: userId,
      p_account_id: accountId,
      p_kind: kind,
      p_provider_name: providerName,
      p_customer_identifier: customerIdentifier,
      p_amount_kobo: Number(amountKobo),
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
