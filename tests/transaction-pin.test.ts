import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPin, verifyTransactionPin } from '../supabase/functions/_shared/transaction-pin.ts';

test('concurrent PIN checks preserve every failed attempt and enforce lockout', async () => {
  const pepper = 'fictional-test-pepper';
  const salt = 'fictional-test-salt';
  let credential = {
    user_id: 'fictional-user',
    pin_hash: await hashPin('1234', salt, pepper),
    pin_salt: salt,
    failed_attempts: 0,
    locked_until: null as string | null,
    verification_version: 'initial',
  };
  const client = {
    from: () => {
      let condition: string | undefined;
      let update: Partial<typeof credential> | undefined;
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          if (column === 'verification_version') condition = value;
          return query;
        },
        update: (values: Partial<typeof credential>) => {
          update = values;
          return query;
        },
        maybeSingle: async () => {
          if (update && condition !== credential.verification_version) return { data: null };
          if (update) credential = { ...credential, ...update };
          return { data: { ...credential } };
        },
      };
      return query;
    },
  } as unknown as Parameters<typeof verifyTransactionPin>[0];

  const results = await Promise.all(
    Array.from({ length: 3 }, () => verifyTransactionPin(client, credential.user_id, '4321', pepper)),
  );
  assert.deepEqual(results.map((result) => result.ok ? 'OK' : result.code).sort(), [
    'PIN_INVALID', 'PIN_INVALID', 'PIN_LOCKED',
  ]);
  assert.equal(credential.failed_attempts, 3);
  const whileLocked = await verifyTransactionPin(client, credential.user_id, '1234', pepper);
  assert.equal(whileLocked.ok ? 'OK' : whileLocked.code, 'PIN_LOCKED');
});
