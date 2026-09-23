import { Hono } from 'hono';
import type { AppEnv } from '../bindings';

/**
 * Route de vivacité du Worker (`GET /health`).
 *
 * Sonde légère, **non authentifiée**, utilisée en local (`wrangler dev`) et par
 * la CI/monitoring pour vérifier que le Worker répond. Elle ne touche à aucun
 * binding : elle atteste uniquement que le runtime Hono est démarré.
 */
export const healthRoute = new Hono<AppEnv>().get('/health', (c) =>
  c.json({ status: 'ok' } as const),
);
