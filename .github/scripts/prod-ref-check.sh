#!/usr/bin/env bash
# Refuses to deploy to prod anything that is not merged into `main`
# (deploy-prod.yml, job `check-ref`).
# Usage: prod-ref-check.sh <event_name> <ref> <sha>
#   - workflow_dispatch: only from refs/heads/main;
#   - release: the tagged commit must belong to the history of origin/main
#     (the job checks out with fetch-depth: 0, so origin/main is present);
#   - any other event is refused.
set -euo pipefail

if [ $# -ne 3 ]; then
  echo "::error::Usage : prod-ref-check.sh <event_name> <ref> <sha>"
  exit 1
fi
event="$1"
ref="$2"
sha="$3"

case "$event" in
  workflow_dispatch)
    if [ "$ref" != "refs/heads/main" ]; then
      echo "::error::Le déploiement de prod se lance depuis main (lancé depuis ${ref}). Rien n'est déployé."
      exit 1
    fi
    ;;
  release)
    if ! git merge-base --is-ancestor "$sha" origin/main; then
      echo "::error::Le commit de la release (${sha}, ${ref}) n'appartient pas à l'historique de main. Rien n'est déployé."
      exit 1
    fi
    ;;
  *)
    echo "::error::Évènement non pris en charge pour la prod : ${event}."
    exit 1
    ;;
esac
echo "Réf de prod acceptée : ${event} ${ref} (${sha})."
