/**
 * Bindings du Worker `api` (Hono unique — DT-011).
 *
 * Ces liaisons sont injectées par le runtime Cloudflare (`c.env.*`) et déclarées
 * dans `wrangler.toml`. Les **noms sont stables** et proviennent du contrat de
 * nommage `infra/naming.md` (SOCLE-T01) : ils ne portent pas le suffixe d'env,
 * seule la ressource pointée change selon l'environnement.
 *
 * - `DB`       → D1 (`pumas-db-sandbox`, `location = weur`, UE — DT-004/006)
 * - `SESSIONS` → KV sessions cookie signé (DT-005)
 * - `CACHE`    → KV cache / configuration (DT-004)
 * - `MEDIA`    → R2 médias & assets lourds (DT-004)
 */
export interface Bindings {
  readonly DB: D1Database;
  readonly SESSIONS: KVNamespace;
  readonly CACHE: KVNamespace;
  readonly MEDIA: R2Bucket;
}

/**
 * Environnement Hono du Worker : type générique partagé par l'app, les routes et
 * les middlewares pour typer `c.env`. Les variables de contexte (`Variables`,
 * ex. l'utilisateur authentifié) seront ajoutées ici par US001-BACK.
 */
export interface AppEnv {
  readonly Bindings: Bindings;
}
