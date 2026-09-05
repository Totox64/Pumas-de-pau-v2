import { Hono } from 'hono';
import type { Context } from 'hono';
import {
  REFERENTIEL_ERROR_CODES,
  ageAt,
  projectEffectifForCircle,
  projectPublicEffectif,
  toPublicTeam,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { requireCircle } from '../middleware/auth';
import { error } from '../http/responses';
import { CategoryRepository } from '../referentiel/categories';
import { TeamRepository } from '../referentiel/teams';
import { PlayerRepository } from '../referentiel/players';

/**
 * Endpoints du **référentiel** catégories / équipes / joueurs (US002-BACK).
 *
 * Cloisonnement des 4 cercles **côté API** (DT-006, le front ne fait jamais foi) :
 * - **écriture + lecture de gestion** réservées `bureau-admin` ;
 * - **effectif complet** (roster nominatif, mineurs inclus) réservé `coach-staff`
 *   et au-dessus ;
 * - **lecture publique projetée** (`/public/*`) sans authentification, passée par
 *   la **projection RGPD** (`projectEffectifForCircle`, point de vérité unique) :
 *   aucune donnée personnelle de mineur n'est émise (US-010).
 */

/** Lit le corps JSON, ou `null` si absent/malformé. */
async function readJson(c: Context<AppEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

/** Renvoie une chaîne non vide (trim) ou `null`. */
function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Âge maximal plausible d'une personne (garde-fou anti-aberration, ex. an 0000). */
const MAX_PLAUSIBLE_AGE = 150;

/**
 * Valide une date de naissance ISO `YYYY-MM-DD` **plausible** (Q3) :
 * - format strict `YYYY-MM-DD` ;
 * - **round-trip ISO** : la date reparse doit se reformater à l'identique — rejette
 *   les dates calendaires impossibles roulées par `Date` (ex. `2015-02-30`) ;
 * - **pas de date future** (une naissance future donnerait un `isMinor` aberrant) ;
 * - **âge ≤ {@link MAX_PLAUSIBLE_AGE}** — rejette les aberrations (ex. an 0000).
 */
function validBirthDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  // Round-trip : `2015-02-30` reparse en `2015-03-02` → rejet.
  if (new Date(time).toISOString().slice(0, 10) !== value) return null;
  const now = new Date();
  if (time > now.getTime()) return null; // pas de date de naissance dans le futur
  const age = ageAt(value, now);
  if (age < 0 || age > MAX_PLAUSIBLE_AGE) return null;
  return value;
}

export const referentielRoute = new Hono<AppEnv>()
  // ── Catégories (bureau-admin) ──────────────────────────────────────────────
  .get('/categories', requireCircle('bureau-admin'), async (c) => {
    const repo = new CategoryRepository(c.env.DB);
    return c.json({ categories: await repo.list() }, 200);
  })
  .post('/categories', requireCircle('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as { name?: unknown } | null;
    const name = nonEmptyString(body?.name);
    if (!name) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Le nom de la catégorie est requis.'
      );
    }
    const repo = new CategoryRepository(c.env.DB);
    return c.json({ category: await repo.create(name) }, 201);
  })
  .get('/categories/:id', requireCircle('bureau-admin'), async (c) => {
    const repo = new CategoryRepository(c.env.DB);
    const category = await repo.findById(c.req.param('id'));
    if (!category) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Catégorie introuvable.'
      );
    }
    return c.json({ category }, 200);
  })
  .put('/categories/:id', requireCircle('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as { name?: unknown } | null;
    const name = nonEmptyString(body?.name);
    if (!name) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Le nom de la catégorie est requis.'
      );
    }
    const repo = new CategoryRepository(c.env.DB);
    const category = await repo.update(c.req.param('id'), name);
    if (!category) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Catégorie introuvable.'
      );
    }
    return c.json({ category }, 200);
  })
  .delete('/categories/:id', requireCircle('bureau-admin'), async (c) => {
    const id = c.req.param('id');
    const repo = new CategoryRepository(c.env.DB);
    if ((await repo.countTeams(id)) > 0) {
      return error(
        c,
        409,
        REFERENTIEL_ERROR_CODES.CONFLICT,
        'Catégorie référencée par des équipes.'
      );
    }
    const deleted = await repo.delete(id);
    if (!deleted) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Catégorie introuvable.'
      );
    }
    return c.body(null, 204);
  })

  // ── Équipes (bureau-admin) ─────────────────────────────────────────────────
  .get('/teams', requireCircle('bureau-admin'), async (c) => {
    const repo = new TeamRepository(c.env.DB);
    return c.json({ teams: await repo.list() }, 200);
  })
  .post('/teams', requireCircle('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as {
      categoryId?: unknown;
      name?: unknown;
    } | null;
    const categoryId = nonEmptyString(body?.categoryId);
    const name = nonEmptyString(body?.name);
    if (!categoryId || !name) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'categoryId et name sont requis.'
      );
    }
    const categories = new CategoryRepository(c.env.DB);
    if (!(await categories.findById(categoryId))) {
      return error(
        c,
        404,
        REFERENTIEL_ERROR_CODES.NOT_FOUND,
        'Catégorie de rattachement introuvable.'
      );
    }
    const repo = new TeamRepository(c.env.DB);
    return c.json({ team: await repo.create(categoryId, name) }, 201);
  })
  .get('/teams/:id', requireCircle('bureau-admin'), async (c) => {
    const repo = new TeamRepository(c.env.DB);
    const team = await repo.findById(c.req.param('id'));
    if (!team) {
      return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    }
    return c.json({ team }, 200);
  })
  .put('/teams/:id', requireCircle('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as {
      categoryId?: unknown;
      name?: unknown;
    } | null;
    const categoryId =
      body?.categoryId === undefined
        ? undefined
        : nonEmptyString(body?.categoryId);
    const name = body?.name === undefined ? undefined : nonEmptyString(body?.name);
    if (categoryId === null || name === null) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Valeurs invalides.'
      );
    }
    if (categoryId !== undefined) {
      const categories = new CategoryRepository(c.env.DB);
      if (!(await categories.findById(categoryId))) {
        return error(
          c,
          404,
          REFERENTIEL_ERROR_CODES.NOT_FOUND,
          'Catégorie de rattachement introuvable.'
        );
      }
    }
    const repo = new TeamRepository(c.env.DB);
    const team = await repo.update(c.req.param('id'), { categoryId, name });
    if (!team) {
      return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    }
    return c.json({ team }, 200);
  })
  .delete('/teams/:id', requireCircle('bureau-admin'), async (c) => {
    const id = c.req.param('id');
    const repo = new TeamRepository(c.env.DB);
    if ((await repo.countPlayers(id)) > 0) {
      return error(
        c,
        409,
        REFERENTIEL_ERROR_CODES.CONFLICT,
        'Équipe référencée par des joueurs.'
      );
    }
    const deleted = await repo.delete(id);
    if (!deleted) {
      return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    }
    return c.body(null, 204);
  })
  // Effectif complet (roster nominatif, mineurs inclus) : coach-staff et au-dessus.
  .get('/teams/:id/effectif', requireCircle('coach-staff'), async (c) => {
    const id = c.req.param('id');
    const teams = new TeamRepository(c.env.DB);
    const team = await teams.findById(id);
    if (!team) {
      return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    }
    const players = new PlayerRepository(c.env.DB);
    // Projection par le cercle en vigueur : un coach/bureau obtient le roster
    // complet (point de vérité unique — voir `projectEffectifForCircle`).
    const roster = projectEffectifForCircle(
      await players.listByTeam(id),
      c.get('session').role
    );
    return c.json({ team, players: roster }, 200);
  })

  // ── Joueurs (bureau-admin) ─────────────────────────────────────────────────
  .get('/players', requireCircle('bureau-admin'), async (c) => {
    const repo = new PlayerRepository(c.env.DB);
    return c.json({ players: await repo.list() }, 200);
  })
  .post('/players', requireCircle('bureau-admin'), async (c) => {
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
        'firstName, lastName et birthDate (YYYY-MM-DD) sont requis.'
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
          'Équipe de rattachement introuvable.'
        );
      }
    }
    const repo = new PlayerRepository(c.env.DB);
    const player = await repo.create({ firstName, lastName, birthDate, teamId });
    return c.json({ player }, 201);
  })
  .get('/players/:id', requireCircle('bureau-admin'), async (c) => {
    const repo = new PlayerRepository(c.env.DB);
    const player = await repo.findById(c.req.param('id'));
    if (!player) {
      return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Joueur introuvable.');
    }
    return c.json({ player }, 200);
  })
  .put('/players/:id', requireCircle('bureau-admin'), async (c) => {
    const body = (await readJson(c)) as {
      firstName?: unknown;
      lastName?: unknown;
      birthDate?: unknown;
      teamId?: unknown;
    } | null;
    const firstName =
      body?.firstName === undefined ? undefined : nonEmptyString(body?.firstName);
    const lastName =
      body?.lastName === undefined ? undefined : nonEmptyString(body?.lastName);
    const birthDate =
      body?.birthDate === undefined ? undefined : validBirthDate(body?.birthDate);
    if (firstName === null || lastName === null || birthDate === null) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'Valeurs invalides.'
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
          'Équipe de rattachement introuvable.'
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
      return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Joueur introuvable.');
    }
    return c.json({ player }, 200);
  })
  .delete('/players/:id', requireCircle('bureau-admin'), async (c) => {
    const repo = new PlayerRepository(c.env.DB);
    const deleted = await repo.delete(c.req.param('id'));
    if (!deleted) {
      return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Joueur introuvable.');
    }
    return c.body(null, 204);
  })
  // Rattachement joueur ↔ équipe (CA2) — apparition dans l'effectif sans re-saisie.
  .put('/players/:id/team', requireCircle('bureau-admin'), async (c) => {
    const body = await readJson(c);
    // Garde le type objet AVANT l'opérateur `in` : un corps JSON primitif
    // (`42`, `"x"`, `true`) lèverait sinon une TypeError → 500 (Q1). teamId est
    // requis, `null` autorisé (détachement).
    if (typeof body !== 'object' || body === null || !('teamId' in body)) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'teamId est requis (ou null pour détacher).'
      );
    }
    const raw = (body as { teamId: unknown }).teamId;
    const teamId = raw === null ? null : nonEmptyString(raw);
    if (raw !== null && !teamId) {
      return error(
        c,
        400,
        REFERENTIEL_ERROR_CODES.VALIDATION_ERROR,
        'teamId invalide.'
      );
    }
    if (teamId) {
      const teams = new TeamRepository(c.env.DB);
      if (!(await teams.findById(teamId))) {
        return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
      }
    }
    const repo = new PlayerRepository(c.env.DB);
    const player = await repo.assignTeam(c.req.param('id'), teamId);
    if (!player) {
      return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Joueur introuvable.');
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
      return error(c, 404, REFERENTIEL_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    }
    const players = new PlayerRepository(c.env.DB);
    // Décision PO E5 : la surface publique n'expose AUCUN individu nominatif
    // (majeurs inclus). On ne sérialise qu'un **agrégat non-nominatif** (équipe +
    // nombre de joueurs) via le point de vérité unique `projectPublicEffectif` —
    // « zéro donnée personnelle de joueur en public » (US-010, DT-006).
    const body = projectPublicEffectif(team, await players.listByTeam(id));
    return c.json(body, 200);
  });
