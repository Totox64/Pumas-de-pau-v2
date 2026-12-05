// Contract between the three places that name the Worker secrets: the tool
// that writes the secrets file (source of truth), the deploy workflow that
// feeds it from the GitHub environment, and the guard that refuses a
// deployment without the required ones. A secret added to one place only
// would otherwise be silently left out of the Worker.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  OPTIONAL_WORKER_SECRETS,
  REQUIRED_WORKER_SECRETS,
} from '../tools/write-worker-secrets.mjs';

const readRepoFile = (path) =>
  readFileSync(
    fileURLToPath(new URL(`../../../${path}`, import.meta.url)),
    'utf8',
  );

const deployWorkflow = readRepoFile('.github/workflows/_deploy.yml');
const guardScript = readRepoFile('.github/scripts/deploy-guard.sh');

/** Secret names read in the `env:` block of the step with this name. */
function stepSecretNames(stepName) {
  const start = deployWorkflow.indexOf(`- name: ${stepName}`);
  if (start === -1) {
    throw new Error(`Étape introuvable : ${stepName}`);
  }
  const end = deployWorkflow.indexOf('\n      - name:', start + 1);
  const step = deployWorkflow.slice(start, end === -1 ? undefined : end);
  return [...step.matchAll(/^\s+([A-Z0-9_]+): \$\{\{ secrets\.\1 \}\}$/gm)]
    .map((match) => match[1])
    .sort();
}

describe('contrat des secrets du Worker', () => {
  it("l'étape qui écrit le fichier reçoit exactement les secrets connus", () => {
    expect(stepSecretNames('Write the Worker secrets file')).toEqual(
      [...REQUIRED_WORKER_SECRETS, ...OPTIONAL_WORKER_SECRETS].sort(),
    );
  });

  it('la garde du workflow reçoit chaque secret requis', () => {
    const guardSecrets = stepSecretNames(
      'Check credentials and required Worker secrets',
    );
    for (const name of REQUIRED_WORKER_SECRETS) {
      expect(guardSecrets).toContain(name);
    }
  });

  it('le script de garde contrôle exactement les secrets requis', () => {
    const match = guardScript.match(/^REQUIRED_WORKER_SECRETS=\(([^)]*)\)$/m);
    expect(match).not.toBeNull();
    expect(match[1].trim().split(/\s+/).sort()).toEqual(
      [...REQUIRED_WORKER_SECRETS].sort(),
    );
  });
});
