import { Hono } from 'hono';
import { EVENEMENTS_ERROR_CODES, checkEventTimes, isEventType, validLocalDate, validLocalDateTime } from '@pumas/shared-contracts';
import type { EventInput, EventsQuery } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { readJson } from '../http/request';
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

/** Chaîne optionnelle : `null`/absent → `null`, string → trim (vide → `null`), autre → invalide (`undefined`). */
function optionalText(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return undefined;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

/** Valide un `EventInput` complet (format + règles temporelles) ; `null` si invalide. */
function parseInput(body: unknown): EventInput | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  const teamId = typeof b['teamId'] === 'string' && b['teamId'].length > 0 ? b['teamId'] : null;
  const type = isEventType(b['type']) ? b['type'] : null;
  const startsAt = validLocalDateTime(b['startsAt']);
  const endsAt = validLocalDateTime(b['endsAt']);
  const meetingAt = b['meetingAt'] === null || b['meetingAt'] === undefined ? null : validLocalDateTime(b['meetingAt']);
  if (!teamId || !type || !startsAt || !endsAt) return null;
  if (b['meetingAt'] !== null && b['meetingAt'] !== undefined && meetingAt === null) return null;
  const title = optionalText(b['title']);
  const location = optionalText(b['location']);
  const notes = optionalText(b['notes']);
  if (title === undefined || location === undefined || notes === undefined) return null;
  if (checkEventTimes(startsAt, endsAt, meetingAt) !== null) return null;
  return { teamId, type, title, startsAt, endsAt, meetingAt, location, notes };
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
  })
  .post('/events', anyRole, async (c) => {
    const input = parseInput(await readJson(c));
    if (!input) return error(c, 400, EVENEMENTS_ERROR_CODES.VALIDATION_ERROR, 'Champs invalides.');
    const scope = await resolveTeamScope(c.env.DB, c.get('session'));
    if (!inScope(scope, input.teamId)) return error(c, 403, EVENEMENTS_ERROR_CODES.TEAM_FORBIDDEN, 'Équipe hors de votre périmètre.');
    if (!(await new TeamRepository(c.env.DB).findById(input.teamId))) return error(c, 404, EVENEMENTS_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    const event = await new EventRepository(c.env.DB).create(input);
    return c.json({ event }, 201);
  })
  .put('/events/:id', anyRole, async (c) => {
    const id = c.req.param('id');
    const events = new EventRepository(c.env.DB);
    const existing = await events.findById(id);
    if (!existing) return error(c, 404, EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND, 'Événement introuvable.');
    const input = parseInput(await readJson(c));
    if (!input) return error(c, 400, EVENEMENTS_ERROR_CODES.VALIDATION_ERROR, 'Champs invalides.');
    const scope = await resolveTeamScope(c.env.DB, c.get('session'));
    if (!inScope(scope, existing.teamId) || !inScope(scope, input.teamId)) {
      return error(c, 403, EVENEMENTS_ERROR_CODES.TEAM_FORBIDDEN, 'Équipe hors de votre périmètre.');
    }
    if (!(await new TeamRepository(c.env.DB).findById(input.teamId))) return error(c, 404, EVENEMENTS_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    const event = await events.update(id, input);
    if (!event) return error(c, 404, EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND, 'Événement introuvable.');
    return c.json({ event }, 200);
  })
  .delete('/events/:id', anyRole, async (c) => {
    const id = c.req.param('id');
    const events = new EventRepository(c.env.DB);
    const existing = await events.findById(id);
    if (!existing) return error(c, 404, EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND, 'Événement introuvable.');
    const scope = await resolveTeamScope(c.env.DB, c.get('session'));
    if (!inScope(scope, existing.teamId)) return error(c, 403, EVENEMENTS_ERROR_CODES.TEAM_FORBIDDEN, 'Équipe hors de votre périmètre.');
    await events.delete(id);
    return c.body(null, 204);
  });
