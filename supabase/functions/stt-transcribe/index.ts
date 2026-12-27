// Supabase Edge Function: stt-transcribe
// Transient speech-to-text transcription for runtimes without native on-device STT (e.g. Expo Go).
// Security & privacy:
//  - Requires either a verified Supabase user Bearer JWT (standard mode) OR a short-lived (5-minute),
//    server-signed HMAC onboarding token tied to a throttled installId + IP (pre-account onboarding only).
//  - Processes audio strictly in memory for the single request and NEVER stores or logs audio or transcripts.
//  - Onboarding mode uses a restrictive non-sensitive prompt and refuses long clips.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-finsight-onboarding-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MODEL_CANDIDATES = [
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3-flash-preview',
];

const ALLOWED_MIME_TYPES = new Set([
  'audio/m4a',
  'audio/mp4',
  'audio/aac',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
]);

const MAX_STANDARD_BASE64_LENGTH = 4_000_000;
const MAX_ONBOARDING_BASE64_LENGTH = 1_400_000;
const ONBOARDING_TOKEN_TTL_MS = 5 * 60_000;

const rateMap = new Map<string, { count: number; windowStartMs: number }>();

function checkRateLimit(bucketKey: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateMap.get(bucketKey);
  if (!entry || now - entry.windowStartMs > windowMs) {
    rateMap.set(bucketKey, { count: 1, windowStartMs: now });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

function getCallerIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for') ?? req.headers.get('cf-connecting-ip') ?? '';
  return fwd.split(',')[0]?.trim() || 'unknown-ip';
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(): Promise<CryptoKey | null> {
  const secret = Deno.env.get('PIN_PEPPER') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!secret) return null;
  const enc = new TextEncoder().encode(`finsight-onboarding-stt:${secret}`);
  return crypto.subtle.importKey('raw', enc, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signOnboardingToken(installId: string): Promise<{ token: string; expiresAtMs: number } | null> {
  const key = await importHmacKey();
  if (!key) return null;
  const now = Date.now();
  const expiresAtMs = now + ONBOARDING_TOKEN_TTL_MS;
  const payloadBytes = new TextEncoder().encode(
    JSON.stringify({ scope: 'onboarding', installId, iat: now, exp: expiresAtMs }),
  );
  const payloadB64 = toBase64Url(payloadBytes);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64)));
  return { token: `${payloadB64}.${toBase64Url(sig)}`, expiresAtMs };
}

