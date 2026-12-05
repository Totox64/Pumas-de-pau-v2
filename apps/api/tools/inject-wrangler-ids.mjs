// CI injection of the Cloudflare resource ids (D1 + KV) produced by the
// Terraform apply into `apps/api/wrangler.toml`, before `wrangler d1
// migrations apply` / `wrangler deploy` (DT-003, DT-025).
//
// Context: the Terraform apply is AUTOMATIC per env (DT-025) and is the source
// of truth for the ids. wrangler.toml carries, per binding and per env, a
// DISTINCT token (`REMPLIR_<BINDING>_<ENV>`) that CI replaces with the real id
// read from the Terraform outputs. The tokens are distinct (not a single
// string) so that an id lands on ITS binding without D1/KV collision. Nothing
// is committed: the substitution lives for the duration of the job.
//
// Used by the deploy sequence `_deploy.yml` (dev, staging, prod). Pure
// function exported for the test; the CLI part reads/writes the file when the
// module is run directly.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Replaces, for environment `env`, the 3 binding placeholders with the given
 * ids. Never touches the placeholders of other envs.
 *
 * @param {string} toml Content of wrangler.toml.
 * @param {{ env: string, d1Id: string, kvSessionsId: string, kvCacheId: string }} ids
 * @returns {string} The content with the ids injected.
 */
export function injectWranglerIds(
  toml,
  { env, d1Id, kvSessionsId, kvCacheId },
) {
  const suffix = env.toUpperCase();
  const replacements = [
    [`REMPLIR_D1_${suffix}`, d1Id],
    [`REMPLIR_KV_SESSIONS_${suffix}`, kvSessionsId],
    [`REMPLIR_KV_CACHE_${suffix}`, kvCacheId],
  ];

  let out = toml;
  for (const [token, value] of replacements) {
    if (!value) {
      throw new Error(
        `Injection wrangler : id manquant pour ${token} (apply Terraform incomplet ?).`,
      );
    }
    if (!out.includes(token)) {
      throw new Error(
        `Injection wrangler : placeholder ${token} introuvable dans wrangler.toml.`,
      );
    }
    // Function replacer: `value` is inserted literally, without interpreting
    // replacement patterns (`$&`, `$$`, …). Defensive: Cloudflare ids
    // (UUID/hex) contain none, but the contract stays safe whatever the source
    // of `value`.
    out = out.replaceAll(token, () => value);
  }
  return out;
}

// ── CLI: `node inject-wrangler-ids.mjs <env>`, ids read from the environment
//    (D1_ID / KV_SESSIONS_ID / KV_CACHE_ID). Edits apps/api/wrangler.toml in
//    place.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const env = process.argv[2];
  if (!env) {
    console.error('Usage : node inject-wrangler-ids.mjs <dev|staging|prod>');
    process.exit(2);
  }
  // Default target: the package's wrangler.toml. `WRANGLER_TOML_PATH`
  // redirects to a temporary file (CLI wrapper test) without changing the
  // workflows' calling contract (`node ... <env>` + env D1_ID/…).
  const wranglerPath =
    process.env.WRANGLER_TOML_PATH ??
    fileURLToPath(new URL('../wrangler.toml', import.meta.url));
  const injected = injectWranglerIds(readFileSync(wranglerPath, 'utf8'), {
    env,
    d1Id: process.env.D1_ID ?? '',
    kvSessionsId: process.env.KV_SESSIONS_ID ?? '',
    kvCacheId: process.env.KV_CACHE_ID ?? '',
  });
  writeFileSync(wranglerPath, injected);
  console.error(`wrangler.toml : ids Cloudflare injectés pour l'env ${env}.`);
}
