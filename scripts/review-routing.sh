#!/usr/bin/env bash
# Routage automatique des reviewers en fin de développement.
#
# Calcule les fichiers touchés, les classe par zone de l'application et en
# déduit les gates (sous-agents reviewer-*) à lancer, ainsi qu'un signal
# « doc-writer candidat » quand du code de feature a bougé.
#
# La table de routage fait foi ; elle est documentée dans docs/team/process.md.
#
# Usage :
#   scripts/review-routing.sh                 # diff vs main (ou vs HEAD si on est sur main) + non commité
#   scripts/review-routing.sh --base <ref>    # diff vs une ref donnée + non commité
#   scripts/review-routing.sh --staged        # uniquement l'index
#   scripts/review-routing.sh --files f1 f2…  # liste explicite (tests / usage manuel)
set -euo pipefail

base=""
mode="auto"
files=()

while [ $# -gt 0 ]; do
  case "$1" in
    --base)   base="$2"; shift 2 ;;
    --staged) mode="staged"; shift ;;
    --files)  mode="files"; shift; files=("$@"); break ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "option inconnue : $1" >&2; exit 2 ;;
  esac
done

if [ "$mode" = auto ] && [ -z "$base" ]; then
  branch="$(git rev-parse --abbrev-ref HEAD)"
  if [ "$branch" != "main" ] && git rev-parse --verify -q main >/dev/null; then
    base="$(git merge-base main HEAD)"
  else
    base="HEAD"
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

# --- Table de routage ------------------------------------------------------
# zone → reviewers. Un fichier peut appartenir à plusieurs zones.
declare -A zones=()          # zone → "1" si touchée
declare -A zone_files=()     # zone → liste de fichiers (affichage)
need_cq=0; need_arch=0; need_doc=0; need_sec=0; feature_code=0

tag() { zones["$1"]=1; zone_files["$1"]+="    - $2"$'\n'; }

for f in "${changed[@]}"; do
  # Le case s'arrête au premier motif : les zones dont l'appartenance prime sur
  # l'extension (contrats, process, docs, tests) viennent AVANT les arms de
  # localisation code, sinon un README.md ou un *.spec.ts serait capté par un
  # arm de code plus haut (ex. middleware/*, migrations/*, libs/*/src/*).
  case "$f" in
    # Contrats partagés = API publique front/back : tout fichier ici (specs et
    # doc inclus) engage le contrat → les quatre gates.
    libs/shared-contracts/*)
      tag contracts "$f"; need_cq=1; need_arch=1; need_doc=1; need_sec=1; feature_code=1 ;;

    # Agents / instructions Claude (y compris .md) : documentation (cohérence du process).
    .claude/*|CLAUDE.md) tag process "$f"; need_doc=1 ;;

    # Documentation : tout .md restant, où qu'il soit.
    docs/*|*.md)      tag docs "$f"; need_doc=1 ;;

    # Specs de l'API : elles prouvent les garde-fous auth/rôles (DT-005, DT-032),
    # leur affaiblissement passe donc aussi le gate sécurité.
    apps/api/src/*.spec.ts)
      tag tests "$f"; need_cq=1; need_sec=1 ;;

    # Tests et outillage de test : qualité de code seulement.
    *.spec.ts|*.spec.mjs|*/testing/*|*/test-setup.ts)
      tag tests "$f"; need_cq=1 ;;

    # Fichiers de câblage / frontières (middleware, auth, guards) : architecture
    # et sécurité en plus de la qualité.
    apps/api/src/app.ts|apps/api/src/main.ts|apps/api/src/bindings.ts|apps/api/src/middleware/*|\
    apps/web/src/app/app.config.ts|apps/web/src/app/app.routes.ts|apps/web/src/app/core/*|apps/web/src/main.ts|apps/web/src/index.html)
      tag wiring "$f"; need_cq=1; need_arch=1; need_sec=1; feature_code=1 ;;

    # Code applicatif courant. L'API est la frontière de sécurité (DT-006) :
    # toute route/requête touchée passe le gate sécurité ; le front, non.
    apps/api/src/*)   tag api "$f"; need_cq=1; need_sec=1; feature_code=1 ;;
    apps/web/src/*)   tag web "$f"; need_cq=1; feature_code=1 ;;
    libs/*/src/*)     tag libs "$f"; need_cq=1; feature_code=1 ;;

    # Schéma de données : engage durablement.
    migrations/*)     tag migrations "$f"; need_cq=1; need_arch=1; need_sec=1 ;;

    # Infra, CI/CD, déploiement, outillage de déploiement (apps/*/tools) et
    # politique d'exclusion des secrets (.gitignore) : architecture +
    # documentation (runbooks) + sécurité (secrets, permissions, surface exposée).
    infra/*|.github/*|*/wrangler.toml|scripts/*|apps/*/tools/*|.gitignore|.gitattributes)
      tag infra "$f"; need_arch=1; need_doc=1; need_sec=1 ;;

    # Dépendances (supply chain), racine ou par projet : architecture + sécurité.
    package.json|*/package.json|pnpm-lock.yaml)
      tag deps "$f"; need_arch=1; need_sec=1 ;;

    # Configuration du monorepo / build.
    nx.json|tsconfig.base.json|pnpm-workspace.yaml|\
    */project.json|*/tsconfig*.json|*eslint.config.*|*vitest.config.*|*vite.config.*|*/ngsw-config.json|commitlint.config.*)
      tag build "$f"; need_arch=1 ;;

    *)                tag autre "$f" ;;
  esac
done

# Tout fichier AJOUTÉ dans le code applicatif = nouveau module potentiel → architecture.
if [ "$mode" != "files" ]; then
  while IFS= read -r added; do
    case "$added" in
      apps/*/src/*|libs/*) need_arch=1; tag nouveaux-fichiers "$added" ;;
    esac
  done < <({ [ "$mode" = staged ] && git diff --name-only --cached --diff-filter=A || git diff --name-only --diff-filter=A "$base" --; git ls-files --others --exclude-standard; } | sed '/^$/d' | sort -u)
fi

# Si du code applicatif a bougé sans doc touchée, le gate documentation n'est
# requis que si le doc-writer est lancé (feature nouvelle/modifiée).
doc_conditional=0
[ "$feature_code" = 1 ] && [ "$need_doc" = 0 ] && doc_conditional=1

# --- Sortie ----------------------------------------------------------------
echo "Fichiers touchés (${#changed[@]}) par zone :"
for z in tests contracts wiring api web libs migrations infra deps build docs process nouveaux-fichiers autre; do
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

# Ligne machine, pour le chef d'orchestre.
summary="ROUTING:"
[ "$need_cq"   = 1 ] && summary+=" reviewer-code-quality"
[ "$need_arch" = 1 ] && summary+=" reviewer-architecture"
[ "$need_doc"  = 1 ] && summary+=" reviewer-documentation"
[ "$need_sec"  = 1 ] && summary+=" reviewer-security"
[ "$doc_conditional" = 1 ] && summary+=" reviewer-documentation?"
[ "$feature_code" = 1 ] && summary+=" doc-writer?"
echo
echo "$summary"
