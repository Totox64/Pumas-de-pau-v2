import type { SessionData } from './auth/session';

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
 * - `SESSION_SECRET` → secret HMAC de **signature des cookies** de session
 *   (US001-BACK). **À provisionner** comme secret Worker (`wrangler secret put`
 *   / secret CI) ; une valeur de dev est fournie en local (`wrangler.toml`).
 */
export interface Bindings {
  readonly DB: D1Database;
  readonly SESSIONS: KVNamespace;
  readonly CACHE: KVNamespace;
  readonly MEDIA: R2Bucket;
  readonly SESSION_SECRET: string;
}

/**
 * Variables de contexte Hono (`c.get` / `c.set`). Peuplées par les middlewares :
 * `session` est posée par le middleware d'authentification une fois la session
 * KV validée (cf. `middleware/auth.ts`).
 */
export interface Variables {
  session: SessionData;
}

/**
 * Environnement Hono du Worker : type générique partagé par l'app, les routes et
 * les middlewares pour typer `c.env` et `c.get`/`c.set`.
 */
export interface AppEnv {
  readonly Bindings: Bindings;
  readonly Variables: Variables;
}
