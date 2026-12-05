// Writes the Worker secrets of the GitHub environment into a JSON file passed
// to `wrangler deploy --secrets-file` by the deploy pipeline (_deploy.yml).
//
// `--secrets-file` is additive: the secrets in the file are uploaded with the
// new Worker version, those left out are neither set nor deleted. An optional
// secret missing from the GitHub environment is therefore omitted (GitHub
// gives an empty string for a missing secret), and the Worker answers "not
// configured" for the matching feature. A required secret missing fails before
// anything is written: a Worker version never serves traffic without them.
//
// The file lives in $RUNNER_TEMP (outside the checkout, never tracked by git),
// mode 0600; only secret NAMES are ever printed.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const REQUIRED_WORKER_SECRETS = ['SESSION_SECRET', 'VAPID_PRIVATE_KEY'];

export const OPTIONAL_WORKER_SECRETS = [
  'META_PAGE_ACCESS_TOKEN',
  'HELLOASSO_CLIENT_ID',
  'HELLOASSO_CLIENT_SECRET',
];

/**
 * Keeps the known Worker secrets that have a non-empty value.
 *
 * @param {Record<string, string | undefined>} source Usually `process.env`.
 * @returns {Record<string, string>} Secret name → value, values untouched.
 * @throws {Error} Naming the missing required secrets (names only).
 */
export function buildWorkerSecrets(source) {
  const missing = REQUIRED_WORKER_SECRETS.filter((name) => !source[name]);
  if (missing.length > 0) {
    throw new Error(
      `Secrets du Worker requis manquants : ${missing.join(', ')}.`,
    );
  }
  const secrets = {};
  for (const name of [...REQUIRED_WORKER_SECRETS, ...OPTIONAL_WORKER_SECRETS]) {
    if (source[name]) {
      secrets[name] = source[name];
    }
  }
  return secrets;
}

// ── CLI: `node write-worker-secrets.mjs <output-path>`, values read from the
//    environment.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const outputPath = process.argv[2];
  if (!outputPath) {
    console.error('Usage : node write-worker-secrets.mjs <fichier-de-sortie>');
    process.exit(2);
  }
  let secrets;
  try {
    secrets = buildWorkerSecrets(process.env);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  writeFileSync(outputPath, JSON.stringify(secrets), { mode: 0o600 });
  const names = Object.keys(secrets);
  console.error(
    `Secrets du Worker : ${names.length} posés (${names.join(', ')}).`,
  );
}
