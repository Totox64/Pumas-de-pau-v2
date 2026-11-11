#!/usr/bin/env bash
# Tests for claude-auto-merge.sh, run by ci.yml (job ci-scripts) or locally.
#
# A fake `gh` serves JSON fixtures for the read endpoints and records every
# write call (method + endpoint + fields) in a log the cases assert on.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/claude-auto-merge.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

mkdir -p "$work/bin"
cat >"$work/bin/gh" <<'EOF'
#!/usr/bin/env bash
[ "$1" = api ] || { echo "fake gh: unexpected command $1" >&2; exit 1; }
shift
method=GET
endpoint=""
fields=()
while [ $# -gt 0 ]; do
  case "$1" in
    --method) method="$2"; shift 2 ;;
    -f | -F) fields+=("$2"); shift 2 ;;
    --paginate) shift ;;
    *) endpoint="$1"; shift ;;
  esac
done
if [ "$method" != GET ]; then
  echo "$method $endpoint ${fields[*]}" >>"$FAKE_GH_CALLS"
  if [ "$endpoint" = "repos/owner/repo/pulls/7/merge" ] && [ -n "${FAKE_GH_MERGE_FAILS:-}" ]; then
    echo "fake gh: merge refused" >&2
    exit 1
  fi
  echo '{}'
  exit 0
fi
case "$endpoint" in
  repos/owner/repo/pulls/7)
    # After a merge attempt, the PR as GitHub then reports it (if set).
    if [ -n "${FAKE_GH_PR_AFTER:-}" ] && grep -q '^PUT ' "$FAKE_GH_CALLS"; then
      printf '%s' "$FAKE_GH_PR_AFTER"
    else
      printf '%s' "$FAKE_GH_PR"
    fi
    ;;
  repos/owner/repo/pulls/7/reviews*) printf '%s' "$FAKE_GH_REVIEWS" ;;
  repos/owner/repo/pulls/7/files*) printf '%s' "$FAKE_GH_FILES" ;;
  graphql) printf '%s' "$FAKE_GH_THREADS" ;;
  repos/owner/repo/actions/workflows/ci.yml/runs*) printf '%s' "$FAKE_GH_CI_RUNS" ;;
  *) echo "fake gh: unexpected endpoint $endpoint" >&2; exit 1 ;;
esac
EOF
chmod +x "$work/bin/gh"

head_sha=1111111111111111111111111111111111111111
old_sha=2222222222222222222222222222222222222222

pr_json() { # pr_json [jq update applied to a mergeable PR]
  jq -cn --arg sha "$head_sha" '{
    number: 7, state: "open", draft: false, title: "feat: thing", changed_files: 1,
    labels: [{name: "enhancement"}],
    head: {sha: $sha, ref: "feat/thing", repo: {full_name: "owner/repo"}},
    base: {ref: "main", repo: {full_name: "owner/repo"}}
  }' | jq -c "${1:-.}"
}

review() { # review <login> <state> <commit sha> <submitted_at> [body]
  jq -cn --arg l "$1" --arg s "$2" --arg c "$3" --arg t "$4" --arg b "${5-Verdict.}" \
    '{user: {login: $l}, state: $s, commit_id: $c, submitted_at: $t, body: $b}'
}

marker() { printf 'No remaining feedback.\n\n<!-- claude-reviewed-sha: %s -->\n' "$1"; }

approved() { review 'claude[bot]' APPROVED "$head_sha" 2026-01-02T00:00:00Z "$(marker "$head_sha")"; }

files() { # files <filename> [previous_filename]
  jq -cn --arg f "$1" --arg p "${2-}" '[{filename: $f} + (if $p == "" then {} else {previous_filename: $p} end)]'
}

threads() { # threads <isResolved,...> [hasNextPage]
  jq -cn --arg r "$1" --argjson next "${2:-false}" '{data: {repository: {pullRequest: {
    reviewThreads: {pageInfo: {hasNextPage: $next},
      nodes: ($r | split(",") | map(select(. != "")) | map({isResolved: (. == "true")}))}
  }}}}'
}

ci_run() { # ci_run <status> <conclusion> <created_at>
  jq -cn --arg s "$1" --arg c "$2" --arg t "$3" \
    '{status: $s, conclusion: (if $c == "" then null else $c end), created_at: $t}'
}

ci_runs() { jq -cn --argjson runs "[$(IFS=,; echo "$*")]" '{workflow_runs: $runs}'; }