async function verifyOnboardingToken(token: string): Promise<{ installId: string } | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const key = await importHmacKey();
  if (!key) return null;
  const sigBytes = fromBase64Url(sigB64);
  if (!sigBytes) return null;

  const ok = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(payloadB64));
  if (!ok) return null;

  const payloadBytes = fromBase64Url(payloadB64);
  if (!payloadBytes) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      scope?: string;
      installId?: string;
      exp?: number;
    };
    if (
      parsed.scope !== 'onboarding' ||
      typeof parsed.installId !== 'string' ||
      parsed.installId.length < 12 ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return { installId: parsed.installId };
  } catch {
    return null;
  }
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
  const callerIp = getCallerIp(req);
  const body = await req.json().catch(() => null);

  if (!body || typeof body !== 'object') {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400);
  }

  // Scoped onboarding session token issuance (prevents open unauthenticated abuse)
  if (body.action === 'issue_onboarding_token') {
    const reqApiKey = req.headers.get('apikey') ?? '';
    // A public client key identifies this project. Token scope and throttling remain mandatory.
    const publishable = Deno.env.get('FINSIGHT_PUBLISHABLE_KEY') ?? '';
    if (!reqApiKey || (reqApiKey !== apiKey && reqApiKey !== publishable)) {
      return jsonResponse({ error: 'Invalid client key' }, 401);
    }
    const installId = typeof body.installId === 'string' ? body.installId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(installId)) {
      return jsonResponse({ error: 'Valid installId is required' }, 400);
    }
    if (!checkRateLimit(`onb_issue:ip:${callerIp}`, 8, 15 * 60_000)) {
      return jsonResponse({ error: 'Too many onboarding requests. Please try again shortly.' }, 429);
    }
    const issued = await signOnboardingToken(installId);
    if (!issued) {
      return jsonResponse({ error: 'Onboarding token signing is unavailable on server' }, 503);
    }
    return jsonResponse({ onboardingToken: issued.token, expiresAtMs: issued.expiresAtMs });
  }

  const purpose = body.purpose === 'onboarding' ? 'onboarding' : 'standard';
  const authHeader = req.headers.get('Authorization') ?? '';
  const onboardingHeader = req.headers.get('x-finsight-onboarding-token') ?? '';

  let maxBase64 = MAX_STANDARD_BASE64_LENGTH;
  let subjectType: 'user' | 'onboarding' = 'user';

  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const userClient = createClient(supabaseUrl, apiKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }
    const maxPerMin = Number(Deno.env.get('FINSIGHT_STT_MAX_REQUESTS_PER_MINUTE') ?? '20');
    if (!checkRateLimit(`user:${authData.user.id}`, maxPerMin, 60_000)) {
      return jsonResponse({ error: 'Too many transcription requests. Please pause briefly and try again.' }, 429);
    }
  } else if (purpose === 'onboarding' && onboardingHeader) {
    const verified = await verifyOnboardingToken(onboardingHeader);
    if (!verified) {
      return jsonResponse({ error: 'Invalid or expired onboarding token' }, 401);
    }
    if (
      !checkRateLimit(`onb_stt:inst:${verified.installId}`, 12, 10 * 60_000) ||
      !checkRateLimit(`onb_stt:ip:${callerIp}`, 18, 10 * 60_000)
    ) {
      return jsonResponse({ error: 'Onboarding speech limit reached. Please finish registration or type below.' }, 429);
    }
    subjectType = 'onboarding';
    maxBase64 = MAX_ONBOARDING_BASE64_LENGTH;
  } else {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const configuredModel = Deno.env.get('GEMINI_MODEL');
  if (!geminiKey) {
    return jsonResponse({ error: 'STT cloud transcription unavailable without GEMINI_API_KEY' }, 503);
  }

  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'audio/m4a';
  if (!ALLOWED_MIME_TYPES.has(rawMime)) return jsonResponse({ error: 'Unsupported recording format' }, 400);
  const mimeType = rawMime;
  const languageHint =
    body.language === 'pcm-NG' ? 'Nigerian Pidgin or Nigerian English' : 'Nigerian English or Nigerian Pidgin';

  if (!audioBase64) {
    return jsonResponse({ error: 'audioBase64 required' }, 400);
  }
  if (audioBase64.length > maxBase64) {
    return jsonResponse({ error: 'Audio clip too long for this step.' }, 413);
  }

  if (audioBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64)) {
    return jsonResponse({ error: 'Invalid recording data' }, 400);
  }

  const promptText =
    subjectType === 'onboarding'
      ? `Listen carefully to the audio and transcribe ONLY human speech clearly spoken in ${languageHint}. ` +
        'This is for non-sensitive account registration name, email, or navigation choice. ' +
        'If anyone speaks a password, PIN, or security code digits, output [REDACTED_SENSITIVE]. ' +
        'If the audio contains only silence, static, or no clear words, output literally NO_AUDIBLE_SPEECH. ' +
        'Never invent or guess words. Output only the raw transcript or NO_AUDIBLE_SPEECH.'
      : `Listen carefully to the audio and transcribe ONLY human speech clearly spoken in ${languageHint}. ` +
        'Preserve spoken numbers, naira amounts, Nigerian names, and Nigerian bank or telecom names accurately. ' +
        'If the audio contains only silence, static, or no clear words, output literally NO_AUDIBLE_SPEECH. ' +
        'Never invent or guess words. Output only the raw transcript or NO_AUDIBLE_SPEECH.';

  const models = configuredModel
    ? [configuredModel, ...MODEL_CANDIDATES.filter((m) => m !== configuredModel)]
    : MODEL_CANDIDATES;

  const signal = AbortSignal.timeout(12_000);
  for (const model of models) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST', signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: promptText }, { inlineData: { mimeType, data: audioBase64 } }],
              },
            ],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 160,
            },
          }),
        },
      );

      if (resp.ok) {
        const data = await resp.json();
        const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        let transcript = typeof raw === 'string' ? raw.trim() : '';
        if (/^NO_AUDIBLE_SPEECH$/i.test(transcript) || /^\[?silence\]?$/i.test(transcript)) {
          transcript = '';
        }
        return jsonResponse({ transcript, modelUsed: model });
      }
      if (resp.status === 429) return jsonResponse({ error: 'Speech service is busy' }, 429);
      if (resp.status !== 404 && resp.status !== 400 && resp.status < 500) {
        return jsonResponse({ error: `Transcription failed (${resp.status})` }, 502);
      }
    } catch {
      return jsonResponse({ error: 'Speech service unavailable. Please type or try later.' }, signal.aborted ? 504 : 502);
    }
  }

  return jsonResponse({ error: 'No available Gemini model for audio transcription' }, 502);
});
