// Run with NODE_PATH pointing to a temporary install of pg, and PG_BIN to initdb/pg_ctl.
// Always create a fresh loopback-only cluster. Never use a hosted connection string.
const { Client } = require('pg');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, readdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const dir = mkdtempSync(join(tmpdir(), 'finsight-db-'));
const bin = process.env.PG_BIN || '';
const port = 50000 + Math.floor(Math.random() * 10000);
const run = (name, ...args) => execFileSync(join(bin, name), ['-D', dir, ...args], {stdio:'inherit'});
const clients = [];
async function connect(role, uid) {
  const db = new Client({host:'127.0.0.1', port, user:'postgres', database:'postgres', ssl:false});
  await db.connect();
  clients.push(db);
  if (role) await db.query('SET ROLE ' + role);
  if (uid) await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid]);
  return async (sql, ...params) => (await db.query(sql, params)).rows;
}

async function test() {
  const admin = await connect();
  await admin(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  `);
  for (const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()) {
    await admin(readFileSync('supabase/migrations/'+file, 'utf8'));
    console.log('Applied', file);
  }
  await admin(readFileSync('tests/cloud-hardening.sql', 'utf8'));
  console.log('Existing external transfer and privilege tests passed');
  const [a,b] = await admin(`INSERT INTO auth.users VALUES
    (gen_random_uuid(),'ada@example.invalid','{"full_name":"Ada Test"}'),
    (gen_random_uuid(),'bola@example.invalid','{"full_name":"Bola Test"}') RETURNING id`);
  const alice = await connect('authenticated', a.id);
  const bob = await connect('authenticated', b.id);
  const service = await connect('service_role');
  const parallel = await connect('service_role');
  const [sender] = await alice('select * from accounts');
  const [recipient] = await bob('select * from accounts');
  const balances = async () => (await admin('SELECT available_balance_kobo, ledger_balance_kobo FROM accounts ORDER BY account_name'))
    .map(row=>{assert.equal(row.available_balance_kobo,row.ledger_balance_kobo); return Number(row.ledger_balance_kobo)});
  const prepare = async (query, from, to, amount, fee=0) => (await query(
    "SELECT prepare_confirmed_transfer($1,'Ignored',$2,'999001',$3,$4,null) AS review",from.id,to.account_number,amount,fee))[0].review;
  const send = async (query, user, review, key) => (await query(
    'SELECT execute_confirmed_transfer($1,$2,$3,$4) AS result',user.id,review.confirmation_session_id,review.snapshot_hash,key))[0].result;
  assert.deepEqual(await balances(),[12845000,12845000]);
  const review = await prepare(alice,sender,recipient,500000);
  assert.equal(review.payload.recipient_name,'Bola Test');
  assert.equal(review.payload.fee_kobo,0);
  const tx = await send(service,a,review,'example');
  assert.deepEqual(await balances(),[12345000,13345000]);
  const [out] = await alice("select * from transactions where direction='debit'");
  const [incoming] = await bob("select * from transactions where counterparty_bank_code='999001'");
  assert.equal(out.id,tx.transaction_id);
  assert.equal(incoming.reference,tx.reference+'-CR');
  assert.equal(incoming.direction,'credit');
  assert.equal(incoming.amount_kobo,'500000');
  assert.equal((await admin('select * from ledger_entries where transaction_id in ($1,$2)',out.id,incoming.id)).length,4);
  const [notice] = await bob("select * from notifications where title like '%Received%'");
  console.log('Two-account balances in kobo',await balances(),'with four entries. Credit notice matches credit ref:',notice.body.includes(incoming.reference));
  assert.equal(notice.transaction_id, incoming.id);
  assert.ok(notice.body.includes(incoming.reference));
  assert.equal((await alice("select * from notifications where category='outgoing'"))[0].transaction_id,out.id);
  assert.equal(notice.is_read,false);
  assert.deepEqual(await alice('select * from notifications where id=$1', notice.id), []);
  await bob('update notifications set is_read=true where id=$1', notice.id);
  const returning = await connect('authenticated',b.id);
  assert.equal((await returning('select is_read from notifications where id=$1', notice.id))[0].is_read,true);
  await assert.rejects(bob("update notifications set title='Changed'"),/permission denied/);
  assert.equal((await alice('select has_transaction_pin() AS present'))[0].present,false);
  await assert.rejects(alice('select * from transaction_pin_credentials'),/permission denied/);
  await assert.rejects(alice('select * from reconcile_account_balance($1)',recipient.id),/FORBIDDEN/);
  await assert.rejects(prepare(alice, recipient,sender,100),/FORBIDDEN/);
  await assert.rejects(prepare(alice, sender,sender,100),/own FinSight/);
  await assert.rejects(prepare(alice, sender,recipient,100,1000),/invalid amount or fee/);
  await assert.rejects(prepare(alice, sender,recipient,99999999),/INSUFFICIENT/);
  assert.equal((await prepare(alice, sender,{account_number:'0000000000'},100)).error,'Recipient unavailable');
  const anon = await connect('anon');
  await assert.rejects(anon("select resolve_finsight_recipient('0000000000')"),/permission denied/);
  await assert.rejects(send(alice,a,review,'notallowed'),/permission denied/);
  await assert.rejects(send(service,b,review,'wrong-user'),/FORBIDDEN/);
  assert.equal((await send(service,a,review,'example')).was_idempotent_replay,true);
  await assert.rejects(send(service,a,review,'different'),/not active/);
  const exp = await prepare(alice,sender,recipient,100);
  await admin("update confirmation_sessions set expires_at=now() where id=$1",exp.confirmation_session_id);
  await assert.rejects(send(service,a,exp,'expired'),/EXPIRED/);
  const retry = await prepare(alice,sender,recipient,300);
  await assert.rejects(send(service,a,{...retry,snapshot_hash:'wrong'},'bad-review'),/snapshot hash/);
  await service('begin');
  await send(service,a,retry,'again');
  await service('rollback');
  assert.deepEqual(await balances(),[12345000,13345000]);
  const copies = await Promise.all([send(service,a,retry,'again'),send(parallel,a,retry,'again')]);
  assert.equal(copies[0].transaction_id,copies[1].transaction_id);
  assert.notEqual(copies[0].was_idempotent_replay,copies[1].was_idempotent_replay);
  const forward = await prepare(alice,sender,recipient,200);
  const reverse = await prepare(bob,recipient,sender,500);
  await Promise.all([send(service,a,forward,'forward'),send(parallel,b,reverse,'reverse')]);
  assert.deepEqual(await balances(),[12345000,13345000]);
  const one = await prepare(alice,sender,recipient,8000000);
  const two = await prepare(alice,sender,recipient,8000000);
  const race = await Promise.allSettled([send(service,a,one,'first'),send(parallel,a,two,'second')]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.match(race.find(r=>r.status==='rejected').reason.message,/INSUFFICIENT/);
  assert.deepEqual(await balances(),[4345000,21345000]);
  const bill = (query,amount) => query("select execute_confirmed_bill_payment($1,$2,'airtime','MTN','08000000000',$3,'test','bill-key') AS receipt",a.id,sender.id,amount);
  const payments = await Promise.all([bill(service,20000),bill(parallel,20000)]);
  assert.equal(payments[0][0].receipt.transaction_id,payments[1][0].receipt.transaction_id);
  await assert.rejects(bill(service,30000),/another operation/);
  assert.deepEqual(await balances(),[4325000,21345000]);
  const [goal] = await alice('select * from savings_goals limit 1');
  const other = await connect('authenticated',a.id);
  await Promise.all([alice,other].map(q=>q('select record_goal_progress($1,100)',goal.id)));
  await assert.rejects(bob('select record_goal_progress($1,100)',goal.id),/unavailable/);
  assert.equal(Number((await alice('select saved_kobo from savings_goals where id=$1',goal.id))[0].saved_kobo),Number(goal.saved_kobo)+200);
  await service('select reset_demo_account_ledger($1)',a.id);
  assert.deepEqual(await balances(),[12845000,21345000]);
  assert.deepEqual(await admin(`select transaction_id from ledger_entries group by transaction_id
    having sum(case when entry_type='credit' then amount_kobo else -amount_kobo end) <> 0`),[]);
  for (const acc of [sender,recipient]) assert.equal((await service('select * from reconcile_account_balance($1)',acc.id))[0].is_balanced,true);
  const attempts = Number((await admin('select count(*) from account_lookup_attempts where user_id=$1',a.id))[0].count);
  for(let i=attempts;i<15;i++) await alice("select resolve_finsight_recipient('0000000000')");
  await assert.rejects(prepare(alice,sender,recipient,100),/RATE_LIMITED/);
  console.log('PASS ownership, notices, read persistence, expiry, rollback, retries, concurrency, bill, progress, reset, reconciliation, lookup quota');
}

let started=false;
(async () => {
  run('initdb','-A','trust','-U','postgres','--locale=C','--encoding=UTF8','--no-sync');
  run('pg_ctl','-l',join(dir,'server.log'),'-o',"-k '' -h 127.0.0.1 -p "+port,'-w','start');
  started=true;
  await test();
})().catch(err=>{ console.error(err); process.exitCode=1; }).finally(async()=>{
  await Promise.all(clients.map(c=>c.end()));
  if(started) run('pg_ctl','-m','fast','-w','stop');
  rmSync(dir,{recursive:true,force:true});
});
