import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export async function hashPin(pin: string, salt: string, pepper: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(`${pin}:${pepper}`), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100_000, hash: 'SHA-256' },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifyTransactionPin(
  client: SupabaseClient,
  userId: string,
  pin: string,
  pepper: string,
): Promise<{ ok: true; credentialVersion: string } | { ok: false; code: string; status: number; message: string }> {
  const unavailable = { ok: false, code: 'PIN_CHECK_UNAVAILABLE', status: 503, message: 'Could not verify the PIN. Please try again.' } as const;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: credential, error } = await client
      .from('transaction_pin_credentials')
      .select('pin_hash,pin_salt,failed_attempts,locked_until,verification_version')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return unavailable;
    if (!credential) {
      return { ok: false, code: 'PIN_NOT_CONFIGURED', status: 403, message: 'Set up your transaction PIN first.' };
    }

    const now = Date.now();
    const locked = { ok: false, code: 'PIN_LOCKED', status: 423, message: 'PIN temporarily locked. Try again in a few minutes.' } as const;
    if (credential.locked_until && Date.parse(credential.locked_until) > now) return locked;

    const hash = await hashPin(pin, credential.pin_salt, pepper);
    let difference = hash.length ^ credential.pin_hash.length;
    for (let i = 0; i < hash.length; i++) difference |= hash.charCodeAt(i) ^ credential.pin_hash.charCodeAt(i);
    const valid = difference === 0;
    const failures = valid ? 0 : (credential.locked_until ? 0 : credential.failed_attempts) + 1;
    const lockedUntil = failures >= 3 ? new Date(now + 5 * 60_000).toISOString() : null;
    const version = crypto.randomUUID();
    const { data: updated, error: updateError } = await client
      .from('transaction_pin_credentials')
      .update({ failed_attempts: failures, locked_until: lockedUntil, verification_version: version, updated_at: new Date(now).toISOString() })
      .eq('user_id', userId)
      .eq('verification_version', credential.verification_version)
      .select('user_id')
      .maybeSingle();
    if (updateError) return unavailable;
    if (!updated) continue;
    if (valid) return { ok: true, credentialVersion: version };
    return lockedUntil ? locked : { ok: false, code: 'PIN_INVALID', status: 403, message: 'Incorrect transaction PIN.' };
  }
  return unavailable;
}
