#!/usr/bin/env bash
# Approvals required to merge a PR on main (merge-approvals.yml, DT-067).
#
# Rule 1: the newest claude[bot] review on HEAD_SHA (empty COMMENTED thread
# replies aside) is APPROVED and its body ends with
# `<!-- claude-reviewed-sha: <HEAD_SHA> -->`.
# Rule 2: when PR_AUTHOR is not OWNER, the newest OWNER review on HEAD_SHA
# (COMMENTED and PENDING aside) is APPROVED. Logins compare case-insensitively.
#
# Usage: merge-approvals.sh [check|claude-verdict]   (default: check)
#   check           exit 0 when both rules hold, 1 otherwise (one ::error:: per
#                   unmet rule); env REPO, PR_NUMBER, HEAD_SHA, PR_AUTHOR, OWNER.
#   claude-verdict  prints `approved` or `not approved` for rule 1 (used by
#                   claude-code-review.yml); env REPO, PR_NUMBER, HEAD_SHA.
# Fail-closed: any API, jq or input error exits non-zero. Review bodies are
# never printed (public repository, DT-066).
#
# The workflows run main's version. Tests: merge-approvals.test.sh (ci.yml).
set -euo pipefail
# A failing `gh` call inside $(...) fails the script.
shopt -s inherit_errexit

mode="${1:-check}"
case "$mode" in
  check | claude-verdict) ;;
  *)
    echo "usage: merge-approvals.sh [check|claude-verdict]" >&2
    exit 2
    ;;
esac

: "${REPO:?}" "${PR_NUMBER:?}" "${HEAD_SHA:?}"
if [ "$mode" = check ]; then
  : "${PR_AUTHOR:?}" "${OWNER:?}"
fi

reviews="$(gh api --paginate --slurp "repos/$REPO/pulls/$PR_NUMBER/reviews" | jq -c 'add // []')"

# The single definition of "Claude approved this head", shared with the review.
claude_verdict_filter='map(select((.user.login // "") == "claude[bot]" and .commit_id == $sha
    and (.state != "COMMENTED" or (.body // "") != "")))
  | sort_by(.submitted_at) | last
  | if . != null and .state == "APPROVED"
      and ((.body // "") | test("<!-- claude-reviewed-sha: \($sha) -->\\s*\\z"))
    then "approved" else "not approved" end'

owner_verdict_filter='map(select(((.user.login // "") | ascii_downcase) == ($owner | ascii_downcase)
    and .commit_id == $sha and .state != "COMMENTED" and .state != "PENDING"))
  | sort_by(.submitted_at) | last
  | if . != null and .state == "APPROVED" then "approved" else "not approved" end'

claude_verdict="$(jq -r --arg sha "$HEAD_SHA" "$claude_verdict_filter" <<<"$reviews")"

if [ "$mode" = claude-verdict ]; then
  echo "$claude_verdict"
  exit 0
fi

unmet=0
if [ "$claude_verdict" != approved ]; then
  echo "::error::claude[bot] has not approved head $HEAD_SHA"
  unmet=1
fi

author_lower="$(tr '[:upper:]' '[:lower:]' <<<"$PR_AUTHOR")"
owner_lower="$(tr '[:upper:]' '[:lower:]' <<<"$OWNER")"
if [ "$author_lower" != "$owner_lower" ]; then
  owner_verdict="$(jq -r --arg sha "$HEAD_SHA" --arg owner "$OWNER" "$owner_verdict_filter" <<<"$reviews")"
  if [ "$owner_verdict" != approved ]; then
    echo "::error::PR opened by $PR_AUTHOR: $OWNER has not approved head $HEAD_SHA"
    unmet=1
  fi
fi

if [ "$unmet" -ne 0 ]; then
  exit 1
fi
echo "Merge approvals satisfied for head $HEAD_SHA"
