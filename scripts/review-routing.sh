#!/usr/bin/env bash
# Automatic reviewer routing at the end of a development.
#
# Computes the touched files, classifies them by application zone and derives
# the gates (reviewer-* subagents) to run, plus a "doc-writer candidate"
# signal when feature code moved.
#
# The routing table is authoritative; it is documented in docs/team/process.md.
#
# Usage:
#   scripts/review-routing.sh                 # diff vs the branch starting point + uncommitted
#   scripts/review-routing.sh --base <ref>    # diff vs a given ref + uncommitted
#   scripts/review-routing.sh --staged        # index only
#   scripts/review-routing.sh --files f1 f2…  # explicit list (tests / manual use)
#
# The default starting point is computed from main and origin/main as known
# locally (no fetch). It is HEAD when on main or when neither of them exists.
set -euo pipefail

base=""
mode="auto"
files=()

while [ $# -gt 0 ]; do
  case "$1" in
    --base)   base="$2"; shift 2 ;;
    --staged) mode="staged"; shift ;;
    --files)  mode="files"; shift; files=("$@"); break ;;
    -h|--help) sed -n '2,/^set -euo/{/^set -euo/!p;}' "$0"; exit 0 ;;
    *) echo "option inconnue : $1" >&2; exit 2 ;;
  esac
done

if [ "$mode" = auto ] && [ -z "$base" ]; then
  base="HEAD"
  if [ "$(git rev-parse --abbrev-ref HEAD)" != "main" ]; then
    main_refs=()
    for ref in refs/heads/main refs/remotes/origin/main; do
      if git rev-parse --verify -q "$ref" >/dev/null; then main_refs+=("$ref"); fi
    done
    if [ ${#main_refs[@]} -gt 0 ]; then
      # Several refs: git picks the best common ancestor with their union, so a
      # stale local main does not push the base back.
      base="$(git merge-base HEAD "${main_refs[@]}")"
    fi
  fi
fi

collect_changed_files() {
  case "$mode" in
    files)  printf '%s\n' "${files[@]}" ;;
    staged) git diff --name-only --cached -- ;;
    auto)   git diff --name-only "$base" --; git ls-files --others --exclude-standard ;;
  esac
}

mapfile -t changed < <(collect_changed_files | sed '/^$/d' | sort -u)

if [ ${#changed[@]} -eq 0 ]; then
  echo "Aucun fichier touché : aucun reviewer requis."
  exit 0
fi

# --- Routing table ---------------------------------------------------------
# zone -> reviewers. A file may belong to several zones.
declare -A zones=()          # zone -> "1" if touched
declare -A zone_files=()     # zone -> list of files (display)
need_cq=0; need_arch=0; need_doc=0; need_sec=0; feature_code=0

tag() { zones["$1"]=1; zone_files["$1"]+="    - $2"$'\n'; }

for f in "${changed[@]}"; do
  # The case stops at the first matching pattern: zones whose membership wins
  # over the extension (contracts, process, docs, tests) come BEFORE the code
  # location arms, otherwise a README.md or a *.spec.ts would be caught by a
  # code arm placed higher (e.g. middleware/*, migrations/*, libs/*/src/*).
  case "$f" in
    # Shared contracts = public front/back API: any file here (specs and docs
    # included) engages the contract -> all four gates.
    libs/shared-contracts/*)
      tag contracts "$f"; need_cq=1; need_arch=1; need_doc=1; need_sec=1; feature_code=1 ;;

    # Claude agents / instructions (.md included): documentation (process consistency).
    .claude/*|CLAUDE.md) tag process "$f"; need_doc=1 ;;

    # Documentation: any remaining .md, wherever it lives.
    docs/*|*.md)      tag docs "$f"; need_doc=1 ;;

    # API specs: they prove the auth/role guardrails (DT-005, DT-032), so
    # weakening them also goes through the security gate.
    apps/api/src/*.spec.ts)
      tag tests "$f"; need_cq=1; need_sec=1 ;;

    # Tests and test tooling: code quality only.
    *.spec.ts|*.spec.mjs|*/testing/*|*/test-setup.ts)
      tag tests "$f"; need_cq=1 ;;

    # Wiring / boundary files (middleware, auth, guards): architecture and
    # security on top of quality.
    apps/api/src/app.ts|apps/api/src/main.ts|apps/api/src/bindings.ts|apps/api/src/middleware/*|\
    apps/club/src/app/app.config.ts|apps/club/src/app/app.routes.ts|apps/club/src/app/core/*|apps/club/src/main.ts|apps/club/src/index.html|\
    apps/web/src/app/app.config.ts|apps/web/src/app/app.routes.ts|apps/web/src/app/core/*|apps/web/src/main.ts|apps/web/src/index.html)
      tag wiring "$f"; need_cq=1; need_arch=1; need_sec=1; feature_code=1 ;;

    # Regular application code. The API is the security boundary (DT-006):
    # any touched route/query goes through the security gate; the front end
    # does not.
    apps/api/src/*)   tag api "$f"; need_cq=1; need_sec=1; feature_code=1 ;;
    apps/club/src/*|apps/web/src/*) tag front "$f"; need_cq=1; feature_code=1 ;;
    libs/*/src/*)     tag libs "$f"; need_cq=1; feature_code=1 ;;

    # Data schema: a lasting commitment.
    migrations/*)     tag migrations "$f"; need_cq=1; need_arch=1; need_sec=1 ;;

    # Infra, CI/CD, deployment, deployment tooling (apps/*/tools) and the
    # secrets exclusion policy (.gitignore): architecture + documentation
    # (runbooks) + security (secrets, permissions, exposed surface).
    infra/*|.github/*|*/wrangler.toml|scripts/*|apps/*/tools/*|.gitignore|.gitattributes)
      tag infra "$f"; need_arch=1; need_doc=1; need_sec=1 ;;

    # Dependencies (supply chain), root or per project: architecture + security.
    package.json|*/package.json|pnpm-lock.yaml)
      tag deps "$f"; need_arch=1; need_sec=1 ;;

    # Monorepo / build configuration.
    nx.json|tsconfig.base.json|pnpm-workspace.yaml|\
    */project.json|*/tsconfig*.json|*eslint.config.*|*vitest.config.*|*vite.config.*|*/ngsw-config.json|commitlint.config.*)
      tag build "$f"; need_arch=1 ;;

    *)                tag autre "$f" ;;
  esac
