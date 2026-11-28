// Supabase Edge Function: gemini-assistant
// Acts as a strict security boundary between the mobile client and Google Gemini.
// Never sends PINs, passwords, OTPs, tokens, or raw account secrets to Gemini.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_MODEL_CANDIDATES = [
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-3-flash-preview',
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
  const apiKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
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

  const body = await req.json().catch(() => null);
  const topics = new Set(['nuban', 'compound interest', 'inflation', 'deposit insurance']);
  if (!body || !topics.has(body.topic)) {
    return jsonResponse({ error: 'Expected a supported public financial topic' }, 400);
  }
  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const configuredModel = Deno.env.get('GEMINI_MODEL');
  if (!geminiKey) {
    return jsonResponse({
      replyText: 'Live financial explanations are unavailable. Local assistant commands remain active.',
      toolCalls: [], isFallback: true, providerLabel: 'Scripted Fallback', latencyMs: Date.now() - startedAt,
    });
  }

  const language = body.language === 'pcm-NG' ? 'Nigerian Pidgin' : 'Nigerian English';
  const contents = [{ role: 'user', parts: [{ text:
    'In ' + language + ', explain ' + body.topic + ' in two short, plain-language sentences. Give general education only, without personal financial advice or requests for any credentials.',
  }] }];

  const candidates = configuredModel
    ? [configuredModel, ...DEFAULT_MODEL_CANDIDATES.filter((m) => m !== configuredModel)]
    : DEFAULT_MODEL_CANDIDATES;

  const deadline = startedAt + 8000;
  let lastStatus = 500;
  for (const model of candidates) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) break;
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': geminiKey,
          },
          signal: AbortSignal.timeout(Math.min(remainingMs, 3500)),
          body: JSON.stringify({
            contents,
            generationConfig: { temperature: 0.2, maxOutputTokens: 300 },
          }),
        },
      );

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
      const textReply = parts.filter((part: { text?: unknown }) => typeof part.text === 'string')
        .map((part: { text: string }) => part.text).join(' ').trim().slice(0, 700);
      if (!textReply) continue;

      return jsonResponse({
        replyText: textReply,
        toolCalls: [],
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
