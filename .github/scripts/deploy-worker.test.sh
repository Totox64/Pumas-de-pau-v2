#!/usr/bin/env bash
# Tests for deploy-worker.sh, run by ci.yml (job ci-scripts) or locally.
# A fake `pnpm` on PATH records the exact argv the script runs: the guard that
# the secrets file really reaches `wrangler deploy` (an `nx run` wrapper would
# silently drop it).
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
script="$script_dir/deploy-worker.sh"
api_dir="$(cd "$script_dir/../../apps/api" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

mkdir "$work/bin"
cat >"$work/bin/pnpm" <<'EOF'
#!/usr/bin/env bash
{
  pwd
  printf '%s\n' "$@"
} >"$FAKE_PNPM_ARGS"
exit "${FAKE_PNPM_EXIT:-0}"
EOF
chmod +x "$work/bin/pnpm"
export FAKE_PNPM_ARGS="$work/args"

secrets="$work/worker-secrets.json"
echo '{}' >"$secrets"

fail() {
  echo "FAIL $1"
  failures=$((failures + 1))
}

# run <expected exit> <args...>: runs the script with the fake pnpm.
run() {
  local expected="$1"
  shift
  rm -f "$FAKE_PNPM_ARGS"
  set +e
  PATH="$work/bin:$PATH" "$script" "$@" >/dev/null 2>&1
  local code=$?
  set -e
  [ "$code" = "$expected" ]
}

run 0 prod "$secrets" || fail "nominal run: wrong exit code"
expected_args="$api_dir
exec
wrangler
deploy
--env
prod
--secrets-file
$secrets"
if [ "$(cat "$FAKE_PNPM_ARGS" 2>/dev/null)" != "$expected_args" ]; then
  fail "nominal run: wrangler deploy not called from apps/api with --env and --secrets-file"
fi

# A relative secrets path stays valid once the script is in apps/api.
(cd "$work" && run 0 prod worker-secrets.json) ||
  fail "relative secrets path: wrong exit code"
if [ "$(tail -n 1 "$FAKE_PNPM_ARGS" 2>/dev/null)" != "$secrets" ]; then
  fail "relative secrets path: not resolved to an absolute path"
fi

FAKE_PNPM_EXIT=7 run 7 staging "$secrets" ||
  fail "wrangler failure: exit code not propagated"

run 1 prod "$work/missing.json" || fail "missing secrets file: not refused"
[ ! -e "$FAKE_PNPM_ARGS" ] || fail "missing secrets file: wrangler still called"

run 2 "" "$secrets" || fail "empty env: not refused with exit 2"
[ ! -e "$FAKE_PNPM_ARGS" ] || fail "empty env: wrangler still called"

run 2 prod || fail "missing argument: not refused with exit 2"
run 2 || fail "no argument: not refused with exit 2"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all deploy-worker tests passed"