done

# Any file ADDED in application code = potential new module -> architecture.
if [ "$mode" != "files" ]; then
  while IFS= read -r added; do
    case "$added" in
      apps/*/src/*|libs/*) need_arch=1; tag nouveaux-fichiers "$added" ;;
    esac
  done < <({ [ "$mode" = staged ] && git diff --name-only --cached --diff-filter=A || git diff --name-only --diff-filter=A "$base" --; git ls-files --others --exclude-standard; } | sed '/^$/d' | sort -u)
fi

# If application code moved without any doc touched, the documentation gate is
# only required when the doc-writer is run (new/modified feature).
doc_conditional=0
[ "$feature_code" = 1 ] && [ "$need_doc" = 0 ] && doc_conditional=1

# --- Output ----------------------------------------------------------------
echo "Fichiers touchés (${#changed[@]}) par zone :"
for z in tests contracts wiring api front libs migrations infra deps build docs process nouveaux-fichiers autre; do
  [ -n "${zones[$z]:-}" ] || continue
  echo "  [$z]"
  printf '%s' "${zone_files[$z]}"
done
echo
echo "Reviewers requis :"
[ "$need_cq"   = 1 ] && echo "  - reviewer-code-quality"
[ "$need_arch" = 1 ] && echo "  - reviewer-architecture"
[ "$need_doc"  = 1 ] && echo "  - reviewer-documentation"
[ "$need_sec"  = 1 ] && echo "  - reviewer-security"
[ "$doc_conditional" = 1 ] && echo "  - reviewer-documentation (seulement si le doc-writer est lancé)"
[ "$need_cq$need_arch$need_doc$need_sec" = 0000 ] && echo "  (aucun)"
echo
if [ "$feature_code" = 1 ]; then
  echo "doc-writer : CANDIDAT — du code applicatif a bougé. À lancer si c'est une"
  echo "             feature nouvelle ou modifiée (pas pour un simple fix/refactor)."
else
  echo "doc-writer : non requis (pas de code applicatif touché)."
fi

# Machine line, for the orchestrator.
summary="ROUTING:"
[ "$need_cq"   = 1 ] && summary+=" reviewer-code-quality"
[ "$need_arch" = 1 ] && summary+=" reviewer-architecture"
[ "$need_doc"  = 1 ] && summary+=" reviewer-documentation"
[ "$need_sec"  = 1 ] && summary+=" reviewer-security"
[ "$doc_conditional" = 1 ] && summary+=" reviewer-documentation?"
[ "$feature_code" = 1 ] && summary+=" doc-writer?"
echo
echo "$summary"