# run_merge: runs the script with the current fixtures; sets $calls and $status.
run_merge() {
  calls="$work/calls-$RANDOM$RANDOM"
  : >"$calls"
  status=0
  PATH="$work/bin:$PATH" FAKE_GH_CALLS="$calls" \
    FAKE_GH_PR="$PR" FAKE_GH_REVIEWS="$REVIEWS" FAKE_GH_THREADS="$THREADS" FAKE_GH_FILES="$FILES" \
    FAKE_GH_CI_RUNS="$CI_RUNS" FAKE_GH_MERGE_FAILS="${MERGE_FAILS:-}" FAKE_GH_PR_AFTER="${PR_AFTER:-}" \
    REPO=owner/repo PR_NUMBER=7 "$script" >/dev/null 2>&1 || status=$?
}

defaults() {
  PR="$(pr_json)"
  REVIEWS="[$(approved)]"
  FILES="$(files apps/club/src/app.ts)"
  THREADS="$(threads "true")"
  CI_RUNS="$(ci_runs "$(ci_run completed success 2026-01-01T00:00:00Z)")"
  MERGE_FAILS=""
  PR_AFTER=""
}

assert_eq() { # assert_eq <case> <expected> <actual>
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: expected [$2], got [$3]"
    failures=$((failures + 1))
  else
    echo "ok   $1"
  fi
}

assert_no_write() { # assert_no_write <case>
  assert_eq "$1 -> exit 0" 0 "$status"
  assert_eq "$1 -> no write" "" "$(cat "$calls")"
}

merged_line="PUT repos/owner/repo/pulls/7/merge merge_method=squash sha=$head_sha commit_title=feat: thing (#7)"
dispatch_line="POST repos/owner/repo/actions/workflows/cd.yml/dispatches ref=main"
delete_line="DELETE repos/owner/repo/git/refs/heads/feat/thing "

# --- Cases -----------------------------------------------------------------

defaults
run_merge
assert_eq "all green -> exit 0" 0 "$status"
assert_eq "all green -> squash merge, CD dispatch, branch deleted" \
  "$merged_line"$'\n'"$dispatch_line"$'\n'"$delete_line" "$(cat "$calls")"

defaults
PR="$(pr_json '.draft = true')"
run_merge
assert_no_write "draft"

defaults
PR="$(pr_json '.labels += [{name: "no-automerge"}]')"
run_merge
assert_no_write "no-automerge label"

defaults
PR="$(pr_json '.head.repo.full_name = "fork/repo"')"
run_merge
assert_no_write "fork"

defaults
PR="$(pr_json '.state = "closed"')"
run_merge
assert_no_write "closed"

defaults
PR="$(pr_json '.base.ref = "release"')"
run_merge
assert_no_write "base is not main"

for path in .github/scripts/claude-auto-merge.sh .github/workflows/ci.yml \
  infra/terraform/main.tf apps/api/wrangler.toml apps/api/wrangler.jsonc \
  scripts/tf-plan-guard.mjs scripts/wrangler-dev.sh apps/api/project.json \
  apps/api/tools/inject-wrangler-ids.mjs; do
  defaults
  FILES="$(files "$path")"
  run_merge
  assert_no_write "PR touches $path"
done

defaults
PR="$(pr_json '.changed_files = 2')"
run_merge
assert_no_write "file list truncated by the API"

defaults
FILES="$(files docs/ci.md .github/workflows/ci.yml)"
run_merge
assert_no_write "PR moves a workflow out of .github"

defaults
PR="$(pr_json '.mergeable = false')"
run_merge
assert_no_write "merge conflict"

defaults
PR="$(pr_json '.mergeable = null')"
run_merge
assert_eq "mergeability not computed yet -> merge attempted" \
  "$merged_line" "$(head -n 1 "$calls")"

defaults
REVIEWS="[]"
run_merge
assert_no_write "no review"

defaults
REVIEWS="[$(review 'claude[bot]' APPROVED "$head_sha" 2026-01-02T00:00:00Z "LGTM")]"
run_merge
assert_no_write "approval without review marker"

defaults
REVIEWS="[$(review 'claude[bot]' APPROVED "$head_sha" 2026-01-02T00:00:00Z "$(marker "$old_sha")")]"
run_merge
assert_no_write "approval marked for another commit"

defaults
REVIEWS="[$(review 'claude[bot]' APPROVED "$head_sha" 2026-01-02T00:00:00Z "$(marker "$head_sha")Quoted.")]"
run_merge
assert_no_write "marker not ending the approval"

