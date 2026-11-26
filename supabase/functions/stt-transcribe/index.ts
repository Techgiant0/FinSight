// Supabase Edge Function: stt-transcribe
// Optional push-to-talk audio transcription fallback when native on-device STT is unavailable (e.g. Expo Go).
// Audio is processed transiently in memory and NEVER stored or logged.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const geminiModel = Deno.env.get('GEMINI_MODEL') ?? 'gemini-2.5-flash';
  if (!geminiKey) {
    return new Response(JSON.stringify({ error: 'STT cloud fallback unavailable without GEMINI_API_KEY' }), { status: 503 });
  }

  const { audioBase64, mimeType } = await req.json();
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    return new Response(JSON.stringify({ error: 'audioBase64 required' }), { status: 400 });
  }

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: 'Transcribe this Nigerian English / Pidgin banking voice command accurately into plain text. Return only the transcript.' },
              { inlineData: { mimeType: mimeType ?? 'audio/m4a', data: audioBase64 } },
            ],
          },
        ],
      }),
    },
  );

  if (!resp.ok) {
    return new Response(JSON.stringify({ error: `Transcription failed (${resp.status})` }), { status: 502 });
  }

  const data = await resp.json();
  const transcript = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
  return new Response(JSON.stringify({ transcript }), { status: 200, headers: { 'Content-Type': 'application/json' } });
});

