#!/usr/bin/env bash
# Deploys the Worker pumas-api-<env> with its secrets in the same version:
#   deploy-worker.sh <env> <secrets-file>
# Calls wrangler directly, from apps/api (wrangler.toml; not a pnpm package,
# hence `cd` rather than `pnpm --dir`): an Nx run-commands target interpolating
# `{args.environment}` forwards nothing else and would silently drop
# `--secrets-file`. Exit 2: bad usage or empty <env>; exit 1: secrets file
# missing; otherwise wrangler's exit code.
set -euo pipefail

# An empty <env> would make wrangler target the top-level Worker (pumas-api).
if [ "$#" -ne 2 ] || [ -z "$1" ]; then
  echo "usage: deploy-worker.sh <env> <secrets-file>" >&2
  exit 2
fi

env_name="$1"
secrets_file="$2"
api_dir="$(cd "$(dirname "$0")/../../apps/api" && pwd)"

if [ ! -f "$secrets_file" ]; then
  echo "Fichier de secrets du Worker introuvable : $secrets_file" >&2
  exit 1
fi

# Absolute path: it must survive the `cd` below.
secrets_file="$(cd "$(dirname "$secrets_file")" && pwd)/$(basename "$secrets_file")"
cd "$api_dir"
exec pnpm exec wrangler deploy --env "$env_name" --secrets-file "$secrets_file"
