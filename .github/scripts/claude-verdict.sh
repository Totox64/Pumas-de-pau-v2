#!/usr/bin/env bash
# Whether claude[bot] approved the head of a PR (claude-code-review.yml, DT-067).
#
# Approved when the newest claude[bot] review on HEAD_SHA (empty COMMENTED
# thread replies aside) is APPROVED and its body ends with
# `<!-- claude-reviewed-sha: <HEAD_SHA> -->`. This script is the single
# definition of that approval.
#
# Usage: claude-verdict.sh   (env REPO, PR_NUMBER, HEAD_SHA)
# Prints `approved` or `not approved`. Fail-closed: any API, jq or input error
# exits non-zero. Review bodies are never printed (public repository, DT-066).
#
# The workflow runs main's version. Tests: claude-verdict.test.sh (ci.yml).
set -euo pipefail
# A failing `gh` call inside $(...) fails the script.
shopt -s inherit_errexit

: "${REPO:?}" "${PR_NUMBER:?}" "${HEAD_SHA:?}"

reviews="$(gh api --paginate --slurp "repos/$REPO/pulls/$PR_NUMBER/reviews" | jq -c 'add // []')"

verdict_filter='map(select((.user.login // "") == "claude[bot]" and .commit_id == $sha
    and (.state != "COMMENTED" or (.body // "") != "")))
  | sort_by(.submitted_at) | last
  | if . != null and .state == "APPROVED"
      and ((.body // "") | test("<!-- claude-reviewed-sha: \($sha) -->\\s*\\z"))
    then "approved" else "not approved" end'

jq -r --arg sha "$HEAD_SHA" "$verdict_filter" <<<"$reviews"
