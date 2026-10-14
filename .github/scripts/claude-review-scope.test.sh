#!/usr/bin/env bash
# Tests for claude-review-scope.sh, run by ci.yml (job ci-scripts) or locally.
#
# Each case builds a throwaway git repository (origin/main + PR branch) and a
# fake `gh` that applies the script's real `--jq` filter to a JSON fixture.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/claude-review-scope.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

# Fake gh: prints the fixture matching the endpoint, filtered by --jq.
mkdir -p "$work/bin"
cat >"$work/bin/gh" <<'EOF'
#!/usr/bin/env bash
jq_filter="."
endpoint=""
while [ $# -gt 0 ]; do
  case "$1" in
    --jq) jq_filter="$2"; shift 2 ;;
    repos/*) endpoint="$1"; shift ;;
    *) shift ;;
  esac
done
case "$endpoint" in
  */reviews) fixture="$FAKE_GH_REVIEWS" ;;
  */comments) fixture="$FAKE_GH_COMMENTS" ;;
  *) echo "fake gh: unexpected endpoint $endpoint" >&2; exit 1 ;;
esac
printf '%s' "$fixture" | jq -r "$jq_filter"
EOF
chmod +x "$work/bin/gh"

# new_repo: fresh repository in $repo with an origin/main ref and a `pr` branch.
new_repo() {
  repo="$work/repo-$RANDOM$RANDOM"
  git init -q -b main "$repo"
  git -C "$repo" config user.email test@example.com
  git -C "$repo" config user.name test
  commit_file app.ts "v1"
  commit_file other.ts "v1"
  git -C "$repo" update-ref refs/remotes/origin/main HEAD
  git -C "$repo" checkout -q -b pr
}

commit_file() {
  printf '%s\n' "$2" >"$repo/$1"
  git -C "$repo" add "$1"
  git -C "$repo" commit -q -m "change $1"
}

sha() { git -C "$repo" rev-parse "${1:-HEAD}"; }

marker() { printf 'Summary.\n\n<!-- claude-reviewed-sha: %s -->\n' "$1"; }

review_json() { # review_json <login> <body> <submitted_at>
  jq -cn --arg l "$1" --arg b "$2" --arg s "$3" '{user:{login:$l},body:$b,submitted_at:$s}'
}

comment_json() { # comment_json <login> <body> <created_at>
  jq -cn --arg l "$1" --arg b "$2" --arg c "$3" '{user:{login:$l},body:$b,created_at:$c}'
}

# run_scope <reviews json array> <comments json array>: runs the script, sets $out.
run_scope() {
  out="$work/output-$RANDOM$RANDOM"
  : >"$out"
  (
    cd "$repo"
    PATH="$work/bin:$PATH" FAKE_GH_REVIEWS="$1" FAKE_GH_COMMENTS="$2" \
      REPO=owner/repo PR_NUMBER=7 HEAD_SHA="$(sha)" BASE_REF=origin/main \
      GITHUB_OUTPUT="$out" "$script" >/dev/null
  )
}

# output_value <key>: reads a single-line or heredoc-style value from $out.
output_value() {
  awk -v key="$1" '
    $0 ~ "^" key "<<" { delim = substr($0, length(key) + 3); inblock = 1; next }
    inblock && $0 == delim { exit }
    inblock { print; next }
    index($0, key "=") == 1 { print substr($0, length(key) + 2); exit }
  ' "$out"
}

assert_eq() { # assert_eq <case> <expected> <actual>
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: expected [$2], got [$3]"
    failures=$((failures + 1))
  else
    echo "ok   $1"
  fi
}

# --- Cases -----------------------------------------------------------------

# No previous Claude review: full review.
new_repo
commit_file app.ts "v2"
run_scope "[$(review_json someone "$(marker "$(sha)")" 2026-01-01T00:00:00Z)]" "[]"
assert_eq "first pass -> full" full "$(output_value mode)"

# A Claude review without marker (thread reply, older workflow) does not count.
run_scope "[$(review_json 'claude[bot]' "Looks fine." 2026-01-01T00:00:00Z)]" "[]"
assert_eq "review without marker -> full" full "$(output_value mode)"

# A marked Claude review on an ancestor: incremental review of the delta only.
new_repo
commit_file app.ts "v2"
reviewed="$(sha)"
commit_file app.ts "v3"
run_scope "[$(review_json 'claude[bot]' "$(marker "$reviewed")" 2026-01-01T00:00:00Z)]" "[]"
assert_eq "fix pushed -> incremental" incremental "$(output_value mode)"
assert_eq "fix pushed -> since" "$reviewed" "$(output_value since)"
assert_eq "fix pushed -> files" app.ts "$(output_value files)"

