// Supabase Edge Function: stt-transcribe
// Optional push-to-talk audio transcription fallback when native on-device STT is unavailable (e.g. Expo Go).
// Audio is processed transiently in memory and NEVER stored or logged.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MODEL_CANDIDATES = [
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
];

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

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const configuredModel = Deno.env.get('GEMINI_MODEL');
  if (!geminiKey) {
    return jsonResponse({ error: 'STT cloud fallback unavailable without GEMINI_API_KEY' }, 503);
  }

  const { audioBase64, mimeType } = await req.json();
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    return jsonResponse({ error: 'audioBase64 required' }, 400);
  }

  const models = configuredModel
    ? [configuredModel, ...MODEL_CANDIDATES.filter((m) => m !== configuredModel)]
    : MODEL_CANDIDATES;

  for (const model of models) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: 'Transcribe this Nigerian English or Nigerian Pidgin financial voice command accurately into plain text. Never alter spoken naira amounts. Return only the transcript.',
                },
                { inlineData: { mimeType: mimeType ?? 'audio/m4a', data: audioBase64 } },
              ],
            },
          ],
        }),
      },
    );

    if (resp.ok) {
      const data = await resp.json();
      const transcript = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
      return jsonResponse({ transcript, modelUsed: model });
    }
    if (resp.status !== 404 && resp.status !== 400) {
      return jsonResponse({ error: `Transcription failed (${resp.status})` }, 502);
    }
  }

  return jsonResponse({ error: 'No available Gemini model for audio transcription' }, 502);
});
