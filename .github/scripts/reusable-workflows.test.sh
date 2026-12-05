#!/usr/bin/env bash
# Workflow lint, run by ci.yml (job ci-scripts) or locally: every job that
# calls a local reusable workflow READING secrets (`secrets.` in the called
# file, e.g. _deploy.yml, _terraform.yml, or `secrets: inherit` relaying them
# one level further) must pass `secrets: inherit`.
# Without it, GitHub resolves every secret of the called workflow to an empty
# string, WITHOUT any error, even in a job that declares `environment:`
# (environment secrets included): the deploy guard would then skip dev/staging
# forever and fail prod. A called workflow that reads no secret is not
# concerned (ci.yml must stay secret-free, DT-020).
# Optional argument: the workflows directory (default: .github/workflows).
set -euo pipefail

workflows_dir="${1:-$(cd "$(dirname "$0")/../workflows" && pwd)}"
repo_dir="$(cd "$workflows_dir/../.." && pwd)"
failures=0

for file in "$workflows_dir"/*.yml; do
  # Prints `<job> <called path> <inherits 0|1>` for each job calling a local
  # reusable workflow. Jobs are the 2-space keys under `jobs:`; quotes and
  # trailing comments are tolerated.
  while read -r job called inherits; do
    [ -n "$job" ] || continue
    if [ ! -f "$repo_dir/$called" ]; then
      echo "FAIL $(basename "$file"): job '$job' calls $called, which does not exist"
      failures=$((failures + 1))
      continue
    fi
    if [ "$inherits" = "1" ]; then
      continue
    fi
    # Reads secrets itself, or relays them to a reusable workflow it calls.
    if grep -qE 'secrets[.[]|secrets:[ ]*inherit' "$repo_dir/$called"; then
      echo "FAIL $(basename "$file"): job '$job' calls $called (reads secrets) without 'secrets: inherit'"
      failures=$((failures + 1))
    fi
  done < <(awk '
    function flush() {
      if (job != "" && called != "") print job, called, inherits
      job = ""; called = ""; inherits = 0
    }
    /^jobs:/ { in_jobs = 1; next }
    in_jobs && /^[^ #]/ { flush(); in_jobs = 0 }
    in_jobs && /^  [A-Za-z0-9_-]+:[ ]*(#.*)?$/ {
      flush(); job = $1; sub(/:.*$/, "", job); next
    }
    in_jobs && /^    uses:[ ]*["\x27]?\.\/\.github\/workflows\// {
      called = $0
      sub(/^    uses:[ ]*["\x27]?\.\//, "", called)
      sub(/["\x27]?[ ]*(#.*)?$/, "", called)
    }
    in_jobs && /^    secrets:[ ]*inherit[ ]*(#.*)?$/ { inherits = 1 }
    END { flush() }
  ' "$file")
done

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all reusable-workflows tests passed"
