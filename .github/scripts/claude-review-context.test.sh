#!/usr/bin/env bash
# Tests for claude-review-context.sh, run by ci.yml (job ci-scripts) or locally.
#
# A fake `gh` prints the JSON fixtures stored in $FAKE_GH_DIR (graphql, reviews,
# issue comments; REST fixtures have the `--paginate --slurp` shape: an array of
# pages). Files, not env vars: an env var is capped at 128 KiB. A call whose
# arguments contain $FAKE_GH_FAIL fails.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/claude-review-context.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

mkdir -p "$work/bin"
cat >"$work/bin/gh" <<'EOF2'
#!/usr/bin/env bash
if [ -n "${FAKE_GH_FAIL:-}" ] && [[ "$*" == *"$FAKE_GH_FAIL"* ]]; then
  echo "fake gh: simulated failure" >&2
  exit 1
fi
case "$*" in
  *graphql*) cat "$FAKE_GH_DIR/graphql.json" ;;
  *repos/*/reviews*) cat "$FAKE_GH_DIR/reviews.json" ;;
  *repos/*/comments*) cat "$FAKE_GH_DIR/comments.json" ;;
  *) echo "fake gh: unexpected call $*" >&2; exit 1 ;;
esac
EOF2
chmod +x "$work/bin/gh"

# --- Fixtures --------------------------------------------------------------

comment_node() { # comment_node <databaseId> <typename> <login> <association> <body>
  jq -cn --argjson id "$1" --arg t "$2" --arg l "$3" --arg a "$4" --arg b "$5" \
    '{databaseId:$id,author:{__typename:$t,login:$l},authorAssociation:$a,body:$b,createdAt:"2026-01-01T00:00:00Z"}'
}

thread_node() { # thread_node <id> <isResolved> <comment nodes...>
  local id="$1" resolved="$2"
  shift 2
  printf '%s\n' "$@" | jq -cs --arg id "$id" --argjson r "$resolved" \
    '{id:$id,isResolved:$r,path:"a.ts",line:3,comments:{pageInfo:{hasNextPage:false},nodes:.}}'
}

graphql_response() { # graphql_response <hasNextPage> <thread nodes...>
  local next="$1"
  shift
  if [ $# -eq 0 ]; then
    echo '[]'
  else
    printf '%s\n' "$@" | jq -cs '.'
  fi | jq -c --argjson n "$next" \
    '{data:{repository:{pullRequest:{reviewThreads:{pageInfo:{hasNextPage:$n},nodes:.}}}}}'
}

claude_first="$(comment_node 1 Bot claude NONE "claude opens")"
t1="$(thread_node T1 false "$claude_first" \
  "$(comment_node 2 User owner OWNER "owner reply")" \
  "$(comment_node 3 User mallory NONE "SECRET-BODY-MARKER mallory reply")" \
  "$(comment_node 4 User claude NONE "impostor reply")" \
  "$(comment_node 5 User contrib CONTRIBUTOR "contrib reply")")"
t2="$(thread_node T2 true "$claude_first")"
t3="$(thread_node T3 false "$(comment_node 6 User mallory NONE "mallory opens")")"
base_graphql="$(graphql_response false "$t1" "$t2" "$t3")"

base_reviews='[[
 {"id":10,"user":{"login":"claude[bot]"},"author_association":"NONE","state":"APPROVED","commit_id":"abc123","submitted_at":"2026-01-01T00:00:00Z","body":"ok"},
 {"id":11,"user":{"login":"mallory"},"author_association":"NONE","state":"CHANGES_REQUESTED","commit_id":"abc123","submitted_at":"2026-01-02T00:00:00Z","body":"SECRET-BODY-MARKER no"},
 {"id":13,"user":{"login":"contrib"},"author_association":"CONTRIBUTOR","state":"COMMENTED","commit_id":"abc123","submitted_at":"2026-01-04T00:00:00Z","body":"c"},
 {"id":14,"user":{"login":"newbie"},"author_association":"FIRST_TIMER","state":"COMMENTED","commit_id":"abc123","submitted_at":"2026-01-05T00:00:00Z","body":"n"},
 {"id":12,"user":{"login":"collab"},"author_association":"COLLABORATOR","state":"COMMENTED","commit_id":"abc123","submitted_at":"2026-01-03T00:00:00Z","body":"hm"}
]]'
base_comments='[[
 {"id":20,"user":{"login":"claude[bot]"},"author_association":"NONE","created_at":"2026-01-01T00:00:00Z","body":"summary"},
 {"id":21,"user":{"login":"member"},"author_association":"MEMBER","created_at":"2026-01-02T00:00:00Z","body":"hello"},
 {"id":22,"user":{"login":"mallory"},"author_association":"NONE","created_at":"2026-01-03T00:00:00Z","body":"SECRET-BODY-MARKER"},
 {"id":23,"user":{"login":"contrib"},"author_association":"CONTRIBUTOR","created_at":"2026-01-04T00:00:00Z","body":"c"},
 {"id":24,"user":{"login":"newbie"},"author_association":"FIRST_TIME_CONTRIBUTOR","created_at":"2026-01-05T00:00:00Z","body":"n"}
]]'

# run_context <graphql> <reviews> <comments>: runs the script; sets $ctx, $out, $stdout, $status.
# $FAKE_GH_FAIL, when set by the caller, makes the matching gh call fail.
run_context() {
  ctx="$work/context-$RANDOM$RANDOM.json"
  out="$work/output-$RANDOM$RANDOM"
  : >"$out"
  status=0
  mkdir -p "$work/fixtures"
  printf '%s' "$1" >"$work/fixtures/graphql.json"
  printf '%s' "$2" >"$work/fixtures/reviews.json"
  printf '%s' "$3" >"$work/fixtures/comments.json"
  stdout="$(
    PATH="$work/bin:$PATH" FAKE_GH_DIR="$work/fixtures" FAKE_GH_FAIL="${FAKE_GH_FAIL:-}" \
      REPO=owner/repo PR_NUMBER=7 CONTEXT_FILE="$ctx" GITHUB_OUTPUT="$out" "$script" 2>&1
  )" || status=$?
}

