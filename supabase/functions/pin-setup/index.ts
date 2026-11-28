// Supabase Edge Function: pin-setup
// Sets or rotates an authenticated user's 4-digit simulated transaction PIN using server-only PIN_PEPPER.
// Raw PINs and hashes are NEVER logged or returned to the client.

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

  const body = await req.json();
  const pin = String(body.pin ?? '');
  const currentPin = body.currentPin !== undefined ? String(body.currentPin) : undefined;

  if (!/^\d{4}$/.test(pin)) {
    return jsonResponse({ code: 'INVALID_INPUT', message: 'Transaction PIN must be exactly 4 digits' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const userId = authData.user.id;

  const { data: existing } = await adminClient
    .from('transaction_pin_credentials')
    .select('pin_hash, pin_salt')
    .eq('user_id', userId)
    .maybeSingle();

  if (existing && currentPin !== undefined) {
    const oldHash = await hashPin(currentPin, existing.pin_salt, pepper);
    if (oldHash !== existing.pin_hash) {
      return jsonResponse({ code: 'PIN_INVALID', message: 'Current PIN is incorrect' }, 403);
    }
  }

  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const nextHash = await hashPin(pin, salt, pepper);
  const { error: upsertErr } = await adminClient.from('transaction_pin_credentials').upsert(
    {
      user_id: userId,
      pin_hash: nextHash,
      pin_salt: salt,
      failed_attempts: 0,
      locked_until: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );

  if (upsertErr) {
    return jsonResponse({ code: 'INTERNAL_ERROR', message: upsertErr.message }, 500);
  }

  await adminClient.from('security_events').insert({
    user_id: userId,
    event_type: existing ? 'PIN_CHANGED' : 'PIN_CONFIGURED',
    severity: 'info',
  });

  return jsonResponse({ ok: true });
});
