import { Hono } from 'hono';
import type { AppEnv } from './bindings';
import { healthRoute } from './routes/health';
import { authRoute } from './routes/auth';
import { usersRoute } from './routes/users';

/**
 * Fabrique l'application Hono du Worker `api` (Worker unique — DT-011).
 *
 * Point d'assemblage central du back : monte les routers de `routes/` et
 * appliquera les middlewares transverses de `middleware/` (l'autorisation des
 * 4 cercles y sera branchée par US001-BACK, DT-006 — le front ne fait jamais
 * foi). Exposée comme fabrique pour être instanciée proprement dans les tests.
 */
export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.route('/', healthRoute);
  app.route('/', authRoute);
  app.route('/', usersRoute);

  return app;
}