# The newest marker wins, whether in a review body or a general comment.
new_repo
commit_file app.ts "v2"
older="$(sha)"
commit_file other.ts "v2"
newer="$(sha)"
commit_file app.ts "v3"
run_scope "[$(review_json 'claude[bot]' "$(marker "$older")" 2026-01-01T00:00:00Z)]" \
  "[$(comment_json 'claude[bot]' "$(marker "$newer")" 2026-01-02T00:00:00Z)]"
assert_eq "comment marker newer -> since" "$newer" "$(output_value since)"
run_scope "[$(review_json 'claude[bot]' "$(marker "$newer")" 2026-01-03T00:00:00Z)]" \
  "[$(comment_json 'claude[bot]' "$(marker "$older")" 2026-01-02T00:00:00Z)]"
assert_eq "review marker newer -> since" "$newer" "$(output_value since)"

# A marker posted by someone else is ignored.
new_repo
commit_file app.ts "v2"
reviewed="$(sha)"
commit_file app.ts "v3"
run_scope "[]" "[$(comment_json mallory "$(marker "$reviewed")" 2026-01-02T00:00:00Z)]"
assert_eq "foreign marker -> full" full "$(output_value mode)"

# A marker that does not end the body (quoted from the PR content) is ignored.
run_scope "[]" \
  "[$(comment_json 'claude[bot]' "Quote: <!-- claude-reviewed-sha: $reviewed --> and more." 2026-01-02T00:00:00Z)]"
assert_eq "quoted marker -> full" full "$(output_value mode)"

# Rebase: no reviewed commit is an ancestor any more.
new_repo
commit_file app.ts "v2"
reviewed="$(sha)"
git -C "$repo" reset -q --hard origin/main
commit_file app.ts "v2 rewritten"
run_scope "[$(review_json 'claude[bot]' "$(marker "$reviewed")" 2026-01-01T00:00:00Z)]" "[]"
assert_eq "rebased -> full" full "$(output_value mode)"

# Amend of the last commit: falls back to the newest marker still an ancestor.
new_repo
commit_file app.ts "v2"
kept="$(sha)"
commit_file app.ts "v3"
amended="$(sha)"
git -C "$repo" reset -q --hard "$kept"
commit_file app.ts "v3 amended"
run_scope "[$(review_json 'claude[bot]' "$(marker "$kept")" 2026-01-01T00:00:00Z),$(
  review_json 'claude[bot]' "$(marker "$amended")" 2026-01-02T00:00:00Z
)]" "[]"
assert_eq "amended -> incremental" incremental "$(output_value mode)"
assert_eq "amended -> since" "$kept" "$(output_value since)"

# Reviewed commit unknown to the clone (garbage-collected after a force-push).
new_repo
commit_file app.ts "v2"
run_scope "[$(review_json 'claude[bot]' "$(marker 0123456789abcdef0123456789abcdef01234567)" 2026-01-01T00:00:00Z)]" "[]"
assert_eq "unknown sha -> full" full "$(output_value mode)"

# Merging main into the PR: main's own files are not part of the delta.
new_repo
commit_file app.ts "v2"
reviewed="$(sha)"
git -C "$repo" checkout -q main
commit_file other.ts "main v2"
git -C "$repo" update-ref refs/remotes/origin/main HEAD
git -C "$repo" checkout -q pr
git -C "$repo" merge -q --no-edit main
run_scope "[$(review_json 'claude[bot]' "$(marker "$reviewed")" 2026-01-01T00:00:00Z)]" "[]"
assert_eq "main merged only -> skip" skip "$(output_value mode)"

# Merging main then fixing a PR file: only the PR file is in the delta.
commit_file app.ts "v3"
run_scope "[$(review_json 'claude[bot]' "$(marker "$reviewed")" 2026-01-01T00:00:00Z)]" "[]"
assert_eq "main merged + fix -> incremental" incremental "$(output_value mode)"
assert_eq "main merged + fix -> files" app.ts "$(output_value files)"

# Head already reviewed (re-run, reopened PR): nothing to review.
new_repo
commit_file app.ts "v2"
run_scope "[$(review_json 'claude[bot]' "$(marker "$(sha)")" 2026-01-01T00:00:00Z)]" "[]"
assert_eq "head already reviewed -> skip" skip "$(output_value mode)"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"
