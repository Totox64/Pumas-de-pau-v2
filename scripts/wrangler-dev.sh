#!/bin/sh
# Runs the local API (`nx run api:dev`, from apps/api) with the local state of
# the main checkout (DT-045). A linked worktree has no .dev.vars (gitignored):
# it gets a symlink to the main checkout's, so wrangler reads it natively (its
# --env-file parses values differently). A worktree's own .dev.vars is kept;
# to create one, delete the symlink first: writing through it edits the main file.
main_checkout=$(git worktree list --porcelain 2>/dev/null | sed -n '1s/^worktree //p')
main_dev_vars="$main_checkout/apps/api/.dev.vars"

if [ -n "$main_checkout" ] && [ ! -e .dev.vars ] && [ -f "$main_dev_vars" ]; then
  ln -sf "$main_dev_vars" .dev.vars
fi
exec wrangler dev --test-scheduled --persist-to "$("$(dirname "$0")/wrangler-state-dir.sh")" "$@"
