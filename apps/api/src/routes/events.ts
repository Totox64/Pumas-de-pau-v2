import { Hono } from 'hono';
import {
  AUTH_ERROR_CODES,
  EVENEMENTS_ERROR_CODES,
  EVENT_TEXT_MAX,
  EVENT_WINDOW_MAX_DAYS,
  OFFICIAL_POSTS,
  checkEventTimes,
  isEventType,
  parseLockRequest,
  parseRequirement,
  parseResponse,
  sameRequirement,
  validLocalDate,
  validLocalDateTime,
} from '@pumas/shared-contracts';
import type {
  EventInput,
  EventListItemDto,
  EventTeamDto,
  EventsQuery,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { requireAnyRole } from '../middleware/auth';
import { UserRepository } from '../auth/users';
import {
  buildDetail,
  buildSummary,
  callerEligiblePosts,
  canSee,
  indexOfficials,
  isEditable,
  isEligiblePresent,
  type OfficialsIndex,
} from '../evenements/access';
import { nowLocal } from '../evenements/clock';
import { EventRepository } from '../evenements/events';
import { OfficialResponseRepository } from '../evenements/official-responses';
import { inScope, resolveAccess, type CallerAccess } from '../evenements/scope';
import { TeamRepository } from '../referentiel/teams';

/**
 * Événements sportifs (spec 2026-09-21 ; besoin en officiels, spec
 * 2026-09-22). Les routes sont ouvertes aux **quatre rôles** (coach,
 * bureau-admin, officiel, officiel-admin, indépendants, DT-032) ; l'union des
 * périmètres est résolue à chaque requête par `resolveAccess` (`scope.ts`) et
 * appliquée **côté serveur** (DT-006) via les projections pures d'`access.ts`.
 */

/** Officiels du club (comptes `officiel` + diplômes), index par id — chargés une fois par requête. */
async function loadOfficials(db: D1Database): Promise<OfficialsIndex> {
  return indexOfficials(
    (await new UserRepository(db).listOfficials()).map((u) => ({
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      diplomas: u.diplomas,
    })),
  );
}

/** Un compte officiel / officiel-admin voit toutes les équipes du club (noms non personnels). */
function seesAllTeams(access: CallerAccess): boolean {
  return access.officialsAdmin || access.official !== null;
}

/** Jours inclusifs entre deux dates `YYYY-MM-DD` déjà validées (`from` ≤ `to`). */
function windowDays(from: string, to: string): number {
  const utcMs = (d: string) =>
    Date.UTC(
      Number(d.slice(0, 4)),
      Number(d.slice(5, 7)) - 1,
      Number(d.slice(8, 10)),
    );
  return (utcMs(to) - utcMs(from)) / 86_400_000 + 1;
}

/** Parse `from` / `to` / `teamId` / `type` ; `null` si la fenêtre est absente, invalide ou trop large. */
function parseQuery(
  params: Record<string, string | undefined>,
): EventsQuery | null {
  const from = validLocalDate(params['from']);
  const to = validLocalDate(params['to']);
  if (!from || !to || from > to) return null;
  if (windowDays(from, to) > EVENT_WINDOW_MAX_DAYS) return null;
  const query: { -readonly [K in keyof EventsQuery]: EventsQuery[K] } = {
    from,
    to,
  };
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

/**
 * Chaîne optionnelle : `null`/absent → `null`, string → trim (vide → `null`),
 * dépassant `max` caractères ou non-string → invalide (`undefined`).
 */
function optionalText(value: unknown, max: number): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return undefined;
  const t = value.trim();
  if (t.length === 0) return null;
  return t.length <= max ? t : undefined;
}

/** Valide un `EventInput` complet (format + règles temporelles) ; `null` si invalide. */
function parseInput(body: unknown): EventInput | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  const teamId =
    typeof b['teamId'] === 'string' && b['teamId'].length > 0
      ? b['teamId']
      : null;
  const type = isEventType(b['type']) ? b['type'] : null;
  const startsAt = validLocalDateTime(b['startsAt']);
  const endsAt = validLocalDateTime(b['endsAt']);
  const meetingAt =
    b['meetingAt'] === null || b['meetingAt'] === undefined
      ? null
      : validLocalDateTime(b['meetingAt']);
  if (!teamId || !type || !startsAt || !endsAt) return null;
  if (
    b['meetingAt'] !== null &&
    b['meetingAt'] !== undefined &&
    meetingAt === null
  )
    return null;
  const title = optionalText(b['title'], EVENT_TEXT_MAX.title);
  const location = optionalText(b['location'], EVENT_TEXT_MAX.location);
  const notes = optionalText(b['notes'], EVENT_TEXT_MAX.notes);
  if (title === undefined || location === undefined || notes === undefined)
    return null;
  if (checkEventTimes(startsAt, endsAt, meetingAt) !== null) return null;
  const base = { teamId, title, startsAt, endsAt, meetingAt, location, notes };
  if (type === 'match') {
    const officials = parseRequirement(b['officials']);
    if (!officials) return null;
    return { ...base, type: 'match', officials };
  }
  if (b['officials'] !== undefined) return null;
  return { ...base, type: 'entrainement' };
}

