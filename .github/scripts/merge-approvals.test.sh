#!/usr/bin/env bash
# Tests for merge-approvals.sh, run by ci.yml (job ci-scripts) or locally.
#
# A fake `gh` prints the reviews fixture stored in $FAKE_GH_DIR/reviews.json
# (`--paginate --slurp` shape: an array of pages) and records its arguments in
# $FAKE_GH_DIR/calls. It fails when $FAKE_GH_FAIL is set.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/merge-approvals.sh"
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
owner_ok="$(review Totox64 APPROVED "$HEAD" 2026-01-01T00:00:01Z "")"

# run_mode <mode> <pages json> [env assignments...]: sets $out and $code.
run_mode() {
  local mode="$1" pages="$2"
  shift 2
  printf '%s' "$pages" >"$work/reviews.json"
  : >"$work/calls"
  code=0
  out="$(env PATH="$work/bin:$PATH" REPO=owner/repo PR_NUMBER=7 HEAD_SHA="$HEAD" \
    PR_AUTHOR=Totox64 OWNER=Totox64 "$@" bash "$script" "$mode" 2>&1)" || code=$?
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

assert_nonzero() { # assert_nonzero <case> <code>
  if [ "$2" -ne 0 ]; then echo "ok   $1"; else
    echo "FAIL $1: expected a non-zero exit"
    failures=$((failures + 1))
  fi
}

# --- claude-verdict ----------------------------------------------------------

run_mode claude-verdict "[$(page)]"
assert_eq "no review -> not approved" "not approved" "$out"

run_mode claude-verdict "[$(page "$claude_ok")]"
assert_eq "Claude approval with head marker -> approved" approved "$out"
assert_eq "Claude approval -> exit 0" 0 "$code"
assert_contains "gh called with --paginate --slurp" "--paginate --slurp" "$(cat "$work/calls")"

run_mode claude-verdict "[$(page "$(review 'claude[bot]' APPROVED "$HEAD" 2026-01-01T00:00:00Z "$(marker "$HEAD")

")")]"
assert_eq "trailing whitespace after marker -> approved" approved "$out"

run_mode claude-verdict "[$(page "$(review 'claude[bot]' APPROVED "$HEAD" 2026-01-01T00:00:00Z "Looks good.")")]"
assert_eq "approval without marker -> not approved" "not approved" "$out"

run_mode claude-verdict "[$(page "$(review 'claude[bot]' APPROVED "$HEAD" 2026-01-01T00:00:00Z "$(marker "$OLD")")")]"
assert_eq "marker of another commit -> not approved" "not approved" "$out"

run_mode claude-verdict "[$(page "$(review 'claude[bot]' APPROVED "$OLD" 2026-01-01T00:00:00Z "$(marker "$HEAD")")")]"
assert_eq "approval on an older commit -> not approved" "not approved" "$out"

run_mode claude-verdict "[$(page "$claude_ok" "$(review 'claude[bot]' COMMENTED "$HEAD" 2026-01-02T00:00:00Z "")")]"
assert_eq "later empty thread reply -> approved" approved "$out"

run_mode claude-verdict "[$(page "$claude_ok" "$(review 'claude[bot]' COMMENTED "$HEAD" 2026-01-02T00:00:00Z "Important: bug")")]"
assert_eq "later findings review -> not approved" "not approved" "$out"

run_mode claude-verdict "[$(page "$(review claude APPROVED "$HEAD" 2026-01-01T00:00:00Z "$(marker "$HEAD")")")]"
assert_eq "impostor login 'claude' -> not approved" "not approved" "$out"

run_mode claude-verdict "[$(page "$(review someone COMMENTED "$HEAD" 2026-01-01T00:00:00Z "hi")"),$(page "$claude_ok")]"
assert_eq "approval on second page -> approved" approved "$out"

run_mode claude-verdict "[$(page '{"user":null,"state":"COMMENTED","commit_id":"'"$HEAD"'","submitted_at":"2026-01-01T00:00:02Z","body":"x"}' "$claude_ok")]"
assert_eq "review with null user -> approved" approved "$out"

run_mode claude-verdict "[$(page "$claude_ok")]" FAKE_GH_FAIL=1
assert_nonzero "claude-verdict: gh failure fails" "$code"

# --- check ------------------------------------------------------------------

run_mode check "[$(page "$claude_ok")]"
assert_eq "owner PR + Claude approval -> pass" 0 "$code"

run_mode check "[$(page)]"
assert_eq "owner PR without Claude approval -> fail" 1 "$code"
assert_contains "missing Claude approval -> error annotation" "::error::" "$out"
assert_contains "missing Claude approval -> names claude[bot]" "claude[bot]" "$out"

run_mode check "[$(page "$claude_ok" "$owner_ok")]" PR_AUTHOR=contrib
assert_eq "other author + Claude + owner approvals -> pass" 0 "$code"

run_mode check "[$(page "$claude_ok")]" PR_AUTHOR=contrib
assert_eq "other author + Claude only -> fail" 1 "$code"
assert_contains "missing owner approval -> names the owner" "Totox64" "$out"

run_mode check "[$(page "$owner_ok")]" PR_AUTHOR=contrib
assert_eq "other author + owner only -> fail" 1 "$code"

run_mode check "[$(page "$claude_ok" "$(review Totox64 APPROVED "$OLD" 2026-01-01T00:00:01Z "")")]" PR_AUTHOR=contrib
assert_eq "owner approval on an older commit -> fail" 1 "$code"

run_mode check "[$(page "$claude_ok" "$owner_ok" "$(review Totox64 CHANGES_REQUESTED "$HEAD" 2026-01-02T00:00:00Z "no")")]" PR_AUTHOR=contrib
assert_eq "owner approval then changes requested -> fail" 1 "$code"

run_mode check "[$(page "$claude_ok" "$owner_ok" "$(review Totox64 COMMENTED "$HEAD" 2026-01-02T00:00:00Z "nit")")]" PR_AUTHOR=contrib
assert_eq "owner approval then comment -> pass" 0 "$code"

run_mode check "[$(page "$claude_ok" "$(review Totox64 DISMISSED "$HEAD" 2026-01-01T00:00:01Z "")")]" PR_AUTHOR=contrib
assert_eq "dismissed owner approval -> fail" 1 "$code"

run_mode check "[$(page "$claude_ok" "$(review collab APPROVED "$HEAD" 2026-01-01T00:00:01Z "")")]" PR_AUTHOR=contrib
assert_eq "third-party approval does not replace the owner -> fail" 1 "$code"

run_mode check "[$(page "$(review collab APPROVED "$HEAD" 2026-01-01T00:00:01Z "")")]"
assert_eq "third-party approval does not replace Claude -> fail" 1 "$code"

run_mode check "[$(page "$claude_ok" "$owner_ok")]" PR_AUTHOR=contrib OWNER=totox64
assert_eq "owner login case-insensitive -> pass" 0 "$code"

run_mode check "[$(page "$claude_ok")]" PR_AUTHOR=totox64
assert_eq "author login case-insensitive -> owner exemption" 0 "$code"

run_mode check "[$(page "$claude_ok")]" PR_AUTHOR=
assert_nonzero "missing PR_AUTHOR fails" "$code"

run_mode check "[$(page "$claude_ok")]" FAKE_GH_FAIL=1
assert_nonzero "check: gh failure fails" "$code"

run_mode check "[$(page "$claude_ok")]" HEAD_SHA=
assert_nonzero "missing HEAD_SHA fails" "$code"

run_mode bogus "[$(page "$claude_ok")]"
assert_eq "unknown subcommand -> exit 2" 2 "$code"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all merge-approvals tests passed"
