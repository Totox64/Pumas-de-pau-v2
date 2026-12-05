#!/usr/bin/env bash
# Contract test, run by ci.yml (job ci-scripts) or locally: the three places
# that name the Worker secrets agree. Source of truth:
# apps/api/tools/write-worker-secrets.mjs (REQUIRED_/OPTIONAL_WORKER_SECRETS).
#   - the `env:` of the _deploy.yml step that writes the secrets file holds
#     exactly the known secrets (one left out would be silently omitted);
#   - the `env:` of the _deploy.yml guard step holds every required secret;
#   - REQUIRED_WORKER_SECRETS of deploy-guard.sh is exactly the required list.
# Node only (no dependency): the tool imports node: modules only.
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"

node --input-type=module - "$repo" <<'EOF'
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const repo = process.argv[2];
const { REQUIRED_WORKER_SECRETS, OPTIONAL_WORKER_SECRETS } = await import(
  pathToFileURL(join(repo, 'apps/api/tools/write-worker-secrets.mjs')).href
);
const workflow = readFileSync(join(repo, '.github/workflows/_deploy.yml'), 'utf8');
const guard = readFileSync(join(repo, '.github/scripts/deploy-guard.sh'), 'utf8');

// Secret names read in the `env:` of the step with this name. The step ends at
// the next step or the next job, whichever comes first.
function stepSecretNames(stepName) {
  const start = workflow.indexOf(`- name: ${stepName}`);
  if (start === -1) throw new Error(`step not found: ${stepName}`);
  const rest = workflow.slice(start + 1);
  const end = rest.search(/\n {6}- name:|\n {2}[A-Za-z0-9_-]+:\s*(#.*)?\n/);
  const step = end === -1 ? rest : rest.slice(0, end);
  return [...step.matchAll(/^\s+([A-Z0-9_]+): \$\{\{ secrets\.\1 \}\}$/gm)]
    .map((match) => match[1])
    .sort();
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const failures = [];

const known = [...REQUIRED_WORKER_SECRETS, ...OPTIONAL_WORKER_SECRETS].sort();
const written = stepSecretNames('Write the Worker secrets file');
if (!same(written, known)) {
  failures.push(`secrets file step reads [${written}], expected [${known}]`);
}

const guarded = stepSecretNames('Check credentials and required Worker secrets');
for (const name of REQUIRED_WORKER_SECRETS) {
  if (!guarded.includes(name)) failures.push(`guard step does not read ${name}`);
}

const match = guard.match(/^REQUIRED_WORKER_SECRETS=\(([^)]*)\)$/m);
const scripted = match ? match[1].trim().split(/\s+/).sort() : [];
const required = [...REQUIRED_WORKER_SECRETS].sort();
if (!same(scripted, required)) {
  failures.push(`deploy-guard.sh requires [${scripted}], expected [${required}]`);
}

for (const failure of failures) console.log(`FAIL ${failure}`);
if (failures.length > 0) {
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('all worker-secrets-contract tests passed');
EOF
