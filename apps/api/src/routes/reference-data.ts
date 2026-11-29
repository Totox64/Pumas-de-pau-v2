import { Hono } from 'hono';
import {
  REFERENTIEL_ERROR_CODES,
  parseRequirement,
  projectEffectifForRoles,
  projectPublicEffectif,
  toPublicTeam,
  validBirthDate,
  type EffectifDto,
  type OfficialsRequirement,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { requireAuth, requireRole } from '../middleware/auth';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { CategoryRepository } from '../referentiel/categories';
import { TeamRepository } from '../referentiel/teams';
import { PlayerRepository } from '../referentiel/players';
import { TeamRosterRepository } from '../referentiel/team-roster';
import { isTeamCoach } from '../attendance/attendance-access';
import { resolveAccess } from '../evenements/scope';
import { EffectiveDiplomas } from '../officials/effective-diplomas';

/**
 * Endpoints of the **reference data**: categories / teams / players
 * (US002-BACK).
 *
 * Authorization through **independent roles on the API side** (DT-006, the
 * front end is never trusted; no hierarchy):
 * - **writes + management reads** restricted to the `bureau-admin` role;
 * - **named roster** (player accounts of a team) restricted to the coaches of
 *   that team (a `bureau-admin` alone, or a coach of another team, gets 404);
 * - **projected public read** (`/public/*`) without authentication, through
 *   the **GDPR projection** (`projectEffectifForRoles`, single source of
 *   truth): no personal player data is emitted (US-010).
 */

/** A non-empty (trimmed) string, or `null`. */
function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** `officialDefaults`: absent → `undefined` (unchanged), `null` → `null` (removal), object → validated requirement, else `false` (invalid). */
function parseOfficialDefaults(
  value: unknown,
): OfficialsRequirement | null | undefined | false {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return parseRequirement(value) ?? false;
}

export const referenceDataRoute = new Hono<AppEnv>()
  // ── Categories (bureau-admin) ──────────────────────────────────────────────
  .get('/categories', requireRole('bureau-admin'), async (c) => {
    const repo = new CategoryRepository(c.env.DB);
    return c.json({ categories: await repo.list() }, 200);
  })
  .post('/categories', requireRole('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as { name?: unknown } | null;
    const name = nonEmptyString(body?.name);
    if (!name) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Le nom de la catégorie est requis.',
      );
    }
    const repo = new CategoryRepository(c.env.DB);
    return c.json({ category: await repo.create(name) }, 201);
  })
  .get('/categories/:id', requireRole('bureau-admin'), async (c) => {
    const repo = new CategoryRepository(c.env.DB);
    const category = await repo.findById(c.req.param('id'));
    if (!category) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Catégorie introuvable.',
      );
    }
    return c.json({ category }, 200);
  })
  .put('/categories/:id', requireRole('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as { name?: unknown } | null;
    const name = nonEmptyString(body?.name);
    if (!name) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Le nom de la catégorie est requis.',
      );
    }
    const repo = new CategoryRepository(c.env.DB);
    const category = await repo.update(c.req.param('id'), name);
    if (!category) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Catégorie introuvable.',
      );
    }
    return c.json({ category }, 200);
  })
  .delete('/categories/:id', requireRole('bureau-admin'), async (c) => {
    const id = c.req.param('id');
    const repo = new CategoryRepository(c.env.DB);
    if ((await repo.countTeams(id)) > 0 || (await repo.countUsers(id)) > 0) {
      return error(
        c,
        409,
        REFERENTIEL_ERROR_CODES.CONFLICT,
        'Catégorie référencée par des équipes ou des comptes.',
      );
    }
    const deleted = await repo.delete(id);
    if (!deleted) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Catégorie introuvable.',
      );
    }
    return c.body(null, 204);
  })

  // ── Teams (bureau-admin) ───────────────────────────────────────────────────
  .get('/teams', requireRole('bureau-admin'), async (c) => {
    const repo = new TeamRepository(c.env.DB);
    return c.json({ teams: await repo.list() }, 200);
  })
  .post('/teams', requireRole('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as {
      categoryId?: unknown;
      name?: unknown;
      officialDefaults?: unknown;
    } | null;
    const categoryId = nonEmptyString(body?.categoryId);
    const name = nonEmptyString(body?.name);
    if (!categoryId || !name) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'categoryId et name sont requis.',
      );
    }
    const officialDefaults = parseOfficialDefaults(body?.officialDefaults);
    if (officialDefaults === false) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Officiels par défaut invalides.',
      );
    }
    const categories = new CategoryRepository(c.env.DB);
    if (!(await categories.findById(categoryId))) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Catégorie de rattachement introuvable.',
      );
    }
    const repo = new TeamRepository(c.env.DB);
    return c.json(
      { team: await repo.create(categoryId, name, officialDefaults ?? null) },
      201,
    );
  })
  .get('/teams/:id', requireRole('bureau-admin'), async (c) => {
    const repo = new TeamRepository(c.env.DB);
    const team = await repo.findById(c.req.param('id'));
    if (!team) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Équipe introuvable.',
      );
    }
    return c.json({ team }, 200);
  })
  .put('/teams/:id', requireRole('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as {
      categoryId?: unknown;
      name?: unknown;
      officialDefaults?: unknown;
    } | null;
    const categoryId =
      body?.categoryId === undefined
        ? undefined
        : nonEmptyString(body?.categoryId);
    const name =
      body?.name === undefined ? undefined : nonEmptyString(body?.name);
    if (categoryId === null || name === null) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Valeurs invalides.',
      );
    }
    const officialDefaults = parseOfficialDefaults(body?.officialDefaults);
    if (officialDefaults === false) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Officiels par défaut invalides.',
      );
    }
    if (categoryId !== undefined) {
      const categories = new CategoryRepository(c.env.DB);
      if (!(await categories.findById(categoryId))) {
        return error(
          c,
          404,
          REFERENTIEL_ERROR_CODES.NOT_FOUND,
          'Catégorie de rattachement introuvable.',
        );
      }
    }
    const repo = new TeamRepository(c.env.DB);
    const team = await repo.update(c.req.param('id'), {
      categoryId,
      name,
      officialDefaults,
    });
    if (!team) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Équipe introuvable.',
      );
    }
    return c.json({ team }, 200);
  })
  .delete('/teams/:id', requireRole('bureau-admin'), async (c) => {
    const id = c.req.param('id');
    const repo = new TeamRepository(c.env.DB);
    if ((await repo.countEvents(id)) > 0) {
      return error(
        c,
        409,
        REFERENTIEL_ERROR_CODES.TEAM_HAS_EVENTS,
        'Équipe encore rattachée à des événements.',
      );
    }
    if (
      (await repo.countPlayers(id)) > 0 ||
      (await repo.countUsers(id)) > 0 ||
      (await repo.countPlayedBy(id)) > 0
    ) {
      return error(
        c,
        409,
        REFERENTIEL_ERROR_CODES.CONFLICT,
        'Équipe référencée par des joueurs ou des comptes.',
      );
    }
    const deleted = await repo.delete(id);
    if (!deleted) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Équipe introuvable.',
      );
    }
    return c.body(null, 204);
  })
  // Named roster: the player accounts of the team, for its coaches only.
  .get('/teams/:id/effectif', requireAuth, async (c) => {
    const id = c.req.param('id');
    const access = await resolveAccess(
      c.env.DB,
      c.get('session'),
      EffectiveDiplomas.lazy(c.env.DB),
    );
    const team = isTeamCoach(access, id)
      ? await new TeamRepository(c.env.DB).findById(id)
      : null;
    if (!team) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Équipe introuvable.',
      );
    }
    const players = await new TeamRosterRepository(c.env.DB).players(id);
    return c.json<EffectifDto>({ team, players }, 200);
  })

  // ── Players (bureau-admin) ─────────────────────────────────────────────────
  .get('/players', requireRole('bureau-admin'), async (c) => {
    const repo = new PlayerRepository(c.env.DB);
    return c.json({ players: await repo.list() }, 200);
  })
  .post('/players', requireRole('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as {
      firstName?: unknown;
      lastName?: unknown;
      birthDate?: unknown;
      teamId?: unknown;
    } | null;
    const firstName = nonEmptyString(body?.firstName);
    const lastName = nonEmptyString(body?.lastName);
    const birthDate = validBirthDate(body?.birthDate);
    if (!firstName || !lastName || !birthDate) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'firstName, lastName et birthDate (YYYY-MM-DD) sont requis.',
      );
    }
    const teamId = body?.teamId == null ? null : nonEmptyString(body?.teamId);
    if (teamId) {
      const teams = new TeamRepository(c.env.DB);
      if (!(await teams.findById(teamId))) {
        return error(
          c,
          404,
          REFERENTIEL_ERROR_CODES.NOT_FOUND,
          'Équipe de rattachement introuvable.',
        );
      }
    }
    const repo = new PlayerRepository(c.env.DB);
    const player = await repo.create({
      firstName,
      lastName,
      birthDate,
      teamId,
    });
    return c.json({ player }, 201);
  })
  .get('/players/:id', requireRole('bureau-admin'), async (c) => {
    const repo = new PlayerRepository(c.env.DB);
    const player = await repo.findById(c.req.param('id'));
    if (!player) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Joueur introuvable.',
      );
    }
    return c.json({ player }, 200);
  })
  .put('/players/:id', requireRole('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as {
      firstName?: unknown;
      lastName?: unknown;
      birthDate?: unknown;
      teamId?: unknown;
    } | null;
    const firstName =
      body?.firstName === undefined
        ? undefined
        : nonEmptyString(body?.firstName);
    const lastName =
      body?.lastName === undefined ? undefined : nonEmptyString(body?.lastName);
    const birthDate =
      body?.birthDate === undefined
        ? undefined
        : validBirthDate(body?.birthDate);
    if (firstName === null || lastName === null || birthDate === null) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Valeurs invalides.',
      );
    }
    const teamId =
      body?.teamId === undefined
        ? undefined
        : body?.teamId === null
          ? null
          : nonEmptyString(body?.teamId);
    if (teamId) {
      const teams = new TeamRepository(c.env.DB);
      if (!(await teams.findById(teamId))) {
        return error(
          c,
          404,
          REFERENTIEL_ERROR_CODES.NOT_FOUND,
          'Équipe de rattachement introuvable.',
        );
      }
    }
    const repo = new PlayerRepository(c.env.DB);
    const player = await repo.update(c.req.param('id'), {
      firstName,
      lastName,
      birthDate,
      teamId,
    });
    if (!player) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Joueur introuvable.',
      );
    }
    return c.json({ player }, 200);
  })
  .delete('/players/:id', requireRole('bureau-admin'), async (c) => {
    const repo = new PlayerRepository(c.env.DB);
    const deleted = await repo.delete(c.req.param('id'));
    if (!deleted) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Joueur introuvable.',
      );
    }
    return c.body(null, 204);
  })
  // Player ↔ team attachment (CA2): shows up in the roster without re-entry.
  .put('/players/:id/team', requireRole('bureau-admin'), async (c) => {
    const body = await readJson(c);
    // Object type checked BEFORE the `in` operator: a primitive JSON body
    // (`42`, `"x"`, `true`) would otherwise throw a TypeError → 500 (Q1).
    // teamId is required, `null` allowed (detachment).
    if (typeof body !== 'object' || body === null || !('teamId' in body)) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'teamId est requis (ou null pour détacher).',
      );
    }
    const raw = (body as { teamId: unknown }).teamId;
    const teamId = raw === null ? null : nonEmptyString(raw);
    if (raw !== null && !teamId) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'teamId invalide.',
      );
    }
    if (teamId) {
      const teams = new TeamRepository(c.env.DB);
      if (!(await teams.findById(teamId))) {
        return error(
          c,
          404,
          REFERENTIEL_ERROR_CODES.NOT_FOUND,
          'Équipe introuvable.',
        );
      }
    }
    const repo = new PlayerRepository(c.env.DB);
    const player = await repo.assignTeam(c.req.param('id'), teamId);
    if (!player) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Joueur introuvable.',
      );
    }
    return c.json({ player }, 200);
  })

  // ── Projected public read (no auth, GDPR projection applied) ────────────────
  .get('/public/teams', async (c) => {
    const repo = new TeamRepository(c.env.DB);
    const teams = (await repo.list()).map(toPublicTeam);
    return c.json({ teams }, 200);
  })
  .get('/public/teams/:id/effectif', async (c) => {
    const id = c.req.param('id');
    const teams = new TeamRepository(c.env.DB);
    const team = await teams.findById(id);
    if (!team) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Équipe introuvable.',
      );
    }
    const players = new PlayerRepository(c.env.DB);
    // PO decision E5: the public surface exposes NO named individual (adults
    // included). Only a **non-named aggregate** (team + number of players) is
    // serialized, through the single source of truth `projectPublicEffectif`:
    // « zero personal player data in public » (US-010, DT-006).
    const body = projectPublicEffectif(team, await players.listByTeam(id));
    return c.json(body, 200);
  });
