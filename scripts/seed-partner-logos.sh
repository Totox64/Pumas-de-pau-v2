#!/bin/sh
# Uploads the partner logos of apps/api/seed/partner-logos/ to R2 under
# partners/ (DT-058). Manual and idempotent: rewriting an object is harmless.
# Usage: scripts/seed-partner-logos.sh <local|dev|staging|prod>
# WRANGLER overrides the wrangler command (tests).
usage() {
  echo "Usage: $0 <local|dev|staging|prod>" >&2
  exit 2
}

[ $# -eq 1 ] || usage
case "$1" in
  local) bucket=pumas-media ;;
  dev) bucket=pumas-media-dev ;;
  staging) bucket=pumas-media-staging ;;
  prod) bucket=pumas-media-prod ;;
  *) usage ;;
esac
target=$1

scripts_dir=$(cd "$(dirname "$0")" && pwd)
seed_dir=$(cd "$scripts_dir/../apps/api/seed/partner-logos" && pwd)
wrangler=${WRANGLER:-pnpm exec wrangler}
if [ "$target" = local ]; then
  state_dir=$("$scripts_dir/wrangler-state-dir.sh")
fi

# wrangler resolves its configuration (and pnpm its binary) from apps/api.
cd "$scripts_dir/../apps/api" || exit 1
for file in "$seed_dir"/*; do
  name=$(basename "$file")
  case "$name" in
    *.png) type=image/png ;;
    *.jpg | *.jpeg) type=image/jpeg ;;
    *.webp) type=image/webp ;;
    *.svg) type=image/svg+xml ;;
    *)
      echo "Type de logo inconnu : $name" >&2
      exit 1
      ;;
  esac
  # $wrangler is split on purpose: it may be a command with arguments.
  if [ "$target" = local ]; then
    # shellcheck disable=SC2086
    $wrangler r2 object put "$bucket/partners/$name" --file "$file" \
      --content-type "$type" --local --persist-to "$state_dir" || exit 1
  else
    # shellcheck disable=SC2086
    $wrangler r2 object put "$bucket/partners/$name" --file "$file" \
      --content-type "$type" --remote || exit 1
  fi
done
