import { Hono } from 'hono';
import type { AppEnv } from './bindings';
import { healthRoute } from './routes/health';
import { authRoute } from './routes/auth';
import { usersRoute } from './routes/users';
import { referentielRoute } from './routes/referentiel';

/**
 * Fabrique l'application Hono du Worker `api` (Worker unique — DT-011).
 *
 * Point d'assemblage central du back : monte les routers de `routes/` et
 * appliquera les middlewares transverses de `middleware/` (l'autorisation des
 * 4 cercles y sera branchée par US001-BACK, DT-006 — le front ne fait jamais
 * foi). Exposée comme fabrique pour être instanciée proprement dans les tests.
 *
 * `basePath('/api')` (DT-024, US018-T02) : toutes les routes sont servies
 * sous `/api/*` (`/api/health`, `/api/auth/*`, `/api/users/*`) — topologie
 * **same-origin**, le Worker répondant à `${app_hostname}/api/*` derrière la
 * même origine publique que le front (Cloudflare Pages). Aucun CORS, cookie
 * de session `SameSite=Lax` conservé (DT-021).
 */
export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>().basePath('/api');

  app.route('/', healthRoute);
  app.route('/', authRoute);
  app.route('/', usersRoute);
  app.route('/', referentielRoute);

  return app;
}
