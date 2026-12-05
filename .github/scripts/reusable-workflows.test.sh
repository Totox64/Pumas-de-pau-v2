#!/usr/bin/env bash
# Workflow lint, run by ci.yml (job ci-scripts) or locally: every job that
# calls a local reusable workflow (`uses: ./.github/workflows/...`) must pass
# `secrets: inherit`. Without it, GitHub resolves every secret of the called
# workflow to an empty string, WITHOUT any error, even in a job that declares
# `environment:` (environment secrets included): the deploy guard would then
# skip dev/staging forever and fail prod.
set -euo pipefail

workflows_dir="$(cd "$(dirname "$0")/../workflows" && pwd)"
failures=0

for file in "$workflows_dir"/*.yml; do
  # Prints `<job>` for each job calling a local reusable workflow without
  # `secrets: inherit`. Jobs are the 2-space keys under `jobs:`.
  offenders="$(awk '
    function flush() {
      if (job != "" && calls && !inherits) print job
      job = ""; calls = 0; inherits = 0
    }
    /^jobs:/ { in_jobs = 1; next }
    in_jobs && /^[^ #]/ { flush(); in_jobs = 0 }
    in_jobs && /^  [A-Za-z0-9_-]+:[ ]*$/ {
      flush(); job = $1; sub(/:$/, "", job); next
    }
    in_jobs && /^    uses:[ ]*\.\/\.github\/workflows\// { calls = 1 }
    in_jobs && /^    secrets:[ ]*inherit[ ]*$/ { inherits = 1 }
    END { flush() }
  ' "$file")"
  for job in $offenders; do
    echo "FAIL $(basename "$file"): job '$job' calls a reusable workflow without 'secrets: inherit'"
    failures=$((failures + 1))
  done
done

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all reusable-workflows tests passed"
