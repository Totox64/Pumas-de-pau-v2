#!/bin/sh
# Prints the local wrangler state directory shared by every git worktree
# (DT-045): the main checkout's apps/api/.wrangler/state. The main checkout is
# the first entry of `git worktree list`. Outside a git checkout, falls back
# to wrangler's default (.wrangler/state, relative to apps/api). Every local
# wrangler command passes it through --persist-to. Bare repositories are not
# supported: their first entry is the git directory itself.
main_checkout=$(git worktree list --porcelain 2>/dev/null | sed -n '1s/^worktree //p')
if [ -n "$main_checkout" ]; then
  echo "$main_checkout/apps/api/.wrangler/state"
else
  echo .wrangler/state
fi
