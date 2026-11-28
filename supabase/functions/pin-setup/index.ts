// Supabase Edge Function: pin-setup
// Sets or rotates an authenticated user's 4-digit simulated transaction PIN using server-only PIN_PEPPER.
// Raw PINs and hashes are NEVER logged or returned to the client.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { hashPin, verifyTransactionPin } from '../_shared/transaction-pin.ts';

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
    return jsonResponse({ error: 'PIN_PEPPER secret missing on server' }, 500);
  }
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const token = authHeader.slice(7).trim();
  const userClient = createClient(supabaseUrl, apiKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse({ code: 'INVALID_INPUT', message: 'Expected a JSON object' }, 400);
  }
  const { pin, currentPin } = body;

  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) {
    return jsonResponse({ code: 'INVALID_INPUT', message: 'Transaction PIN must be exactly 4 digits' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const userId = authData.user.id;

  const { data: existing, error: lookupError } = await adminClient
    .from('transaction_pin_credentials')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (lookupError) return jsonResponse({ code: 'INTERNAL_ERROR', message: 'Could not check PIN status' }, 503);

  let credentialVersion: string | undefined;
  if (existing) {
    if (typeof currentPin !== 'string' || !/^\d{4}$/.test(currentPin)) {
      return jsonResponse({ code: 'PIN_REQUIRED', message: 'Enter your current PIN to change it' }, 403);
    }
    const verification = await verifyTransactionPin(adminClient, userId, currentPin, pepper);
    if (!verification.ok) {
      return jsonResponse({ code: verification.code, message: verification.message }, verification.status);
    }
    credentialVersion = verification.credentialVersion;
  }

  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const nextHash = await hashPin(pin, salt, pepper);
  const values = {
    user_id: userId,
    pin_hash: nextHash,
    pin_salt: salt,
    failed_attempts: 0,
    locked_until: null,
    verification_version: crypto.randomUUID(),
    updated_at: new Date().toISOString(),
  };
  const credentials = adminClient.from('transaction_pin_credentials');
  if (credentialVersion) {
    const { data, error } = await credentials.update(values)
      .eq('user_id', userId)
      .eq('verification_version', credentialVersion)
      .select('user_id')
      .maybeSingle();
    if (error || !data) return jsonResponse({ code: 'PIN_UPDATE_FAILED', message: 'PIN status changed. Try again.' }, 409);
  } else {
    const { error } = await credentials.insert(values);
    if (error) return jsonResponse({ code: 'PIN_SETUP_FAILED', message: 'Could not set a new PIN. Try changing your current PIN.' }, 409);
  }

  await adminClient.from('security_events').insert({
    user_id: userId,
    event_type: existing ? 'PIN_CHANGED' : 'PIN_CONFIGURED',
    severity: 'info',
  });

  return jsonResponse({ ok: true });
});
