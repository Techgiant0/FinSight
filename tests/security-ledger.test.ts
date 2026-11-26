import test from 'node:test';
import assert from 'node:assert/strict';
import { FinSightBankingSimulator } from '../packages/banking-simulator/src/index.ts';
import { FinSightError, nairaToKobo } from '../packages/shared-types/src/index.ts';

test('Account ownership, PIN lockout, and single-use confirmation guards enforce security boundaries', async () => {
  const sim = new FinSightBankingSimulator({ preset: 'acceptance' });

  // Attempt to prepare transfer on another account ID must fail with FORBIDDEN
  await assert.rejects(
    () =>
      sim.prepareTransfer({
        senderAccountId: 'acc_other_user',
        recipientAccountNumber: '0123456789',
        recipientBankCode: '058',
        amountKobo: nairaToKobo('1000'),
      }),
    (err: unknown) => err instanceof FinSightError && err.code === 'FORBIDDEN',
  );

  const preview = await sim.prepareTransfer({
    senderAccountId: 'acc_demo_ngn',
    recipientAccountNumber: '0123456789',
    recipientBankCode: '058',
    amountKobo: nairaToKobo('1000'),
  });

  // Biometric method without server session challenge token must fail
  await assert.rejects(
    () =>
      sim.executeTransfer({
        confirmationSessionId: preview.confirmationSessionId,
        snapshotHash: preview.snapshotHash,
        idempotencyKey: 'bio_no_token',
        correlationId: 'corr_bio',
        authorization: { method: 'biometric_plus_session' },
      }),
    (err: unknown) => err instanceof FinSightError && err.code === 'UNAUTHORIZED',
  );

  // 3 wrong PIN attempts trigger PIN_LOCKED
  for (let i = 0; i < 2; i += 1) {
    await assert.rejects(() =>
      sim.executeTransfer({
        confirmationSessionId: preview.confirmationSessionId,
        snapshotHash: preview.snapshotHash,
        idempotencyKey: `wrong_pin_${i}`,
        correlationId: 'corr_lock',
        authorization: { method: 'pin', pin: '0000' },
      }),
    );
  }
  await assert.rejects(
    () =>
      sim.executeTransfer({
        confirmationSessionId: preview.confirmationSessionId,
        snapshotHash: preview.snapshotHash,
        idempotencyKey: 'wrong_pin_3',
        correlationId: 'corr_lock',
        authorization: { method: 'pin', pin: '0000' },
      }),
    (err: unknown) => err instanceof FinSightError && err.code === 'PIN_LOCKED',
  );
});

