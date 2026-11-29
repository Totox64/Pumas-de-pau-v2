#!/usr/bin/env bash
# Trusted context of a PR for the Claude review (claude-code-review.yml).
#
# Fetches the review threads, reviews and general comments of the PR and keeps
# only what comes from trusted accounts: Claude, or an OWNER, MEMBER or
# COLLABORATOR author association. Anything else (CONTRIBUTOR, FIRST_TIMER,
# NONE...) is dropped, so a public repository cannot be steered by untrusted
# comments. Written to $CONTEXT_FILE:
#   {"threads":[{id,isResolved,path,line,openedByClaude,comments:[{databaseId,author,createdAt,body}]}],
#    "reviews":[{id,author,state,commitId,submittedAt,body}],
#    "comments":[{id,author,createdAt,body}]}
# `author` is "claude[bot]" for Claude, the login otherwise. A thread opened by
# an untrusted account is kept (with its state) but its comments are emptied.
# Outcome (written to $GITHUB_OUTPUT): claude_open_threads=<n>, the unresolved
# threads whose first comment (before filtering) is Claude's.
# Prints counters only, never a comment body. A truncated page fails the script.
#
# Env: REPO, PR_NUMBER, CONTEXT_FILE, GITHUB_OUTPUT.
# The workflow runs main's version. Tests: claude-review-context.test.sh (ci.yml).
set -euo pipefail
# A failing `gh` call inside $(...) fails the script.
shopt -s inherit_errexit

: "${REPO:?}" "${PR_NUMBER:?}" "${CONTEXT_FILE:?}" "${GITHUB_OUTPUT:?}"

threads_json="$(
  gh api graphql \
    -f query='query($owner: String!, $name: String!, $number: Int!) {
      repository(owner: $owner, name: $name) { pullRequest(number: $number) {
        reviewThreads(first: 100) { pageInfo { hasNextPage } nodes {
          id isResolved path line
          comments(first: 50) { pageInfo { hasNextPage } nodes {
            databaseId author { __typename login } authorAssociation body createdAt
          } }
        } }
      } } }' \
    -f owner="${REPO%%/*}" -f name="${REPO#*/}" -F number="$PR_NUMBER"
)"
reviews_json="$(gh api --paginate --slurp "repos/$REPO/pulls/$PR_NUMBER/reviews")"
comments_json="$(gh api --paginate --slurp "repos/$REPO/issues/$PR_NUMBER/comments")"

# Assignments outside `if` so that a jq failure aborts the script (fail closed).
threads_truncated="$(jq -r '.data.repository.pullRequest.reviewThreads
  | if . == null then "missing" else (.pageInfo.hasNextPage | tostring) end' <<<"$threads_json")"
if [ "$threads_truncated" != false ]; then
  echo "::error::Review threads missing or truncated (more than 100): context incomplete"
  exit 1
fi
comments_truncated="$(jq -r '[.data.repository.pullRequest.reviewThreads.nodes[].comments.pageInfo.hasNextPage] | any' <<<"$threads_json")"
if [ "$comments_truncated" != false ]; then
  echo "::error::A review thread has more than 50 comments: context incomplete"
  exit 1
fi

# The single trust predicate (DT-066): Claude by identity, otherwise OWNER,
# MEMBER or COLLABORATOR. The association list must stay aligned with the job
# condition of claude.yml.
trust_defs='
  def trusted_assoc: . as $a | ["OWNER", "MEMBER", "COLLABORATOR"] | index($a) != null;
  def graphql_claude: (.author.__typename == "Bot") and (.author.login == "claude");
  def graphql_trusted: graphql_claude or (.authorAssociation | trusted_assoc);
  def rest_claude: .user.login == "claude[bot]";
  def rest_trusted: rest_claude or (.author_association | trusted_assoc);
  def graphql_author: if graphql_claude then "claude[bot]" else .author.login end;
'

# Payloads go through files: a command-line argument is capped at 128 KiB.
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
printf '%s' "$threads_json" >"$tmp/threads.json"
printf '%s' "$reviews_json" >"$tmp/reviews.json"
printf '%s' "$comments_json" >"$tmp/comments.json"

jq -n \
  --slurpfile threads_file "$tmp/threads.json" \
  --slurpfile reviews_file "$tmp/reviews.json" \
  --slurpfile comments_file "$tmp/comments.json" \
  "$trust_defs"'
  $threads_file[0] as $threads | $reviews_file[0] as $reviews | $comments_file[0] as $comments |
  {
    threads: [
      $threads.data.repository.pullRequest.reviewThreads.nodes[]
      | (.comments.nodes[0] // null) as $first
      | {
          id, isResolved, path, line,
          openedByClaude: ($first != null and ($first | graphql_claude)),
          comments: (
            if $first != null and ($first | graphql_trusted) then
              [.comments.nodes[] | select(graphql_trusted)
                | {databaseId, author: graphql_author, createdAt, body}]
            else [] end
          )
        }
    ],
    reviews: [
      $reviews | add // [] | .[] | select(rest_trusted)
      | {id, author: .user.login, state, commitId: .commit_id, submittedAt: .submitted_at, body}
    ],
    comments: [
      $comments | add // [] | .[] | select(rest_trusted)
      | {id, author: .user.login, createdAt: .created_at, body}
    ]
  }' >"$CONTEXT_FILE"

open_threads="$(jq '[.threads[] | select(.openedByClaude and (.isResolved | not))] | length' "$CONTEXT_FILE")"
echo "claude_open_threads=$open_threads" >>"$GITHUB_OUTPUT"

dropped() { # dropped <kept> <total>
  echo $(($2 - $1))
}
total_threads="$(jq '.data.repository.pullRequest.reviewThreads.nodes | length' <<<"$threads_json")"
total_thread_comments="$(jq '[.data.repository.pullRequest.reviewThreads.nodes[].comments.nodes | length] | add // 0' <<<"$threads_json")"
total_reviews="$(jq 'add // [] | length' <<<"$reviews_json")"
total_comments="$(jq 'add // [] | length' <<<"$comments_json")"
kept_thread_comments="$(jq '[.threads[].comments | length] | add // 0' "$CONTEXT_FILE")"
kept_reviews="$(jq '.reviews | length' "$CONTEXT_FILE")"
kept_comments="$(jq '.comments | length' "$CONTEXT_FILE")"

echo "Contexte de confiance: $total_threads threads, $open_threads ouverts par Claude et non résolus"
echo "Commentaires de threads: $kept_thread_comments gardés, $(dropped "$kept_thread_comments" "$total_thread_comments") écartés"
echo "Reviews: $kept_reviews gardées, $(dropped "$kept_reviews" "$total_reviews") écartées"
echo "Commentaires généraux: $kept_comments gardés, $(dropped "$kept_comments" "$total_comments") écartés"
