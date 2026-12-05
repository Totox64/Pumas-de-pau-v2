#!/usr/bin/env bash
# Tests for prod-ref-check.sh, run by ci.yml (job ci-scripts) or locally.
# Builds a throwaway repository with a bare origin: `main` (2 commits, pushed)
# and an unmerged `feature` branch (1 more commit).
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/prod-ref-check.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

git init -q --bare "$work/origin.git"
git init -q -b main "$work/repo"
cd "$work/repo"
git config user.email test@example.com
git config user.name test
git commit -q --allow-empty -m one
git commit -q --allow-empty -m two
git remote add origin "$work/origin.git"
git push -q origin main
main_parent="$(git rev-parse HEAD~1)"
git checkout -q -b feature
git commit -q --allow-empty -m unmerged
feature_sha="$(git rev-parse HEAD)"
git fetch -q origin

# expect <name> <expected exit> <args...>
expect() {
  local name="$1" expected="$2"
  shift 2
  set +e
  "$script" "$@" >/dev/null 2>&1
  local code=$?
  set -e
  if [ "$code" != "$expected" ]; then
    echo "FAIL $name: exit $code, expected $expected"
    failures=$((failures + 1))
  fi
}

expect "dispatch on main" 0 workflow_dispatch refs/heads/main "$main_parent"
expect "dispatch on another branch" 1 workflow_dispatch refs/heads/feature "$feature_sha"
expect "release on a commit of main" 0 release refs/tags/v1.0.0 "$main_parent"
expect "release on an unmerged commit" 1 release refs/tags/v1.0.1 "$feature_sha"
expect "other event" 1 push refs/heads/main "$main_parent"
expect "missing arguments" 1 release

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all prod-ref-check tests passed"
