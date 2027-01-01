#!/usr/bin/env bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
adb -e install -r app-release.apk
adb -e shell wm size 1080x2400
adb -e shell wm density 340
adb -e shell settings put secure show_ime_with_hard_keyboard 0
: "${EXPO_PUBLIC_SUPABASE_ANON_KEY:?Missing disposable backend}"
if [[ -n "${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}" ]]; then
  adb -e reverse tcp:54321 tcp:54321
  sql() {
    docker exec -i supabase_db_android-ci psql -XAt -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"
  }
  export CI_RECIPIENT
  CI_RECIPIENT=$(sql -c "insert into auth.users(id,email,raw_user_meta_data) values(gen_random_uuid(),'bola@example.com','{\"full_name\":\"Bola Test\"}')" >/dev/null
    sql -c "select account_number from accounts where account_name='Bola Test'")
  [[ "$CI_RECIPIENT" =~ ^[0-9]{10}$ ]]
fi
result=0
python3 -u tests/android.py || result=$?
if [[ -n "${CI_RECIPIENT:-}" ]]; then
  sql <<'SQL'
DO $$
BEGIN
  IF (SELECT count(*) FROM accounts WHERE
        (account_name='Ada Test' AND available_balance_kobo=12645000) OR
        (account_name='Bola Test' AND available_balance_kobo=13045000)) <> 2
     OR (SELECT count(*) FROM transactions WHERE counterparty_bank_code='999001' AND amount_kobo=200000) <> 2
     OR (SELECT count(*) FROM ledger_entries l JOIN transactions t ON t.id=l.transaction_id
         WHERE t.counterparty_bank_code='999001') <> 4
     OR NOT EXISTS (SELECT FROM notifications n JOIN transactions t ON t.user_id=n.user_id AND t.id=n.transaction_id
         WHERE t.direction='credit' AND t.counterparty_bank_code='999001' AND n.body LIKE '%'||t.reference||'%')
  THEN RAISE EXCEPTION 'Internal transfer did not reconcile'; END IF;
END $$;
SQL
  echo "Verified both balances, transaction pair, four ledger entries and incoming alert."
fi
exit "$result"
