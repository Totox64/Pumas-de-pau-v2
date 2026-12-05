#!/usr/bin/env bash
# Secrets guard of the deploy sequence (_deploy.yml, job `guard`) and of the
# manual infra wrapper (deploy-infra.yml), run in the job that declares the
# GitHub environment. Reads, from its environment:
#   - the 4 infra credentials: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID,
#     AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY;
#   - the required Worker secrets (REQUIRED_WORKER_SECRETS below, kept in step
#     with apps/api/tools/write-worker-secrets.mjs by
#     worker-secrets-contract.test.sh);
#   - REQUIRE_CREDENTIALS (true for prod), CHECK_WORKER_SECRETS (exactly
#     `false` for deploy-infra.yml, which deploys no Worker), GITHUB_OUTPUT.
# Outcome:
#   - an infra credential missing: `has_credentials=false` (the chain is
#     skipped, never red, DT-020), or a failure when REQUIRE_CREDENTIALS=true
#     (a published release that deploys nothing must show);
#   - credentials present but a required Worker secret missing: failure, before
#     anything is deployed;
#   - otherwise `has_credentials=true`.
# Only secret NAMES are printed, never a value.
set -euo pipefail

REQUIRED_WORKER_SECRETS=(SESSION_SECRET VAPID_PRIVATE_KEY)

missing_names() {
  local name missing=()
  for name in "$@"; do
    if [ -z "${!name:-}" ]; then
      missing+=("$name")
    fi
  done
  echo "${missing[*]:-}"
}

missing_infra="$(missing_names CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID \
  AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY)"
if [ -n "$missing_infra" ]; then
  if [ "${REQUIRE_CREDENTIALS:-false}" = "true" ]; then
    echo "::error::Identifiants d'infra absents de l'environnement GitHub : ${missing_infra}. Rien n'est déployé."
    exit 1
  fi
  echo "Identifiants d'infra absents (${missing_infra}) : déploiement skipped (DT-020)."
  echo "has_credentials=false" >>"$GITHUB_OUTPUT"
  exit 0
fi

# Only the exact value `false` disables the check: a typo keeps it on.
if [ "${CHECK_WORKER_SECRETS:-true}" = "false" ]; then
  missing_worker=""
else
  missing_worker="$(missing_names "${REQUIRED_WORKER_SECRETS[@]}")"
fi
if [ -n "$missing_worker" ]; then
  echo "::error::Secrets du Worker requis absents de l'environnement GitHub : ${missing_worker}. Rien n'est déployé."
  exit 1
fi

echo "has_credentials=true" >>"$GITHUB_OUTPUT"
