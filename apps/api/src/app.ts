import { Hono } from 'hono';
import type { AppEnv } from './bindings';
import { healthRoute } from './routes/health';
import { authRoute } from './routes/auth';
import { usersRoute } from './routes/users';
import { referentielRoute } from './routes/referentiel';
import { eventsRoute } from './routes/events';
import { pushRoute } from './routes/push';
import { officialsRoute } from './routes/officials';

/**
 * Fabrique l'application Hono du Worker `api` (Worker unique — DT-011).
 *
 * Point d'assemblage central du back : monte les routers de `routes/` et les
 * middlewares transverses de `middleware/` (autorisation par rôles
 * indépendants, US001-BACK, DT-006 — le front ne fait jamais foi). Exposée
 * comme fabrique pour être instanciée proprement dans les tests.
 *
 * `basePath('/api')` (DT-024, US018-T02) : toutes les routes sont servies
 * sous `/api/*` (`/api/health`, `/api/auth/*`, `/api/users/*`, `/api/events/*`,
 * `/api/push/*`) — topologie **same-origin**, le Worker répondant à
 * `${app_hostname}/api/*` derrière la même origine publique que le front
 * (Cloudflare Pages). Aucun CORS, cookie de session `SameSite=Lax` conservé
 * (DT-021).
 */
export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>().basePath('/api');

  app.route('/', healthRoute);
  app.route('/', authRoute);
  app.route('/', usersRoute);
  app.route('/', referentielRoute);
  app.route('/', eventsRoute);
  app.route('/', pushRoute);
  app.route('/', officialsRoute);

  return app;
}
