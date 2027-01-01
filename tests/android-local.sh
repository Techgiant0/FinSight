#!/usr/bin/env bash
# Disposable CI runner only. Never link a project, contact hosted Supabase or use live keys.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
mkdir -p "$RUNNER_TEMP/local/supabase"
cp -r supabase/{functions,migrations} "$RUNNER_TEMP/local/supabase/"
cd "$RUNNER_TEMP/local"
cat >supabase/config.toml <<'CONFIG'
project_id = "android-ci"
[auth.email]
enable_confirmations = true
otp_length = 6
[auth.email.template.confirmation]
subject = "CI verification"
content_path = "./supabase/confirm.html"
[db.seed]
enabled = false
[functions.pin-setup]
verify_jwt = false
[functions.transfer-execute]
verify_jwt = false
CONFIG
echo '<p>Code {{ .Token }}</p>' >supabase/confirm.html
supabase start -x studio,imgproxy,logflare,vector,supavisor >"$RUNNER_TEMP/start.log" 2>&1 || {
  grep -iE 'ERROR:|failed to|invalid config' "$RUNNER_TEMP/start.log" | tail -6
  exit 1
}
anon=$(supabase status -o json | jq -er '.ANON_KEY')
echo "::add-mask::$anon"
echo "EXPO_PUBLIC_SUPABASE_ANON_KEY=$anon" >> "$GITHUB_ENV"
echo "EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321" >> "$GITHUB_ENV"
echo "PIN_PEPPER=$(openssl rand -hex 32)" > "$RUNNER_TEMP/local.env"
nohup supabase functions serve --env-file "$RUNNER_TEMP/local.env" >"$RUNNER_TEMP/edge.log" 2>&1 </dev/null &
