// Supabase Edge Function: gemini-assistant
// Acts as a strict security boundary between the mobile client and Google Gemini.
// Never sends PINs, passwords, OTPs, tokens, or raw account secrets to Gemini.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_TOOLS = new Set([
  'getAccountBalance',
  'getTransactionHistory',
  'prepareTransfer',
  'getSpendingSummary',
  'explainFinancialTerm',
  'navigateToScreen',
]);

const rateMap = new Map<string, { count: number; windowStartMs: number }>();

function checkRateLimit(userId: string, limitPerMin: number): boolean {
  const now = Date.now();
  const entry = rateMap.get(userId);
  if (!entry || now - entry.windowStartMs > 60_000) {
    rateMap.set(userId, { count: 1, windowStartMs: now });
    return true;
  }
  if (entry.count >= limitPerMin) return false;
  entry.count += 1;
  return true;
}

function redactSensitiveTokens(text: string): string {
  // Strip any accidental 10-digit account numbers or 4-digit PIN patterns from free text
  return text
    .replace(/\bpin\s*(?:is|:)?\s*\d{4}\b/gi, '[REDACTED_PIN]')
    .replace(/\b\d{10}\b/g, '[REDACTED_ACCOUNT]')
    .slice(0, 600);
}

Deno.serve(async (req) => {
  const startedAt = Date.now();
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const maxPerMin = Number(Deno.env.get('FINSIGHT_AI_MAX_REQUESTS_PER_MINUTE') ?? '15');
  if (!checkRateLimit(authData.user.id, maxPerMin)) {
    return new Response(
      JSON.stringify({
        replyText: 'You have made several AI requests in a row. Please wait a moment or use quick manual actions.',
        toolCalls: [],
        isFallback: true,
        providerLabel: 'Rate-Limit Guard',
        latencyMs: Date.now() - startedAt,
      }),
      { status: 429, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const body = await req.json();
  const utterance = redactSensitiveTokens(String(body.utterance ?? ''));
  const currentScreenTitle = String(body.currentScreenTitle ?? 'Home Dashboard').slice(0, 80);
  const availableActions = Array.isArray(body.availableScreenActions)
    ? body.availableScreenActions.slice(0, 10).map(String)
    : [];
  const supportedCapabilities = new Set<string>(
    Array.isArray(body.supportedCapabilities) ? body.supportedCapabilities.map(String) : [],
  );

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const geminiModel = Deno.env.get('GEMINI_MODEL') ?? 'gemini-2.5-flash';

  if (!geminiKey) {
    return new Response(
      JSON.stringify({
        replyText:
          'Live Gemini AI is not configured on this server yet. Scripted accessibility commands remain active.',
        toolCalls: [],
        isFallback: true,
        providerLabel: 'Scripted Fallback (No GEMINI_API_KEY)',
        latencyMs: Date.now() - startedAt,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const systemInstruction = [
    'You are FinSight, a calm, clear Nigerian financial accessibility assistant for blind and low-vision users.',
    'Understand Nigerian English and Nigerian Pidgin (e.g. "five K", "how much remain").',
    'NEVER invent balances, transactions, or recipient details. NEVER execute a transfer directly — only call prepareTransfer.',
    'NEVER ask the user to speak their PIN, password, or OTP.',
    `Current screen: ${currentScreenTitle}. Available actions: ${availableActions.join(', ')}.`,
    `Supported banking capabilities: ${Array.from(supportedCapabilities).join(', ')}.`,
  ].join('\n');

  const tools = [
    {
      functionDeclarations: [
        {
          name: 'getAccountBalance',
          description: 'Fetch the user available NGN balance.',
          parameters: { type: 'OBJECT', properties: {} },
        },
        {
          name: 'getTransactionHistory',
          description: 'Fetch recent simulated transactions.',
          parameters: {
            type: 'OBJECT',
            properties: {
              limit: { type: 'INTEGER', description: 'Number of transactions to return (1-10)' },
            },
          },
        },
        {
          name: 'prepareTransfer',
          description: 'Prepare a transfer draft for user review (does NOT execute transfer).',
          parameters: {
            type: 'OBJECT',
            properties: {
              recipientName: { type: 'STRING' },
              amountNaira: { type: 'NUMBER' },
            },
            required: ['recipientName', 'amountNaira'],
          },
        },
        {
          name: 'navigateToScreen',
          description: 'Navigate to an accessible screen.',
          parameters: {
            type: 'OBJECT',
            properties: {
              screen: {
                type: 'STRING',
                enum: ['home', 'transactions', 'insights', 'budgets', 'savings', 'settings', 'accessibility', 'help'],
              },
            },
            required: ['screen'],
          },
        },
      ],
    },
  ];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: utterance }] }],
          tools,
          generationConfig: { temperature: 0.2, maxOutputTokens: 300 },
        }),
      },
    );
    clearTimeout(timer);

    if (!resp.ok) {
      throw new Error(`Gemini HTTP ${resp.status}`);
    }

    const data = await resp.json();
    const parts = data?.candidates?.[0]?.content?.parts ?? [];
    const validatedTools: Array<{ name: string; args: Record<string, unknown> }> = [];
    let textReply = '';

    for (const part of parts) {
      if (typeof part.text === 'string') {
        textReply += part.text;
      }
      if (part.functionCall && ALLOWED_TOOLS.has(part.functionCall.name)) {
        const name = String(part.functionCall.name);
        if (name === 'getAccountBalance' && !supportedCapabilities.has('balance_enquiry')) continue;
        if (name === 'prepareTransfer' && !supportedCapabilities.has('transfer')) continue;
        if (name === 'getTransactionHistory' && !supportedCapabilities.has('transaction_history')) continue;
        validatedTools.push({
          name,
          args: (part.functionCall.args ?? {}) as Record<string, unknown>,
        });
      }
    }

    return new Response(
      JSON.stringify({
        replyText: textReply.trim() || 'Let me check that for you.',
        toolCalls: validatedTools,
        isFallback: false,
        providerLabel: `Gemini (${geminiModel})`,
        latencyMs: Date.now() - startedAt,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        replyText: 'AI service timed out or is unavailable right now. Using local fallback commands.',
        toolCalls: [],
        isFallback: true,
        providerLabel: 'Scripted Fallback (Gemini Unavailable)',
        latencyMs: Date.now() - startedAt,
        error: err instanceof Error ? err.message : 'Gemini error',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }
});

