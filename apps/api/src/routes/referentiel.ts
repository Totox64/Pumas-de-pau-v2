import { Hono } from 'hono';
import {
  REFERENTIEL_ERROR_CODES,
  parseRequirement,
  projectEffectifForRoles,
  projectPublicEffectif,
  toPublicTeam,
  validBirthDate,
  type OfficialsRequirement,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { requireRole } from '../middleware/auth';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { CategoryRepository } from '../referentiel/categories';
import { TeamRepository } from '../referentiel/teams';
import { PlayerRepository } from '../referentiel/players';

/**
 * Endpoints du **référentiel** catégories / équipes / joueurs (US002-BACK).
 *
 * Autorisation par **rôles indépendants côté API** (DT-006, le front ne fait
 * jamais foi ; pas de hiérarchie) :
 * - **écriture + lecture de gestion** réservées au rôle `bureau-admin` ;
 * - **effectif complet** (roster nominatif, mineurs inclus) réservé au rôle
 *   `coach` (un `bureau-admin` seul n'y a pas accès) ;
 * - **lecture publique projetée** (`/public/*`) sans authentification, passée par
 *   la **projection RGPD** (`projectEffectifForRoles`, point de vérité unique) :
 *   aucune donnée personnelle de joueur n'est émise (US-010).
 */

/** Lit le corps JSON, ou `null` si absent/malformé. */
/** Renvoie une chaîne non vide (trim) ou `null`. */
function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** `officialDefaults` : absent → `undefined` (inchangé), `null` → `null` (suppression), objet → besoin validé, sinon `false` (invalide). */
function parseOfficialDefaults(
  value: unknown,
): OfficialsRequirement | null | undefined | false {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return parseRequirement(value) ?? false;
}

export const referentielRoute = new Hono<AppEnv>()
  // ── Catégories (bureau-admin) ──────────────────────────────────────────────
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

  // ── Équipes (bureau-admin) ─────────────────────────────────────────────────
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
  // Effectif complet (roster nominatif, mineurs inclus) : rôle coach requis.
  .get('/teams/:id/effectif', requireRole('coach'), async (c) => {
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
    // Projection par les rôles en vigueur (point de vérité unique — voir
    // `projectEffectifForRoles`) ; la garde ci-dessus exige déjà `coach`, donc
    // le roster est toujours complet ici.
    const roster = projectEffectifForRoles(
      await players.listByTeam(id),
      c.get('session').roles,
    );
    return c.json({ team, players: roster }, 200);
  })

  // ── Joueurs (bureau-admin) ─────────────────────────────────────────────────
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
  // Rattachement joueur ↔ équipe (CA2) — apparition dans l'effectif sans re-saisie.
  .put('/players/:id/team', requireRole('bureau-admin'), async (c) => {
    const body = await readJson(c);
    // Garde le type objet AVANT l'opérateur `in` : un corps JSON primitif
    // (`42`, `"x"`, `true`) lèverait sinon une TypeError → 500 (Q1). teamId est
    // requis, `null` autorisé (détachement).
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

  // ── Lecture publique projetée (sans auth — projection RGPD appliquée) ───────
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
    // Décision PO E5 : la surface publique n'expose AUCUN individu nominatif
    // (majeurs inclus). On ne sérialise qu'un **agrégat non-nominatif** (équipe +
    // nombre de joueurs) via le point de vérité unique `projectPublicEffectif` —
    // « zéro donnée personnelle de joueur en public » (US-010, DT-006).
    const body = projectPublicEffectif(team, await players.listByTeam(id));
    return c.json(body, 200);
  });
