// Injection CI des identifiants de ressources Cloudflare (D1 + KV) produits par
// l'apply Terraform dans `apps/api/wrangler.toml`, avant `wrangler d1 migrations
// apply` / `wrangler deploy` (DT-003, DT-025).
//
// Contexte : l'apply Terraform est AUTOMATIQUE par env (DT-025) et est la source
// de vérité des ids. wrangler.toml porte, par binding et par env, un token
// DISTINCT (`REMPLIR_<BINDING>_<ENV>`) que la CI remplace par l'id réel lu dans
// les outputs Terraform. Les tokens sont distincts (et non une chaîne unique)
// pour qu'un id aille sur SON binding sans collision D1/KV. Rien n'est commité :
// la substitution vit le temps du job.
//
// Utilisé par cd.yml (staging) et deploy-pr.yml (dev). Fonction pure exportée
// pour le test ; la partie CLI lit/écrit le fichier quand le module est exécuté
// directement.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Remplace, pour l'environnement `env`, les 3 placeholders de bindings par les
 * ids fournis. Ne touche jamais aux placeholders des autres envs.
 *
 * @param {string} toml Contenu de wrangler.toml.
 * @param {{ env: string, d1Id: string, kvSessionsId: string, kvCacheId: string }} ids
 * @returns {string} Le contenu avec les ids injectés.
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
    // Remplaceur fonction : `value` est inséré littéralement, sans que d'éventuels
    // motifs de remplacement (`$&`, `$$`, …) soient interprétés. Défensif — les
    // ids Cloudflare (UUID/hex) n'en contiennent pas, mais le contrat reste sûr
    // quelle que soit la source de `value`.
    out = out.replaceAll(token, () => value);
  }
  return out;
}

// ── CLI : `node inject-wrangler-ids.mjs <env>`, ids lus dans l'environnement
//    (D1_ID / KV_SESSIONS_ID / KV_CACHE_ID). Édite apps/api/wrangler.toml en place.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const env = process.argv[2];
  if (!env) {
    console.error('Usage : node inject-wrangler-ids.mjs <dev|staging>');
    process.exit(2);
  }
  // Cible par défaut : le wrangler.toml du package. `WRANGLER_TOML_PATH`
  // permet de rediriger vers un fichier temporaire (test du wrapper CLI) sans
  // changer le contrat d'appel des workflows (`node ... <env>` + env D1_ID/…).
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
