// Supabase Edge Function: demo-reset
// Restores an authenticated demo user's simulated account via balanced double-entry ledger RPC.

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
  const authHeader = req.headers.get('Authorization') ?? '';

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

  const adminClient = createClient(supabaseUrl, serviceKey);
  const { data: profile } = await adminClient
    .from('profiles')
    .select('is_demo')
    .eq('id', authData.user.id)
    .single();

  if (!profile?.is_demo) {
    return jsonResponse({ error: 'Only demo accounts can run demo-reset' }, 403);
  }

  const { data: balanceKobo, error: resetErr } = await adminClient.rpc('reset_demo_account_ledger', {
    p_user_id: authData.user.id,
  });

  if (resetErr) {
    return jsonResponse({ error: resetErr.message }, 400);
  }

  await adminClient.from('audit_records').insert({
    user_id: authData.user.id,
    action: 'DEMO_RESET',
    resource_type: 'account',
    outcome: 'success',
  });

  return jsonResponse({ ok: true, available_balance_kobo: balanceKobo ?? 12_845_000 });
});
