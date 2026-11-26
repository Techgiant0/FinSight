// Supabase Edge Function: demo-reset
// Restores an authenticated demo user's simulated account safely without raw DB edits.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const { data: profile } = await adminClient
    .from('profiles')
    .select('is_demo')
    .eq('id', authData.user.id)
    .single();

  if (!profile?.is_demo) {
    return new Response(JSON.stringify({ error: 'Only demo accounts can run demo-reset' }), { status: 403 });
  }

  await adminClient
    .from('accounts')
    .update({
      available_balance_kobo: 12_845_000,
      ledger_balance_kobo: 12_845_000,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', authData.user.id);

  await adminClient.from('audit_records').insert({
    user_id: authData.user.id,
    action: 'DEMO_RESET',
    resource_type: 'account',
    outcome: 'success',
  });

  return new Response(JSON.stringify({ ok: true, available_balance_kobo: 12_845_000 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});

