import type { DatabaseSync } from 'node:sqlite';
import type { Role } from '@pumas/shared-contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SessionData } from '../auth/session';
import type { CallerAccess } from '../evenements/scope';
import { yearsAgo } from '../testing/family-seed';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import {
  canSeePlayer,
  canSeeTeam,
  loadStatsAccess,
  statsDestinations,
  visibleTeamIds,
} from './stats-access';
import { StatsRepository } from './stats-repository';

const now = new Date();

describe('stats-access — qui voit quoi', () => {
  let db: DatabaseSync;
  let d1: D1Database;

  const sessionOf = (userId: string): SessionData => {
    const roles = db
      .prepare('SELECT role FROM user_roles WHERE user_id = ?')
      .all(userId)
      .map((r) => r['role'] as Role);
    return { userId, email: `${userId}@x.fr`, roles, generation: 0 };
  };
  const accessOf = (userId: string) => loadStatsAccess(d1, sessionOf(userId));

  const user = (
    id: string,
    firstName: string,
    lastName: string,
    birthDate: string,
    roles: Role[],
    opts: { played?: string[]; coached?: string[] } = {},
  ) => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date)
       VALUES (?, ?, 'h', 's', 100, ?, ?, ?)`,
    ).run(id, `${id}@x.fr`, firstName, lastName, birthDate);
    for (const role of roles) {
      db.prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)').run(
        id,
        role,
      );
    }
    for (const t of opts.played ?? []) {
      db.prepare(
        'INSERT INTO user_played_teams (user_id, team_id) VALUES (?, ?)',
      ).run(id, t);
    }
    for (const t of opts.coached ?? []) {
      db.prepare('INSERT INTO user_teams (user_id, team_id) VALUES (?, ?)').run(
        id,
        t,
      );
    }
  };
  const match = (championshipId: string, siteRowId: string, userId: string) =>
    new StatsRepository(d1).insertMatches([
      {
        championshipId,
        siteRowId,
        userId,
        origin: 'auto',
        siteFirstName: 'F',
        siteLastName: 'L',
        birthYear: null,
        globalPlayerId: null,
      },
    ]);

  beforeEach(async () => {
    db = migratedDatabase();
    d1 = asD1(db);
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('cat', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES
        ('t1', 'cat', 'Seniors'), ('t2', 'cat', 'Cadets');
    `);
    const adult = yearsAgo(25);
    user('peio', 'Peio', 'Aguerre', adult, ['joueur'], { played: ['t1'] });
    user('xabi', 'Xabi', 'Etchart', adult, ['joueur'], { played: ['t1'] });
    user('coach1', 'Coach', 'Un', adult, ['coach'], { coached: ['t1'] });
    user('iban', 'Iban', 'Jaureguy', yearsAgo(10), ['joueur'], {
      played: ['t2'],
    });
    user('parent', 'Parent', 'Jaureguy', adult, []);
    db.prepare(
      'INSERT INTO user_parents (user_id, parent_id, created_at) VALUES (?, ?, ?)',
    ).run('iban', 'parent', new Date().toISOString());
    user('admin', 'Admin', 'Bureau', adult, ['bureau-admin']);
    user('leaver', 'Leo', 'Parti', adult, ['joueur'], { played: ['t1'] });
    user('other', 'Otto', 'Autre', adult, ['joueur'], { played: ['t2'] });
    const repo = new StatsRepository(d1);
    for (const [id, team] of [
      ['c1', 't1'],
      ['c2', 't2'],
    ] as const) {
      await repo.insertChampionship({
        id,
        teamId: team,
        eventSlug: `slug-${id}`,
        wbscTeamId: id,
        name: 'R1',
        siteTeamName: 'X',
        season: '2026',
        fedId: null,
        eventId: null,
        level: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      });
    }
    await match('c1', 'r-peio', 'peio');
    await match('c1', 'r-xabi', 'xabi');
    await match('c1', 'r-leaver', 'leaver');
    await match('c2', 'r-iban', 'iban');
    await match('c2', 'r-other', 'other');
    db.prepare("DELETE FROM user_played_teams WHERE user_id = 'leaver'").run();
  });

  it('un joueur voit sa page, celles de ses coéquipiers rapprochés et la page de son équipe', async () => {
    const access = await accessOf('peio');

    expect(await canSeePlayer(d1, access, 'peio', now)).toBe(true);
    expect(await canSeePlayer(d1, access, 'xabi', now)).toBe(true);
    expect(await canSeePlayer(d1, access, 'iban', now)).toBe(false);
    expect(await canSeePlayer(d1, access, 'other', now)).toBe(false);
    expect(canSeeTeam(access, 't1')).toBe(true);
    expect(canSeeTeam(access, 't2')).toBe(false);
  });

  it('un coach voit la page de l’équipe qu’il coache et de ses joueurs rapprochés', async () => {
    const access = await accessOf('coach1');

    expect(canSeeTeam(access, 't1')).toBe(true);
    expect(canSeeTeam(access, 't2')).toBe(false);
    expect(await canSeePlayer(d1, access, 'peio', now)).toBe(true);
    expect(await canSeePlayer(d1, access, 'leaver', now)).toBe(true);
    expect(await canSeePlayer(d1, access, 'other', now)).toBe(false);
  });

  it('un parent voit ce que verrait son enfant (sa page, son équipe, ses coéquipiers)', async () => {
    const access = await accessOf('parent');

    expect(canSeeTeam(access, 't2')).toBe(true);
    expect(canSeeTeam(access, 't1')).toBe(false);
    expect(await canSeePlayer(d1, access, 'iban', now)).toBe(true);
    expect(await canSeePlayer(d1, access, 'other', now)).toBe(true);
    expect(await canSeePlayer(d1, access, 'peio', now)).toBe(false);
  });

  it('un joueur parti garde sa page et reste visible des membres de l’équipe pour les championnats joués', async () => {
    expect(await canSeePlayer(d1, await accessOf('peio'), 'leaver', now)).toBe(
      true,
    );
    expect(
      await canSeePlayer(d1, await accessOf('leaver'), 'leaver', now),
    ).toBe(true);
  });

  it('un ancien coéquipier parti de l’équipe ne voit plus ses coéquipiers', async () => {
    const access = await accessOf('leaver');

    expect(await canSeePlayer(d1, access, 'peio', now)).toBe(false);
    expect(canSeeTeam(access, 't1')).toBe(false);
  });

  it('le bureau non coach ne voit aucune page de stats et n’a aucune destination', async () => {
    const access = await accessOf('admin');

    expect(visibleTeamIds(access).size).toBe(0);
    expect(canSeeTeam(access, 't1')).toBe(false);
    expect(await canSeePlayer(d1, access, 'peio', now)).toBe(false);
    expect(await statsDestinations(d1, sessionOf('admin'), access)).toEqual([]);
  });

  it('ordonne les destinations : soi, enfants joueurs, puis équipes par nom', async () => {
    user('mix', 'Mia', 'Mixte', yearsAgo(30), ['joueur', 'coach'], {
      played: ['t1'],
      coached: ['t2'],
    });
    db.prepare(
      'INSERT INTO user_parents (user_id, parent_id, created_at) VALUES (?, ?, ?)',
    ).run('iban', 'mix', new Date().toISOString());
    const access = await accessOf('mix');

    expect(visibleTeamIds(access)).toEqual(new Set(['t1', 't2']));
    expect(await statsDestinations(d1, sessionOf('mix'), access)).toEqual([
      { kind: 'self', id: 'mix', label: 'Mia Mixte' },
      { kind: 'child', id: 'iban', label: 'Iban Jaureguy' },
      { kind: 'team', id: 't2', label: 'Cadets' },
      { kind: 'team', id: 't1', label: 'Seniors' },
    ]);
  });

  it('un compte sans rôle joueur n’a pas de destination « soi »', async () => {
    const dest = await statsDestinations(
      d1,
      sessionOf('coach1'),
      await accessOf('coach1'),
    );

    expect(dest).toEqual([{ kind: 'team', id: 't1', label: 'Seniors' }]);
  });

  it('ne liste que les équipes qui suivent un championnat, et soi ou un enfant seulement rapproché ou d’une équipe qui en suit un', async () => {
    db.exec(
      "INSERT INTO teams (id, category_id, name) VALUES ('t3', 'cat', 'Minimes')",
    );
    const adult = yearsAgo(25);
    user('newbie', 'Nao', 'Neuf', adult, ['joueur'], { played: ['t3'] });
    user('coach3', 'Coach', 'Trois', adult, ['coach'], {
      coached: ['t1', 't3'],
    });
    user('kid', 'Kim', 'Petit', yearsAgo(9), ['joueur'], { played: ['t3'] });
    user('dad', 'Dan', 'Petit', adult, []);
    db.prepare(
      'INSERT INTO user_parents (user_id, parent_id, created_at) VALUES (?, ?, ?)',
    ).run('kid', 'dad', new Date().toISOString());

    const destinationsOf = async (id: string) =>
      statsDestinations(d1, sessionOf(id), await accessOf(id));

    expect(await destinationsOf('newbie')).toEqual([]);
    expect(await destinationsOf('dad')).toEqual([]);
    expect(await destinationsOf('coach3')).toEqual([
      { kind: 'team', id: 't1', label: 'Seniors' },
    ]);
    expect(await destinationsOf('leaver')).toEqual([
      { kind: 'self', id: 'leaver', label: 'Leo Parti' },
    ]);
  });

  it('visibleTeamIds réunit équipes jouées, coachées et celles des enfants', async () => {
    const access: CallerAccess = await accessOf('parent');

    expect(visibleTeamIds(access)).toEqual(new Set(['t2']));
  });
});
