import { Hono } from 'hono';
import { EVENEMENTS_ERROR_CODES, isEventType, validLocalDate } from '@pumas/shared-contracts';
import type { EventsQuery } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { requireAnyRole } from '../middleware/auth';
import { EventRepository } from '../evenements/events';
import { inScope, resolveTeamScope } from '../evenements/scope';
import { TeamRepository } from '../referentiel/teams';

/**
 * Événements sportifs (spec 2026-09-21). Toutes les routes exigent `coach`
 * **ou** `bureau-admin` (rôles indépendants, DT-032) ; le périmètre
 * d'équipes est résolu à chaque requête (`scope.ts`) et appliqué **côté
 * serveur** (DT-006) en lecture comme en écriture.
 */

/** Parse `from` / `to` / `teamId` / `type` ; `null` si la fenêtre est absente ou invalide. */
function parseQuery(params: Record<string, string | undefined>): EventsQuery | null {
  const from = validLocalDate(params['from']);
  const to = validLocalDate(params['to']);
  if (!from || !to || from > to) return null;
  const query: { -readonly [K in keyof EventsQuery]: EventsQuery[K] } = { from, to };
  if (params['teamId'] !== undefined) {
    if (params['teamId'].length === 0) return null;
    query.teamId = params['teamId'];
  }
  if (params['type'] !== undefined) {
    if (!isEventType(params['type'])) return null;
    query.type = params['type'];
  }
  return query;
}

const anyRole = requireAnyRole('coach', 'bureau-admin');

export const eventsRoute = new Hono<AppEnv>()
  .get('/events/teams', anyRole, async (c) => {
    const scope = await resolveTeamScope(c.env.DB, c.get('session'));
    const teams = (await new TeamRepository(c.env.DB).list()).filter((t) => inScope(scope, t.id));
    return c.json({ teams }, 200);
  })
  .get('/events', anyRole, async (c) => {
    const query = parseQuery(c.req.query());
    if (!query) return error(c, 400, EVENEMENTS_ERROR_CODES.VALIDATION_ERROR, 'Fenêtre from/to (YYYY-MM-DD) requise, filtres invalides.');
    const scope = await resolveTeamScope(c.env.DB, c.get('session'));
    if (query.teamId && !inScope(scope, query.teamId)) {
      return error(c, 403, EVENEMENTS_ERROR_CODES.TEAM_FORBIDDEN, 'Équipe hors de votre périmètre.');
    }
    const events = await new EventRepository(c.env.DB).list(query, scope);
    return c.json({ events }, 200);
  });
