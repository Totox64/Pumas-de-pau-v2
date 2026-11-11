#!/usr/bin/env bash
# Auto-merge of a PR approved by the Claude review (claude-auto-merge.yml).
#
# Squash-merges the PR only when ALL of these hold on its current head commit:
#   - open, not a draft, from this repository (not a fork), into main, without
#     merge conflict, no `no-automerge` label;
#   - no changed file among `protected_paths` (CI/CD, these merge conditions,
#     infra, wrangler config, deployment entry points): merged by a human
#     (GITHUB_TOKEN cannot merge a workflow change anyway);
#   - the newest claude[bot] review with a body on that commit is APPROVED and
#     carries the review marker of that commit (an empty COMMENTED review is a
#     thread reply, not a verdict);
#   - nobody's latest verdict is CHANGES_REQUESTED;
#   - no unresolved review thread, whoever opened it;
#   - the newest ci.yml `pull_request` run on that commit is completed + success.
# Then dispatches cd.yml on main (a merge with GITHUB_TOKEN triggers no `push`
# workflow) and deletes the PR branch. Any unmet condition, or a merge refused
# because the PR moved meanwhile: exit 0, nothing (more) written.
#
# Env: REPO, PR_NUMBER. The workflow runs main's version (workflow_run).
# Tests: claude-auto-merge.test.sh (ci.yml).
set -euo pipefail
shopt -s inherit_errexit

: "${REPO:?}" "${PR_NUMBER:?}"

skip() {
  echo "No auto-merge of PR #$PR_NUMBER: $1"
  exit 0
}

pr="$(gh api "repos/$REPO/pulls/$PR_NUMBER")"
head_sha="$(jq -r '.head.sha' <<<"$pr")"

[ "$(jq -r '.state' <<<"$pr")" = open ] || skip "not open"
[ "$(jq -r '.draft' <<<"$pr")" = false ] || skip "draft"
[ "$(jq -r '.head.repo.full_name' <<<"$pr")" = "$REPO" ] || skip "from a fork"
[ "$(jq -r '.base.ref' <<<"$pr")" = main ] || skip "base is not main"
jq -e 'any(.labels[]; .name == "no-automerge")' <<<"$pr" >/dev/null &&
  skip "no-automerge label"
# null while GitHub computes it: the merge call then decides.
[ "$(jq -r '.mergeable' <<<"$pr")" != false ] || skip "merge conflict"

# Paths merged by a human: CI/CD, these merge conditions, infra, the Worker's
# Cloudflare config and the deployment entry points the CD runs.
protected_paths='^(\.github|infra)/|(^|/)wrangler\.jsonc?$|(^|/)wrangler\.toml$|^scripts/(tf-plan-guard\.mjs|wrangler-)|^apps/api/(project\.json|tools/)'
files="$(gh api --paginate "repos/$REPO/pulls/$PR_NUMBER/files?per_page=100" | jq -cs 'add // []')"
# The files endpoint stops at 3000 entries: an unseen file could be a protected one.
[ "$(jq 'length' <<<"$files")" -ge "$(jq '.changed_files' <<<"$pr")" ] ||
  skip "file list truncated by the API"
protected="$(
  jq -r --arg re "$protected_paths" \
    'map(.filename, .previous_filename // empty) | map(select(test($re))) | first // ""' <<<"$files"
)"
[ -z "$protected" ] || skip "touches $protected (merged by a human)"

reviews="$(gh api --paginate "repos/$REPO/pulls/$PR_NUMBER/reviews?per_page=100" | jq -cs 'add // []')"
verdict="$(
  jq -r --arg sha "$head_sha" 'map(select(
      .user.login == "claude[bot]" and .commit_id == $sha
      and (.state != "COMMENTED" or (.body // "") != "")
    )) | sort_by(.submitted_at) | last
    | if . == null then "none"
      elif .state == "APPROVED"
        and ((.body // "") | test("<!-- claude-reviewed-sha: \($sha) -->\\s*\\z") | not)
      then "APPROVED without the review marker of this commit"
      else .state end' <<<"$reviews"
)"
[ "$verdict" = APPROVED ] || skip "latest Claude verdict on $head_sha is $verdict"

requesters="$(
  jq -r 'map(select(.state != "COMMENTED" and .state != "PENDING"))
    | group_by(.user.login) | map(max_by(.submitted_at))
    | map(select(.state == "CHANGES_REQUESTED") | .user.login) | join(", ")' <<<"$reviews"
)"
[ -z "$requesters" ] || skip "changes requested by $requesters"

# shellcheck disable=SC2016 # GraphQL variables, not shell ones.
query='query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    reviewThreads(first: 100) { pageInfo { hasNextPage } nodes { isResolved } }
  } }
}'
open_threads="$(
  gh api graphql -f query="$query" -F owner="${REPO%%/*}" -F name="${REPO#*/}" \
    -F number="$PR_NUMBER" |
    jq -r '.data.repository.pullRequest.reviewThreads
      | if .pageInfo.hasNextPage then "unknown" else (.nodes | map(select(.isResolved | not)) | length) end'
)"
[ "$open_threads" = 0 ] || skip "$open_threads unresolved review thread(s)"

ci="$(
  gh api "repos/$REPO/actions/workflows/ci.yml/runs?head_sha=$head_sha&event=pull_request&per_page=100" |
    jq -r '.workflow_runs | sort_by(.created_at) | last
      | if . == null then "none" else "\(.status)/\(.conclusion)" end'
)"
[ "$ci" = completed/success ] || skip "CI on $head_sha is $ci"

title="$(jq -r '.title' <<<"$pr")"
branch="$(jq -r '.head.ref' <<<"$pr")"
echo "Squash-merging PR #$PR_NUMBER at $head_sha"
# `sha` makes GitHub refuse the merge if the branch moved since the checks.
if ! gh api --method PUT "repos/$REPO/pulls/$PR_NUMBER/merge" \
  -f merge_method=squash -f sha="$head_sha" -f commit_title="$title (#$PR_NUMBER)" >/dev/null; then
  # Merged anyway (response lost, or a concurrent merge): the CD still has to
  # run, a merge by GITHUB_TOKEN triggers none. A push or a close meanwhile: the
  # next evaluation (or nobody) takes over. Anything else is a real failure.
  pr="$(gh api "repos/$REPO/pulls/$PR_NUMBER")"
  if [ "$(jq -r '.merged' <<<"$pr")" = true ]; then
    echo "::warning::Merge call of PR #$PR_NUMBER failed but the PR is merged"
  else
    [ "$(jq -r '.state' <<<"$pr")" = open ] || skip "closed meanwhile"
    [ "$(jq -r '.head.sha' <<<"$pr")" = "$head_sha" ] || skip "head moved meanwhile"
    echo "::error::Merge of PR #$PR_NUMBER refused by GitHub"
    exit 1
  fi
fi
gh api --method POST "repos/$REPO/actions/workflows/cd.yml/dispatches" -f ref=main >/dev/null
# Encoded (slashes kept): a `#` or `%` in the name must not target another branch.
encoded_branch="$(jq -rn --arg b "$branch" '$b | split("/") | map(@uri) | join("/")')"
gh api --method DELETE "repos/$REPO/git/refs/heads/$encoded_branch" >/dev/null ||
  echo "::warning::PR #$PR_NUMBER merged but branch $branch was not deleted"
