#!/usr/bin/env bash
# Tests for claude-verdict.sh, run by ci.yml (job ci-scripts) or locally.
#
# A fake `gh` prints the reviews fixture stored in $FAKE_GH_DIR/reviews.json
# (`--paginate --slurp` shape: an array of pages) and records its arguments in
# $FAKE_GH_DIR/calls. It fails when $FAKE_GH_FAIL is set.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/claude-verdict.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

mkdir -p "$work/bin"
cat >"$work/bin/gh" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"$FAKE_GH_DIR/calls"
if [ -n "${FAKE_GH_FAIL:-}" ]; then
  echo "fake gh: simulated failure" >&2
  exit 1
fi
case "$*" in
  "api --paginate --slurp repos/owner/repo/pulls/7/reviews") cat "$FAKE_GH_DIR/reviews.json" ;;
  *) echo "fake gh: unexpected call $*" >&2; exit 1 ;;
esac
EOF
chmod +x "$work/bin/gh"

HEAD=1111111111111111111111111111111111111111
OLD=2222222222222222222222222222222222222222
export FAKE_GH_DIR="$work"

marker() { printf 'Verdict.\n\n<!-- claude-reviewed-sha: %s -->' "$1"; }

review() { # review <login> <state> <commit_id> <submitted_at> <body>
  jq -cn --arg l "$1" --arg s "$2" --arg c "$3" --arg t "$4" --arg b "$5" \
    '{user:{login:$l},state:$s,commit_id:$c,submitted_at:$t,body:$b}'
}

page() { # page <review json...>: one page of reviews
  if [ $# -eq 0 ]; then echo '[]'; else printf '%s\n' "$@" | jq -cs '.'; fi
}

claude_ok="$(review 'claude[bot]' APPROVED "$HEAD" 2026-01-01T00:00:00Z "$(marker "$HEAD")")"

# run_verdict <pages json> [env assignments...]: sets $out and $code.
run_verdict() {
  local pages="$1"
  shift
  printf '%s' "$pages" >"$work/reviews.json"
  : >"$work/calls"
  code=0
  out="$(env PATH="$work/bin:$PATH" REPO=owner/repo PR_NUMBER=7 HEAD_SHA="$HEAD" \
    "$@" bash "$script" 2>&1)" || code=$?
}

assert_eq() { # assert_eq <case> <expected> <actual>
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: expected [$2], got [$3]"
    failures=$((failures + 1))
  else
    echo "ok   $1"
  fi
}

assert_contains() { # assert_contains <case> <needle> <haystack>
  if [[ "$3" == *"$2"* ]]; then
    echo "ok   $1"
  else
    echo "FAIL $1: [$2] not in [$3]"
    failures=$((failures + 1))
  fi
}

assert_not_contains() { # assert_not_contains <case> <needle> <haystack>
  if [[ "$3" == *"$2"* ]]; then
    echo "FAIL $1: [$2] found in [$3]"
    failures=$((failures + 1))
  else
    echo "ok   $1"
  fi
}

assert_nonzero() { # assert_nonzero <case> <code>
  if [ "$2" -ne 0 ]; then echo "ok   $1"; else
    echo "FAIL $1: expected a non-zero exit"
    failures=$((failures + 1))
  fi
}

run_verdict "[$(page)]"
assert_eq "no review -> not approved" "not approved" "$out"

run_verdict "[$(page "$claude_ok")]"
assert_eq "Claude approval with head marker -> approved" approved "$out"
assert_eq "Claude approval -> exit 0" 0 "$code"
assert_contains "gh called with --paginate --slurp" "--paginate --slurp" "$(cat "$work/calls")"

run_verdict "[$(page "$(review 'claude[bot]' APPROVED "$HEAD" 2026-01-01T00:00:00Z "$(marker "$HEAD")

")")]"
assert_eq "trailing whitespace after marker -> approved" approved "$out"

run_verdict "[$(page "$(review 'claude[bot]' APPROVED "$HEAD" 2026-01-01T00:00:00Z "Looks good.")")]"
assert_eq "approval without marker -> not approved" "not approved" "$out"

run_verdict "[$(page "$(review 'claude[bot]' APPROVED "$HEAD" 2026-01-01T00:00:00Z "$(marker "$OLD")")")]"
assert_eq "marker of another commit -> not approved" "not approved" "$out"

run_verdict "[$(page "$(review 'claude[bot]' APPROVED "$OLD" 2026-01-01T00:00:00Z "$(marker "$HEAD")")")]"
assert_eq "approval on an older commit -> not approved" "not approved" "$out"

run_verdict "[$(page "$claude_ok" "$(review 'claude[bot]' COMMENTED "$HEAD" 2026-01-02T00:00:00Z "")")]"
assert_eq "later empty thread reply -> approved" approved "$out"

run_verdict "[$(page "$claude_ok" "$(review 'claude[bot]' COMMENTED "$HEAD" 2026-01-02T00:00:00Z "Important: bug")")]"
assert_eq "later findings review -> not approved" "not approved" "$out"

run_verdict "[$(page "$(review claude APPROVED "$HEAD" 2026-01-01T00:00:00Z "$(marker "$HEAD")")")]"
assert_eq "impostor login 'claude' -> not approved" "not approved" "$out"

run_verdict "[$(page "$(review someone COMMENTED "$HEAD" 2026-01-01T00:00:00Z "hi")"),$(page "$claude_ok")]"
assert_eq "approval on second page -> approved" approved "$out"

run_verdict "[$(page '{"user":null,"state":"COMMENTED","commit_id":"'"$HEAD"'","submitted_at":"2026-01-01T00:00:02Z","body":"x"}' "$claude_ok")]"
assert_eq "review with null user -> approved" approved "$out"

run_verdict "[$(page "$(review 'claude[bot]' COMMENTED "$HEAD" 2025-12-31T00:00:00Z "SECRET-BODY")" "$claude_ok")]"
assert_eq "earlier findings review then approval -> approved" approved "$out"
assert_not_contains "review bodies are never printed" "SECRET-BODY" "$out"

run_verdict "[$(page "$claude_ok" "$(review 'claude[bot]' CHANGES_REQUESTED "$HEAD" 2026-01-02T00:00:00Z "Critical: bug")")]"
assert_eq "later changes requested -> not approved" "not approved" "$out"

run_verdict "[$(page "$(review 'claude[bot]' DISMISSED "$HEAD" 2026-01-01T00:00:00Z "$(marker "$HEAD")")")]"
assert_eq "dismissed approval -> not approved" "not approved" "$out"

run_verdict 'not json'
assert_nonzero "malformed API response fails" "$code"

run_verdict "[$(page "$claude_ok")]" FAKE_GH_FAIL=1
assert_nonzero "gh failure fails" "$code"

run_verdict "[$(page "$claude_ok")]" HEAD_SHA=
assert_nonzero "missing HEAD_SHA fails" "$code"

run_verdict "[$(page "$claude_ok")]" REPO=
assert_nonzero "missing REPO fails" "$code"
assert_eq "missing REPO: gh never called" "" "$(cat "$work/calls")"

run_verdict "[$(page "$claude_ok")]" PR_NUMBER=
assert_nonzero "missing PR_NUMBER fails" "$code"
assert_eq "missing PR_NUMBER: gh never called" "" "$(cat "$work/calls")"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all claude-verdict tests passed"
