#!/usr/bin/env bash
# Scope of the Claude PR review (claude-code-review.yml): full, incremental or skip.
#
# A completed review ends its body (review or general comment by claude[bot])
# with `<!-- claude-reviewed-sha: <sha> -->`. The reviewed commit is the newest
# marked one that is still an ancestor of HEAD_SHA (an amend falls back to an
# older one). Outcome (written to $GITHUB_OUTPUT):
#   mode=full         no such commit (first pass, rebase);
#   mode=incremental  since=<reviewed sha>, files=<PR files changed since it>;
#   mode=skip         no PR file changed since it (head already reviewed, main merged in).
#
# Env: REPO, PR_NUMBER, HEAD_SHA, BASE_REF (default origin/main), GITHUB_OUTPUT.
# The workflow runs main's version. Tests: claude-review-scope.test.sh (ci.yml).
set -euo pipefail
# A failing `gh` call inside $(...) fails the script (the workflow then reviews in full).
shopt -s inherit_errexit

: "${REPO:?}" "${PR_NUMBER:?}" "${HEAD_SHA:?}" "${GITHUB_OUTPUT:?}"
base_ref="${BASE_REF:-origin/main}"

# "<date> <sha>" for each claude[bot] review or comment whose body ends with the marker.
marker_filter='.[] | select(.user.login == "claude[bot]")
  | ((.body // "") | capture("<!-- claude-reviewed-sha: (?<sha>[0-9a-f]{40}) -->\\s*\\z")?) as $m
  | select($m != null) | "\(.submitted_at // .created_at) \($m.sha)"'

reviewed_shas_newest_first() {
  {
    gh api --paginate "repos/$REPO/pulls/$PR_NUMBER/reviews" --jq "$marker_filter"
    gh api --paginate "repos/$REPO/issues/$PR_NUMBER/comments" --jq "$marker_filter"
  } | sort -r | cut -d ' ' -f 2
}

write_output() {
  printf '%s\n' "$@" >>"$GITHUB_OUTPUT"
}

candidates="$(reviewed_shas_newest_first)"
since=""
for candidate in $candidates; do
  if git cat-file -e "$candidate^{commit}" 2>/dev/null &&
    git merge-base --is-ancestor "$candidate" "$HEAD_SHA"; then
    since="$candidate"
    break
  fi
done

if [ -z "$since" ]; then
  echo "Full review (no reviewed commit is an ancestor of $HEAD_SHA)"
  write_output mode=full
  exit 0
fi

# Only the PR's own files: a merge of main brings changes that are not the PR's.
mapfile -t files < <(
  comm -12 \
    <(git diff --name-only "$base_ref...$HEAD_SHA" | sort) \
    <(git diff --name-only "$since" "$HEAD_SHA" | sort)
)

if [ ${#files[@]} -eq 0 ]; then
  echo "Skip: no PR file changed since $since"
  write_output mode=skip "since=$since"
  exit 0
fi

echo "Incremental review since $since: ${files[*]}"
delimiter="EOF_$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"
write_output mode=incremental "since=$since" "files<<$delimiter" "${files[@]}" "$delimiter"
