// Supabase Edge Function: gemini-assistant
// Acts as a strict security boundary between the mobile client and Google Gemini.
// Never sends PINs, passwords, OTPs, tokens, or raw account secrets to Gemini.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ALLOWED_TOOLS = new Set([
  'getAccountBalance',
  'getTransactionHistory',
  'prepareTransfer',
  'getSpendingSummary',
  'explainFinancialTerm',
  'navigateToScreen',
]);

// Free-tier / current Gemini Flash candidates (verified prioritized fallback order)
const DEFAULT_MODEL_CANDIDATES = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3-flash',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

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
  return text
    .replace(/\bpin\s*(?:is|:)?\s*\d{4}\b/gi, '[REDACTED_PIN]')
    .replace(/\b\d{10}\b/g, '[REDACTED_ACCOUNT]')
    .slice(0, 600);
}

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
  const startedAt = Date.now();
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const apiKey = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Unauthorized: Bearer token required' }, 401);
  }

  const token = authHeader.slice(7).trim();
  const supabase = createClient(supabaseUrl, apiKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const maxPerMin = Number(Deno.env.get('FINSIGHT_AI_MAX_REQUESTS_PER_MINUTE') ?? '15');
  if (!checkRateLimit(authData.user.id, maxPerMin)) {
    return jsonResponse(
      {
        replyText: 'You have made several AI requests in a row. Please wait a moment or use quick manual actions.',
        toolCalls: [],
        isFallback: true,
        providerLabel: 'Rate-Limit Guard',
        latencyMs: Date.now() - startedAt,
      },
      429,
    );
  }

  const body = await req.json();
  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const configuredModel = Deno.env.get('GEMINI_MODEL');

  if (!geminiKey) {
    return jsonResponse({
      replyText: 'Live Gemini AI is not configured on this server yet. Scripted accessibility commands remain active.',
      toolCalls: [],
      isFallback: true,
      providerLabel: 'Scripted Fallback (No GEMINI_API_KEY)',
      latencyMs: Date.now() - startedAt,
    });
  }

  // Diagnostic endpoint for model discovery without exposing keys
  if (body.action === 'list_models') {
    const modelsResp = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': geminiKey },
    });
    const modelsJson = await modelsResp.json();
    const names = Array.isArray(modelsJson.models)
      ? modelsJson.models
          .map((m: { name?: string }) => String(m.name ?? '').replace(/^models\//, ''))
          .filter((n: string) => n.includes('gemini'))
      : [];
    return jsonResponse({
      ok: modelsResp.ok,
      availableModels: names.slice(0, 20),
      latencyMs: Date.now() - startedAt,
    });
  }

  const utterance = redactSensitiveTokens(String(body.utterance ?? ''));
  const language = String(body.language ?? 'en-NG');
  const currentScreenTitle = String(body.currentScreenTitle ?? 'Home Dashboard').slice(0, 80);
  const availableActions = Array.isArray(body.availableScreenActions)
    ? body.availableScreenActions.slice(0, 10).map(String)
    : [];
  const supportedCapabilities = new Set<string>(
    Array.isArray(body.supportedCapabilities) ? body.supportedCapabilities.map(String) : [],
  );
  const recentTurns = Array.isArray(body.recentTurns) ? body.recentTurns.slice(-4) : [];

  const systemInstruction = [
    'You are FinSight, a calm, respectful Nigerian financial accessibility assistant built primarily for blind and low-vision users.',
    `User preferred language: ${language === 'pcm-NG' ? 'Nigerian Pidgin (pcm-NG) or mixed English' : 'Nigerian English (en-NG)'}. Understand both Nigerian English and Nigerian Pidgin ("abeg", "wetin", "five K", "how much remain", "give David", "no be X na Y").`,
    'Reply in clear, short spoken-friendly sentences (max 2-3 sentences). Write money in words or standard naira when helpful.',
    'NEVER invent balances, transactions, or recipient details. NEVER execute a transfer directly — only call prepareTransfer to create a draft for review.',
    'NEVER ask the user to speak their PIN, password, or OTP.',
    `Current screen: ${currentScreenTitle}. Available actions: ${availableActions.join(', ')}.`,
    `Supported banking capabilities: ${Array.from(supportedCapabilities).join(', ')}.`,
  ].join('\n');

  const contents = [
    ...recentTurns.map((t: { role?: string; text?: string }) => ({
      role: t.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: redactSensitiveTokens(String(t.text ?? '')) }],
    })),
    { role: 'user', parts: [{ text: utterance }] },
  ];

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
                enum: ['home', 'transactions', 'insights', 'budgets', 'savings', 'settings', 'accessibility', 'beneficiaries', 'receive', 'help'],
              },
            },
            required: ['screen'],
          },
        },
      ],
    },
  ];

  const candidates = configuredModel
    ? [configuredModel, ...DEFAULT_MODEL_CANDIDATES.filter((m) => m !== configuredModel)]
    : DEFAULT_MODEL_CANDIDATES;

  let lastStatus = 500;
  for (const model of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': geminiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            tools,
            generationConfig: { temperature: 0.2, maxOutputTokens: 300 },
          }),
        },
      );
      clearTimeout(timer);

      if (!resp.ok) {
        lastStatus = resp.status;
        if (resp.status === 404 || resp.status === 400) {
          continue; // Try next active model cleanly
        }
        if (resp.status === 429) {
          break; // Rate-limited across free tier
        }
        continue;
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

      return jsonResponse({
        replyText: textReply.trim() || 'Let me help you with that right away.',
        toolCalls: validatedTools,
        isFallback: false,
        providerLabel: `Gemini (${model})`,
        modelUsed: model,
        latencyMs: Date.now() - startedAt,
      });
    } catch {
      // Try next candidate
    }
  }

  return jsonResponse({
    replyText: 'AI service timed out or hit free-tier limits right now. Local Nigerian English & Pidgin commands remain active.',
    toolCalls: [],
    isFallback: true,
    providerLabel: `Scripted Fallback (Gemini HTTP ${lastStatus})`,
    latencyMs: Date.now() - startedAt,
  });
});
