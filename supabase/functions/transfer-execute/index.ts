// Supabase Edge Function: transfer-execute
// Verifies transaction PIN server-side, enforces lockout, and executes atomic ledger RPC.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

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
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const pepper = Deno.env.get('PIN_PEPPER') ?? 'dev-pepper-change-in-prod';
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) {
    return new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'Authentication required' }), { status: 401 });
  }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const body = await req.json();
  const { confirmationSessionId, snapshotHash, idempotencyKey, correlationId, pin } = body;

  if (!confirmationSessionId || !snapshotHash || !idempotencyKey || !/^\d{4}$/.test(String(pin ?? ''))) {
    return new Response(JSON.stringify({ code: 'INVALID_INPUT', message: 'Missing confirmation or invalid PIN format' }), { status: 400 });
  }

  const userId = authData.user.id;
  const { data: cred } = await adminClient
    .from('transaction_pin_credentials')
    .select('pin_hash, pin_salt, failed_attempts, locked_until')
    .eq('user_id', userId)
    .single();

  if (!cred) {
    return new Response(JSON.stringify({ code: 'PIN_NOT_CONFIGURED', message: 'Transaction PIN has not been set up' }), { status: 403 });
  }

  if (cred.locked_until && new Date(cred.locked_until).getTime() > Date.now()) {
    return new Response(JSON.stringify({ code: 'PIN_LOCKED', message: 'PIN temporarily locked due to failed attempts' }), { status: 423 });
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

    return new Response(
      JSON.stringify({
        code: lockedUntil ? 'PIN_LOCKED' : 'PIN_INVALID',
        message: lockedUntil ? 'PIN locked for 5 minutes' : 'Incorrect transaction PIN',
      }),
      { status: 403 },
    );
  }

  // Reset failed attempts on valid PIN
  await adminClient
    .from('transaction_pin_credentials')
    .update({ failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() })
    .eq('user_id', userId);

  const { data: result, error: rpcError } = await adminClient.rpc('execute_confirmed_transfer', {
    p_user_id: userId,
    p_confirmation_session_id: confirmationSessionId,
    p_snapshot_hash: snapshotHash,
    p_idempotency_key: idempotencyKey,
    p_correlation_id: correlationId ?? null,
  });

  if (rpcError) {
    return new Response(JSON.stringify({ code: 'TRANSFER_REJECTED', message: rpcError.message }), { status: 400 });
  }

  return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
});

