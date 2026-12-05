#!/usr/bin/env bash
# Tests for deploy-guard.sh, run by ci.yml (job ci-scripts) or locally.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/deploy-guard.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

fail() {
  echo "FAIL $1"
  failures=$((failures + 1))
}

# run_guard <require_credentials> [VAR=value...]: every secret starts filled
# with a recognizable fake value; the arguments override some of them.
run_guard() {
  local require="$1"
  shift
  : >"$work/output"
  set +e
  env -i PATH="$PATH" \
    CLOUDFLARE_API_TOKEN=tok-VALUE CLOUDFLARE_ACCOUNT_ID=acct-VALUE \
    AWS_ACCESS_KEY_ID=key-VALUE AWS_SECRET_ACCESS_KEY=secret-VALUE \
    SESSION_SECRET=session-VALUE VAPID_PRIVATE_KEY=vapid-VALUE \
    REQUIRE_CREDENTIALS="$require" GITHUB_OUTPUT="$work/output" \
    "$@" "$script" >"$work/log" 2>&1
  code=$?
  set -e
}

# check <name> <expected exit> <expected output file content>
check() {
  if [ "$code" != "$2" ]; then
    fail "$1: exit $code, expected $2"
  fi
  if [ "$(cat "$work/output")" != "$3" ]; then
    fail "$1: output '$(cat "$work/output")', expected '$3'"
  fi
  if grep -q -- '-VALUE' "$work/log"; then
    fail "$1: a secret value was printed"
  fi
}

run_guard false
check "all present (dev/staging)" 0 "has_credentials=true"

run_guard true
check "all present (prod)" 0 "has_credentials=true"

run_guard false CLOUDFLARE_API_TOKEN=
check "infra credential missing (dev/staging) -> skipped" 0 "has_credentials=false"

run_guard false AWS_SECRET_ACCESS_KEY=
check "R2 key missing (dev/staging) -> skipped" 0 "has_credentials=false"

run_guard true CLOUDFLARE_ACCOUNT_ID=
check "infra credential missing (prod) -> failure" 1 ""
grep -q CLOUDFLARE_ACCOUNT_ID "$work/log" || fail "prod failure names the missing credential"

run_guard false SESSION_SECRET=
check "required Worker secret missing (dev/staging) -> failure" 1 ""
grep -q SESSION_SECRET "$work/log" || fail "failure names SESSION_SECRET"

run_guard true VAPID_PRIVATE_KEY=
check "required Worker secret missing (prod) -> failure" 1 ""
grep -q VAPID_PRIVATE_KEY "$work/log" || fail "failure names VAPID_PRIVATE_KEY"

run_guard false CLOUDFLARE_API_TOKEN= SESSION_SECRET=
check "nothing configured (dev/staging) -> skipped" 0 "has_credentials=false"

# Infra only (deploy-infra.yml): the Worker secrets are not checked.
run_guard false CHECK_WORKER_SECRETS=false SESSION_SECRET= VAPID_PRIVATE_KEY=
check "infra only, Worker secrets missing -> credentials ok" 0 "has_credentials=true"

run_guard false CHECK_WORKER_SECRETS=false AWS_ACCESS_KEY_ID=
check "infra only, R2 key missing -> skipped" 0 "has_credentials=false"

# Only the exact value `false` disables the Worker secrets check.
run_guard false CHECK_WORKER_SECRETS=False SESSION_SECRET=
check "CHECK_WORKER_SECRETS other than false -> still checked" 1 ""

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all deploy-guard tests passed"