defaults
REVIEWS="[$(review someone CHANGES_REQUESTED "$old_sha" 2026-01-01T00:00:00Z),$(approved)]"
run_merge
assert_no_write "changes requested by someone"

defaults
REVIEWS="[$(review someone CHANGES_REQUESTED "$old_sha" 2026-01-01T00:00:00Z),$(
  review someone APPROVED "$old_sha" 2026-01-01T12:00:00Z
),$(approved)]"
run_merge
assert_eq "changes requested then approved by the same person -> merged" \
  "$merged_line" "$(head -n 1 "$calls")"

defaults
REVIEWS="[$(review 'claude[bot]' APPROVED "$old_sha" 2026-01-02T00:00:00Z)]"
run_merge
assert_no_write "approval on an older commit"

defaults
REVIEWS="[$(review someone APPROVED "$head_sha" 2026-01-02T00:00:00Z)]"
run_merge
assert_no_write "approval by someone else"

defaults
REVIEWS="[$(approved),$(review 'claude[bot]' COMMENTED "$head_sha" 2026-01-03T00:00:00Z)]"
run_merge
assert_no_write "findings review after the approval"

defaults
REVIEWS="[$(review 'claude[bot]' COMMENTED "$old_sha" 2026-01-01T00:00:00Z),$(approved)]"
run_merge
assert_eq "findings on an older commit, then approval -> merged" \
  "$merged_line" "$(head -n 1 "$calls")"

defaults
REVIEWS="[$(approved),$(review 'claude[bot]' COMMENTED "$head_sha" 2026-01-03T00:00:00Z "")]"
run_merge
assert_eq "empty thread reply after the approval -> merged" \
  "$merged_line" "$(head -n 1 "$calls")"

defaults
THREADS="$(threads "true,false")"
run_merge
assert_no_write "unresolved thread"

defaults
THREADS="$(threads "true" true)"
run_merge
assert_no_write "more threads than one page"

defaults
CI_RUNS="$(ci_runs)"
run_merge
assert_no_write "no CI run"

defaults
CI_RUNS="$(ci_runs "$(ci_run in_progress "" 2026-01-01T00:00:00Z)")"
run_merge
assert_no_write "CI in progress"

defaults
CI_RUNS="$(ci_runs "$(ci_run completed failure 2026-01-01T00:00:00Z)")"
run_merge
assert_no_write "CI failed"

defaults
CI_RUNS="$(ci_runs "$(ci_run completed success 2026-01-02T00:00:00Z)" \
  "$(ci_run completed failure 2026-01-01T00:00:00Z)")"
run_merge
assert_eq "newest CI run green -> merged" "$merged_line" "$(head -n 1 "$calls")"

defaults
CI_RUNS="$(ci_runs "$(ci_run completed success 2026-01-01T00:00:00Z)" \
  "$(ci_run completed failure 2026-01-02T00:00:00Z)")"
run_merge
assert_no_write "newest CI run red"

defaults
PR="$(pr_json '.head.ref = "feat/x#y"')"
run_merge
assert_eq "branch name is URL-encoded" \
  "DELETE repos/owner/repo/git/refs/heads/feat/x%23y " "$(tail -n 1 "$calls")"

defaults
MERGE_FAILS=1
run_merge
assert_eq "merge refused -> exit 1" 1 "$status"
assert_eq "merge refused -> no CD dispatch" "$merged_line" "$(cat "$calls")"

defaults
MERGE_FAILS=1
PR_AFTER="$(pr_json ".head.sha = \"$old_sha\"")"
run_merge
assert_eq "merge refused, head moved meanwhile -> exit 0" 0 "$status"
assert_eq "merge refused, head moved meanwhile -> no CD dispatch" "$merged_line" "$(cat "$calls")"

defaults
MERGE_FAILS=1
PR_AFTER="$(pr_json '.state = "closed"')"
run_merge
assert_eq "merge refused, PR closed meanwhile -> exit 0" 0 "$status"
assert_eq "merge refused, PR closed meanwhile -> no CD dispatch" "$merged_line" "$(cat "$calls")"

# The merge went through but its response was lost: the CD must still run.
defaults
MERGE_FAILS=1
PR_AFTER="$(pr_json '.state = "closed" | .merged = true')"
run_merge
assert_eq "merge response lost -> exit 0" 0 "$status"
assert_eq "merge response lost -> CD dispatch, branch deleted" \
  "$merged_line"$'\n'"$dispatch_line"$'\n'"$delete_line" "$(cat "$calls")"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"