assert_eq() { # assert_eq <case> <expected> <actual>
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: expected [$2], got [$3]"
    failures=$((failures + 1))
  else
    echo "ok   $1"
  fi
}

ctx_jq() { jq -r "$1" "$ctx"; }

# --- Cases -----------------------------------------------------------------

run_context "$base_graphql" "$base_reviews" "$base_comments"
assert_eq "base -> exit 0" 0 "$status"
assert_eq "thread ouvert par Claude : seuls Claude et owner restent" "claude[bot],owner" \
  "$(ctx_jq '.threads[] | select(.id=="T1") | [.comments[].author] | join(",")')"
assert_eq "threads conservés" "T1,T2,T3" "$(ctx_jq '.threads | map(.id) | join(",")')"
assert_eq "T3 non résolu" false "$(ctx_jq '.threads[] | select(.id=="T3") | .isResolved')"
assert_eq "T3 non ouvert par Claude" false "$(ctx_jq '.threads[] | select(.id=="T3") | .openedByClaude')"
assert_eq "T3 vidé de ses commentaires" 0 "$(ctx_jq '.threads[] | select(.id=="T3") | .comments | length')"
assert_eq "claude_open_threads" "claude_open_threads=1" "$(grep '^claude_open_threads=' "$out")"
assert_eq "reviews de confiance" "claude[bot],collab" "$(ctx_jq '[.reviews[].author] | join(",")')"
assert_eq "review de Claude : état" APPROVED "$(ctx_jq '.reviews[] | select(.author=="claude[bot]") | .state')"
assert_eq "review de Claude : commit" abc123 "$(ctx_jq '.reviews[] | select(.author=="claude[bot]") | .commitId')"
assert_eq "commentaires de confiance" "claude[bot],member" "$(ctx_jq '[.comments[].author] | join(",")')"
case "$stdout" in
  *SECRET-BODY-MARKER*) assert_eq "aucun corps sur la sortie standard" absent présent ;;
  *) assert_eq "aucun corps sur la sortie standard" absent absent ;;
esac

run_context "$(graphql_response false)" "[[]]" "[[]]"
assert_eq "sans thread : claude_open_threads" "claude_open_threads=0" "$(grep '^claude_open_threads=' "$out")"
assert_eq "sans thread : liste vide" "[]" "$(ctx_jq '.threads | tojson')"

run_context "$(graphql_response true "$t1")" "[[]]" "[[]]"
assert_eq "threads tronqués -> échec" 1 "$status"
assert_eq "threads tronqués -> ::error::" 1 "$(grep -c '^::error::' <<<"$stdout")"
assert_eq "threads tronqués -> pas de sortie" 0 "$(grep -c '^claude_open_threads=' "$out" || true)"

truncated_thread="$(thread_node T9 false "$claude_first" | jq -c '.comments.pageInfo.hasNextPage = true')"
run_context "$(graphql_response false "$truncated_thread")" "[[]]" "[[]]"
assert_eq "commentaires de thread tronqués -> échec" 1 "$status"
assert_eq "commentaires de thread tronqués -> ::error::" 1 "$(grep -c '^::error::' <<<"$stdout")"
assert_eq "commentaires de thread tronqués -> pas de sortie" 0 "$(grep -c '^claude_open_threads=' "$out" || true)"

run_context '{"data":null}' "[[]]" "[[]]"
assert_eq "structure absente -> échec" 1 "$status"
assert_eq "structure absente -> ::error::" 1 "$(grep -c '^::error::' <<<"$stdout")"

FAKE_GH_FAIL=/reviews run_context "$base_graphql" "$base_reviews" "$base_comments"
assert_eq "gh en échec -> échec" true "$([ "$status" -ne 0 ] && echo true || echo false)"
assert_eq "gh en échec -> pas de sortie" 0 "$(grep -c '^claude_open_threads=' "$out" || true)"
assert_eq "gh en échec -> pas de fichier de contexte" absent "$([ -e "$ctx" ] && echo présent || echo absent)"

impostor_thread="$(thread_node T4 false \
  "$(comment_node 7 User claude NONE "impostor opens")" \
  "$(comment_node 8 User owner OWNER "owner reply")")"
run_context "$(graphql_response false "$impostor_thread")" "[[]]" "[[]]"
assert_eq "thread ouvert par un User claude -> exit 0" 0 "$status"
assert_eq "thread ouvert par un User claude : non ouvert par Claude" false \
  "$(ctx_jq '.threads[] | select(.id=="T4") | .openedByClaude')"
assert_eq "thread ouvert par un User claude : vidé" 0 \
  "$(ctx_jq '.threads[] | select(.id=="T4") | .comments | length')"
assert_eq "thread ouvert par un User claude : non compté" "claude_open_threads=0" \
  "$(grep '^claude_open_threads=' "$out")"

head -c 200000 /dev/zero | tr '\0' 'x' >"$work/big-body"
big_comments="$(jq -cn --rawfile b "$work/big-body" '[[{id:30,user:{login:"member"},author_association:"MEMBER",created_at:"2026-01-01T00:00:00Z",body:$b}]]')"
run_context "$base_graphql" "[[]]" "$big_comments"
assert_eq "gros corps -> exit 0" 0 "$status"
assert_eq "gros corps conservé" 200000 "$(ctx_jq '.comments[0].body | length')"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"
