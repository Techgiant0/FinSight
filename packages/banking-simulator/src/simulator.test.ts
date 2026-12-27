import test from 'node:test';
import assert from 'node:assert/strict';
import { nairaToKobo } from '@finsight/shared-types';
import { FinSightBankingSimulator } from './FinSightBankingSimulator.ts';
import { NairaTrustMockAdapter } from './NairaTrustAdapter.ts';

test('demo preset starts at ₦128,450.00 and reconciles double-entry ledger', async () => {
  const sim = new FinSightBankingSimulator({ preset: 'demo' });
  const bal = await sim.getBalance('acc_demo_ngn');
  assert.equal(bal.availableBalanceKobo, nairaToKobo('128450'));
  const report = sim.reconcile();
  assert.equal(report.isAccountBalanced, true);
  assert.equal(report.isSystemDoubleEntryBalanced, true);
});

test('acceptance preset handles ₦75,500 -> ₦2,500 transfer, idempotency & snapshot tamper protection', async () => {
  const sim = new FinSightBankingSimulator({ preset: 'acceptance' });
  const initialBal = await sim.getBalance('acc_demo_ngn');
  assert.equal(initialBal.availableBalanceKobo, nairaToKobo('75500'));

  const preview = await sim.prepareTransfer({
    senderAccountId: 'acc_demo_ngn',
    recipientAccountNumber: '0123456789',
    recipientBankCode: '058',
    amountKobo: nairaToKobo('2500'),
    narration: 'Groceries',
  });
  assert.equal(preview.feeKobo, 1_000);
  assert.equal(preview.totalDebitKobo, 251_000);

  // Tampered snapshot hash must reject
  await assert.rejects(() =>
    sim.executeTransfer({
      confirmationSessionId: preview.confirmationSessionId,
      snapshotHash: 'snap_tampered',
      idempotencyKey: 'idem_1',
      correlationId: 'corr_1',
      authorization: { method: 'pin', pin: '1234' },
    }),
  );

  // Re-prepare after invalidation and execute
  const preview2 = await sim.prepareTransfer({
    senderAccountId: 'acc_demo_ngn',
    recipientAccountNumber: '0123456789',
    recipientBankCode: '058',
    amountKobo: nairaToKobo('2500'),
    narration: 'Groceries',
  });
  const res1 = await sim.executeTransfer({
    confirmationSessionId: preview2.confirmationSessionId,
    snapshotHash: preview2.snapshotHash,
    idempotencyKey: 'idem_2',
    correlationId: 'corr_2',
    authorization: { method: 'pin', pin: '1234' },
  });
  assert.equal(res1.wasIdempotentReplay, false);
  assert.equal(res1.updatedBalance.availableBalanceKobo, nairaToKobo('72990'));

  // Duplicate submission with same idempotencyKey returns replay without double debit
  const res2 = await sim.executeTransfer({
    confirmationSessionId: preview2.confirmationSessionId,
    snapshotHash: preview2.snapshotHash,
    idempotencyKey: 'idem_2',
    correlationId: 'corr_2',
    authorization: { method: 'pin', pin: '1234' },
  });
  assert.equal(res2.wasIdempotentReplay, true);
  assert.equal((await sim.getBalance('acc_demo_ngn')).availableBalanceKobo, nairaToKobo('72990'));

  const rec = sim.reconcile();
  assert.equal(rec.isAccountBalanced, true);
  assert.equal(rec.isSystemDoubleEntryBalanced, true);
});

test('NairaTrust partner adapter works independently with subset capabilities', async () => {
  const nt = new NairaTrustMockAdapter();
  assert.equal(nt.capabilities.balance_enquiry, true);
  assert.equal(nt.capabilities.budgeting, false);
  const bal = await nt.getBalance('nt_acc_1');
  assert.equal(bal.availableBalanceKobo, nairaToKobo('245000'));
});


test('offline demo cannot claim to credit another FinSight user, and goal progress never debits funds', async () => {
  const sim = new FinSightBankingSimulator();
  const [account] = await sim.getAccounts();
  const [goal] = await sim.getSavingsGoals();
  assert.ok(account && goal);
  await assert.rejects(sim.resolveBeneficiary({ bankCode:'999001',accountNumber:'8011111111' }),/registered account/);
  const before = goal.savedKobo;
  await sim.contributeSavingsGoal(goal.id,20000,'save');
  await sim.contributeSavingsGoal(goal.id,20000,'save');
  assert.equal((await sim.getSavingsGoals())[0]?.savedKobo,before+20000);
  assert.equal((await sim.getAccounts())[0]?.availableBalanceKobo,account.availableBalanceKobo);
});

test('a mutated preview cannot change the debit, and concurrent confirmation and bill retries post once', async () => {
  const sim = new FinSightBankingSimulator();
  const [account] = await sim.getAccounts();
  assert.ok(account);
  const preview = await sim.prepareTransfer({ senderAccountId:account.id, recipientAccountNumber:'0123456789',
    recipientBankCode:'058', amountKobo:30000 });
  preview.amountKobo = 70000;
  const authorization = {method:'pin' as const, pin:'1234'};
  const send = (idempotencyKey:string) => sim.executeTransfer({
    ...preview, authorization, correlationId:'race', idempotencyKey,
  });
  const results = await Promise.allSettled([send('x'),send('y')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const bill = { accountId:account.id, serviceType:'airtime' as const, providerName:'MTN',
    customerIdentifier:'08000000000', amountKobo:5000, authorization, idempotencyKey:'bill' };
  const [first,again] = await Promise.all([sim.payBill(bill),sim.payBill(bill)]);
  assert.equal(first.transaction.id,again.transaction.id);
  await assert.rejects(sim.payBill({...bill,amountKobo:6000}));
  assert.equal((await sim.getAccounts())[0]?.availableBalanceKobo,account.availableBalanceKobo-36000);
  assert.ok(sim.reconcile().isAccountBalanced);
});

test('fictional partner approvals require a demo PIN, a matching account and a single live review', async () => {
  const bank = new NairaTrustMockAdapter();
  const data = {senderAccountId:'nt_acc_1',recipientAccountNumber:'1122334455',recipientBankCode:'058',amountKobo:10000};
  await assert.rejects(bank.prepareTransfer({...data,senderAccountId:'other'}));
  const review = await bank.prepareTransfer(data);
  const request = {...review,correlationId:'test',idempotencyKey:'partner',authorization:{method:'pin' as const,pin:'1234'}};
  await assert.rejects(bank.executeTransfer({...request,authorization:{ method:'pin',pin:'0000' }}));
  await bank.executeTransfer(request);
  await assert.rejects(bank.executeTransfer({...request,idempotencyKey:'other'}));
  assert.ok((await bank.executeTransfer(request)).wasIdempotentReplay);
});

test('demo name lookup is bound to the selected bank', async () => {
  const simulator = new FinSightBankingSimulator({ preset: 'demo' });
  const recipient = await simulator.resolveBeneficiary({ bankCode: '044', accountNumber: '0123456789' });
  assert.doesNotMatch(recipient.accountName, /Amina/);
  assert.equal(recipient.bankCode, '044');
});