const anyRole = requireAnyRole(
  'coach',
  'bureau-admin',
  'officiel',
  'officiel-admin',
);

export const eventsRoute = new Hono<AppEnv>()
  .get('/events/teams', anyRole, async (c) => {
    const access = await resolveAccess(c.env.DB, c.get('session'));
    const teams: EventTeamDto[] = (await new TeamRepository(c.env.DB).list())
      .filter((t) => seesAllTeams(access) || inScope(access.teamScope, t.id))
      .map((t) => ({ ...t, editable: inScope(access.teamScope, t.id) }));
    return c.json({ teams }, 200);
  })
  .get('/events', anyRole, async (c) => {
    const query = parseQuery(c.req.query());
    if (!query)
      return error(
        c,
        400,
        EVENEMENTS_ERROR_CODES.VALIDATION_ERROR,
        'Fenêtre from/to (YYYY-MM-DD) requise, filtres invalides.',
      );
    const access = await resolveAccess(c.env.DB, c.get('session'));
    if (
      query.teamId &&
      !seesAllTeams(access) &&
      !inScope(access.teamScope, query.teamId)
    ) {
      return error(
        c,
        403,
        EVENEMENTS_ERROR_CODES.TEAM_FORBIDDEN,
        'Équipe hors de votre périmètre.',
      );
    }
    const events = await new EventRepository(c.env.DB).list(query);
    const ids = new Set(events.map((e) => e.id));
    const responses = (
      await new OfficialResponseRepository(c.env.DB).listAll()
    ).filter((r) => ids.has(r.event_id));
    const officials = await loadOfficials(c.env.DB);
    const now = nowLocal();
    const items: EventListItemDto[] = [];
    for (const event of events) {
      const own = responses.filter((r) => r.event_id === event.id);
      if (
        !canSee(
          access,
          event,
          own.find((r) => r.user_id === access.userId),
        )
      )
        continue;
      items.push({
        event,
        editable: isEditable(access, event),
        officials:
          event.type === 'match'
            ? buildSummary(access, event, own, officials, now)
            : null,
      });
    }
    return c.json({ events: items }, 200);
  })
  .get('/events/:id/officiels', anyRole, async (c) => {
    const id = c.req.param('id');
    const event = await new EventRepository(c.env.DB).findById(id);
    const access = await resolveAccess(c.env.DB, c.get('session'));
    const own = event
      ? await new OfficialResponseRepository(c.env.DB).listForEvent(id)
      : [];
    // Inexistant OU invisible → même 404 (pas d'oracle d'existence).
    if (
      !event ||
      !canSee(
        access,
        event,
        own.find((r) => r.user_id === access.userId),
      )
    ) {
      return error(
        c,
        404,
        EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND,
        'Événement introuvable.',
      );
    }
    if (event.type !== 'match')
      return error(
        c,
        400,
        EVENEMENTS_ERROR_CODES.NOT_A_MATCH,
        'Un entraînement ne porte pas d’officiels.',
      );
    return c.json(
      {
        officials: buildDetail(
          access,
          event,
          own,
          await loadOfficials(c.env.DB),
          nowLocal(),
        ),
      },
      200,
    );
  })
  .post('/events', anyRole, async (c) => {
    const input = parseInput(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENEMENTS_ERROR_CODES.VALIDATION_ERROR,
        'Champs invalides.',
      );
    const access = await resolveAccess(c.env.DB, c.get('session'));
    if (!inScope(access.teamScope, input.teamId))
      return error(
        c,
        403,
        EVENEMENTS_ERROR_CODES.TEAM_FORBIDDEN,
        'Équipe hors de votre périmètre.',
      );
    if (!(await new TeamRepository(c.env.DB).findById(input.teamId)))
      return error(
        c,
        404,
        EVENEMENTS_ERROR_CODES.NOT_FOUND,
        'Équipe introuvable.',
      );
    const event = await new EventRepository(c.env.DB).create(input);
    return c.json({ event }, 201);
  })
  .put('/events/:id', anyRole, async (c) => {
    const id = c.req.param('id');
    const events = new EventRepository(c.env.DB);
    const existing = await events.findById(id);
    const access = await resolveAccess(c.env.DB, c.get('session'));
    // Inexistant OU hors périmètre → même 404, avant tout parsing du corps : ne
    // pas révéler l'existence d'un événement d'une autre équipe (oracle).
    if (!existing || !inScope(access.teamScope, existing.teamId)) {
      return error(
        c,
        404,
        EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND,
        'Événement introuvable.',
      );
    }
    const input = parseInput(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENEMENTS_ERROR_CODES.VALIDATION_ERROR,
        'Champs invalides.',
      );
    // Match verrouillé : le besoin et le type sont figés (les retenus en dépendent) ;
    // horaires, lieu et notes restent modifiables. Déverrouiller d'abord.
    if (
      existing.type === 'match' &&
      existing.locked &&
      (input.type !== 'match' ||
        !sameRequirement(existing.officials, input.officials))
    ) {
      return error(
        c,
        409,
        EVENEMENTS_ERROR_CODES.MATCH_LOCKED,
        'Match verrouillé : déverrouillez la liste des officiels avant de changer le besoin ou le type.',
      );
    }
    // Déplacer vers une équipe hors périmètre : refus explicite (pas une fuite
    // d'existence, l'événement visé étant déjà dans le périmètre de l'appelant).
    if (!inScope(access.teamScope, input.teamId))
      return error(
        c,
        403,
        EVENEMENTS_ERROR_CODES.TEAM_FORBIDDEN,
        'Équipe hors de votre périmètre.',
      );
    if (!(await new TeamRepository(c.env.DB).findById(input.teamId)))
      return error(
        c,
        404,
        EVENEMENTS_ERROR_CODES.NOT_FOUND,
        'Équipe introuvable.',
      );
    const event = await events.update(id, input);
    if (!event)
      return error(
        c,
        404,
        EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND,
        'Événement introuvable.',
      );
    return c.json({ event }, 200);
  })
  .delete('/events/:id', anyRole, async (c) => {
    const id = c.req.param('id');
    const events = new EventRepository(c.env.DB);
    const existing = await events.findById(id);
    const access = await resolveAccess(c.env.DB, c.get('session'));
    // Inexistant OU hors périmètre → même 404 (oracle d'existence, cf. PUT).
    if (!existing || !inScope(access.teamScope, existing.teamId)) {
      return error(
        c,
        404,
        EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND,
        'Événement introuvable.',
      );
    }
    if (existing.type === 'match' && existing.locked) {
      return error(
        c,
        409,
        EVENEMENTS_ERROR_CODES.MATCH_LOCKED,
        'Match verrouillé : déverrouillez la liste des officiels avant de supprimer.',
      );
    }
    await events.delete(id);
    return c.body(null, 204);
  })
  .put('/events/:id/officiels/reponse', anyRole, async (c) => {
    const id = c.req.param('id');
    const access = await resolveAccess(c.env.DB, c.get('session'));
    if (!access.official)
      return error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, 'Rôle officiel requis.');
    const events = new EventRepository(c.env.DB);
    const responses = new OfficialResponseRepository(c.env.DB);
    const event = await events.findById(id);
    const own = event ? await responses.listForEvent(id) : [];
    if (
      !event ||
      !canSee(
        access,
        event,
        own.find((r) => r.user_id === access.userId),
      )
    ) {
      return error(
        c,
        404,
        EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND,
        'Événement introuvable.',
      );
    }
    if (event.type !== 'match')
      return error(
        c,
        400,
        EVENEMENTS_ERROR_CODES.NOT_A_MATCH,
        'Un entraînement ne porte pas d’officiels.',
      );
    const input = parseResponse(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENEMENTS_ERROR_CODES.VALIDATION_ERROR,
        'Réponse invalide.',
      );
    if (event.locked)
      return error(
        c,
        409,
        EVENEMENTS_ERROR_CODES.MATCH_LOCKED,
        'La liste des officiels est arrêtée.',
      );
    const now = nowLocal();
    if (event.startsAt <= now)
      return error(
        c,
        409,
        EVENEMENTS_ERROR_CODES.MATCH_STARTED,
        'Le match a commencé.',
      );
    if (
      input.response === 'present' &&
      !callerEligiblePosts(access, event).includes(input.post)
    ) {
      return error(
        c,
        403,
        EVENEMENTS_ERROR_CODES.NOT_ELIGIBLE,
        'Vos diplômes ne vous rendent pas éligible sur ce poste.',
      );
    }
    await responses.upsert(id, access.userId, input);
    return c.json(
      {
        officials: buildSummary(
          access,
          event,
          await responses.listForEvent(id),
          await loadOfficials(c.env.DB),
          now,
        ),
      },
      200,
    );
  })
  .put('/events/:id/officiels/verrou', anyRole, async (c) => {
    const id = c.req.param('id');
    const access = await resolveAccess(c.env.DB, c.get('session'));
    if (!access.officialsAdmin)
      return error(
        c,
        403,
        AUTH_ERROR_CODES.FORBIDDEN,
        'Rôle officiel-admin requis.',
      );
    const events = new EventRepository(c.env.DB);
    const responses = new OfficialResponseRepository(c.env.DB);
    const event = await events.findById(id);
    // Inexistant OU invisible (entraînement hors périmètre éditable) → même
    // 404, comme les routes de lecture (pas d'oracle d'existence).
    if (!event || !canSee(access, event, undefined))
      return error(
        c,
        404,
        EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND,
        'Événement introuvable.',
      );
    if (event.type !== 'match')
      return error(
        c,
        400,
        EVENEMENTS_ERROR_CODES.NOT_A_MATCH,
        'Un entraînement ne porte pas d’officiels.',
      );
    const input = parseLockRequest(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENEMENTS_ERROR_CODES.VALIDATION_ERROR,
        'Sélection invalide.',
      );
    if (event.locked)
      return error(
        c,
        409,
        EVENEMENTS_ERROR_CODES.MATCH_LOCKED,
        'Déjà verrouillé : déverrouillez avant de modifier la sélection.',
      );
    const own = await responses.listForEvent(id);
    const officials = await loadOfficials(c.env.DB);
    // Seuls des présents encore éligibles, sur le poste qu'ils ont choisi.
    for (const post of OFFICIAL_POSTS) {
      for (const userId of input.retained[post]) {
        const row = own.find((r) => r.user_id === userId);
        if (
          !row ||
          row.post !== post ||
          !isEligiblePresent(row, event, officials)
        ) {
          return error(
            c,
            400,
            EVENEMENTS_ERROR_CODES.VALIDATION_ERROR,
            'Un officiel retenu n’est plus présent ou éligible sur ce poste.',
          );
        }
      }
    }
    await responses.lock(id, input.retained);
    const locked = (await events.findById(id)) as typeof event;
    return c.json(
      {
        officials: buildDetail(
          access,
          locked,
          await responses.listForEvent(id),
          officials,
          nowLocal(),
        ),
      },
      200,
    );
  })
  .delete('/events/:id/officiels/verrou', anyRole, async (c) => {
    const id = c.req.param('id');
    const access = await resolveAccess(c.env.DB, c.get('session'));
    if (!access.officialsAdmin)
      return error(
        c,
        403,
        AUTH_ERROR_CODES.FORBIDDEN,
        'Rôle officiel-admin requis.',
      );
    const events = new EventRepository(c.env.DB);
    const responses = new OfficialResponseRepository(c.env.DB);
    const event = await events.findById(id);
    // Inexistant OU invisible (entraînement hors périmètre éditable) → même
    // 404, comme les routes de lecture (pas d'oracle d'existence).
    if (!event || !canSee(access, event, undefined))
      return error(
        c,
        404,
        EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND,
        'Événement introuvable.',
      );
    if (event.type !== 'match')
      return error(
        c,
        400,
        EVENEMENTS_ERROR_CODES.NOT_A_MATCH,
        'Un entraînement ne porte pas d’officiels.',
      );
    await responses.unlock(id);
    const unlocked = (await events.findById(id)) as typeof event;
    return c.json(
      {
        officials: buildDetail(
          access,
          unlocked,
          await responses.listForEvent(id),
          await loadOfficials(c.env.DB),
          nowLocal(),
        ),
      },
      200,
    );
  });
