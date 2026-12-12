import type { Role } from '@pumas/shared-contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { yearsAgo } from '../testing/family-seed';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { loadStatsAccess } from './stats-access';
import { eventStatsKey } from './stats-reader';
import { loadTeamStats } from './team-page';
import { fakeWbsc } from './testing/fake-wbsc';
import {
  BASEBALL,
  followFixture,
  linkFixtureRow,
  routeOf,
  siteRoutes,
} from './testing/stats-site';
import { eventStatsUrl } from './wbsc-client';

const NOW = new Date('2026-07-10T10:00:00.000Z');
const LATER = new Date('2026-07-10T12:00:00.000Z');
const TEAM = { id: 't1', name: 'Seniors' };

describe('page équipe (loadTeamStats)', () => {
  let h: SqliteHarness;
  let fake: ReturnType<typeof fakeWbsc>;

  const accessOf = (userId: string) => {
    const roles = h.db
      .prepare('SELECT role FROM user_roles WHERE user_id = ?')
      .all(userId)
      .map((r) => r['role'] as Role);
    return loadStatsAccess(h.env.DB, {
      userId,
      email: `${userId}@x.fr`,
      roles,
      generation: 0,
    });
  };
  const snapshotRow = (key: string) =>
    h.db
      .prepare('SELECT payload, fetched_at FROM stats_snapshots WHERE key = ?')
      .get(key) as { payload: string | null; fetched_at: string };

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'Seniors');
    h.seed.team('t2', 'Cadets');
    h.seed.account({
      id: 'eloi',
      firstName: 'Éloi',
      lastName: 'Bordes-Arrieta',
      birthDate: '1996-04-02',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'enzo',
      firstName: 'Enzo',
      lastName: 'Lacaze-Soubiron',
      birthDate: '1980-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'malo',
      firstName: 'Malo',
      lastName: 'Sarrailh-Cazaux',
      birthDate: yearsAgo(15),
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.link('malo', 'eloi');
    h.seed.account({ id: 'coach', roles: ['coach'], coached: ['t1'] });
    await followFixture(h.env.DB, 'c1', 't1', BASEBALL);
    await linkFixtureRow(h.env.DB, 'c1', '309671', 'eloi');
    await linkFixtureRow(h.env.DB, 'c1', '376624', 'enzo');
    await linkFixtureRow(h.env.DB, 'c1', '310132', 'malo');
    fake = fakeWbsc(siteRoutes(BASEBALL));
  });
  afterEach(() => fake.restore());

  it('la page équipe ne liste que les comptes rapprochés, triés par nom, avec la marque Vous ou Enfant', async () => {
    const dto = await loadTeamStats(
      h.env.DB,
      await accessOf('eloi'),
      TEAM,
      undefined,
      NOW,
    );

    expect(dto.state).toBe('ok');
    expect(dto.team).toEqual(TEAM);
    expect(dto.championships).toEqual([
      { id: 'c1', name: BASEBALL.name, season: '2026' },
    ]);
    expect(dto.championshipId).toBe('c1');
    expect(dto.dataAsOf).toBeNull();
    const batting = dto.players.batting;
    expect(batting?.columns[0]).toMatchObject({ key: 'g', label: 'G' });
    expect(batting?.totals).toBeNull();
    expect(
      batting?.rows.map((r) => [r.userId, r.firstName, r.lastName, r.mark]),
    ).toEqual([
      ['eloi', 'Éloi', 'Bordes-Arrieta', 'self'],
      ['enzo', 'Enzo', 'Lacaze-Soubiron', null],
      ['malo', 'Malo', 'Sarrailh-Cazaux', 'child'],
    ]);
    expect(batting?.rows[0].values.slice(0, 4)).toEqual([
      '25',
      '25',
      '71',
      '40',
    ]);
    expect(batting?.rows[0].values[10]).toBe('.268');
    // Only Éloi pitched among the linked rows.
    expect(dto.players.pitching?.rows.map((r) => r.userId)).toEqual(['eloi']);

    const coachView = await loadTeamStats(
      h.env.DB,
      await accessOf('coach'),
      TEAM,
      undefined,
      NOW,
    );
    expect(coachView.players.batting?.rows.map((r) => r.mark)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('la copie d’un championnat ne garde jamais les joueurs des autres clubs', async () => {
    await loadTeamStats(h.env.DB, await accessOf('eloi'), TEAM, undefined, NOW);

    const payload = JSON.parse(snapshotRow(eventStatsKey('c1')).payload ?? '');
    for (const family of ['batting', 'pitching', 'fielding']) {
      const rows = payload.players[family].rows as { wbscTeamId: string }[];
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.wbscTeamId === '42023')).toBe(true);
      expect(payload.teams[family].rows).toHaveLength(6);
    }
    expect(payload.players.batting.rows).toHaveLength(20);
    expect(payload.players.pitching.rows).toHaveLength(8);
    expect(JSON.stringify(payload)).not.toContain('NOGARO');
  });

  it('le bloc Équipes porte toutes les équipes dans l’ordre du site, la nôtre repérée, sans nom de joueur', async () => {
    const dto = await loadTeamStats(
      h.env.DB,
      await accessOf('eloi'),
      TEAM,
      undefined,
      NOW,
    );

    const teams = dto.teams.batting;
    expect(teams?.rows.map((r) => [r.name, r.ours])).toEqual([
      ['Blue Jays De Saint-aubin', false],
      ['Indians De Bon-encontre', false],
      ["Lynx D'angoulême", false],
      ['Nitios Baseball Club Agenais', false],
      ['Panthères De Pessac', false],
      ['Pumas De Pau', true],
    ]);
    expect(Object.keys(teams?.rows[0] ?? {}).sort()).toEqual([
      'name',
      'ours',
      'values',
    ]);
    expect(teams?.rows[5].values.slice(0, 3)).toEqual(['25', '611', '226']);
    expect(dto.teams.pitching?.rows[5].values[2]).toBe('6.01');
    expect(dto.teams.fielding?.rows).toHaveLength(6);
  });

  it('équipe sans championnat suivi : state no-championship', async () => {
    const dto = await loadTeamStats(
      h.env.DB,
      await accessOf('coach'),
      { id: 't2', name: 'Cadets' },
      undefined,
      NOW,
    );

    expect(dto).toEqual({
      state: 'no-championship',
      team: { id: 't2', name: 'Cadets' },
      championships: [],
      championshipId: null,
      players: {},
      teams: {},
      dataAsOf: null,
    });
    expect(fake.calls).toHaveLength(0);
  });

  it('une réponse du site au format inattendu sert la copie avec sa date, sinon « unavailable », jamais une 500', async () => {
    const access = await accessOf('eloi');
    await loadTeamStats(h.env.DB, access, TEAM, undefined, NOW);
    fake.restore();
    fake = fakeWbsc({
      ...siteRoutes(BASEBALL),
      [routeOf(eventStatsUrl(BASEBALL.eventSlug, 'teams', 'pitching'))]:
        '<html>oops</html>',
    });

    const stale = await loadTeamStats(h.env.DB, access, TEAM, 'c1', LATER);
    expect(stale.state).toBe('ok');
    expect(stale.dataAsOf).toBe(NOW.toISOString());
    expect(stale.players.batting?.rows).toHaveLength(3);

    h.db.prepare('DELETE FROM stats_snapshots').run();
    const none = await loadTeamStats(h.env.DB, access, TEAM, 'c1', LATER);
    expect(none).toMatchObject({
      state: 'unavailable',
      championshipId: 'c1',
      players: {},
      teams: {},
      dataAsOf: null,
    });
    expect(snapshotRow(eventStatsKey('c1')).payload).toBeNull();
  });

  it('ignore un championnat demandé qui n’est pas celui de l’équipe', async () => {
    await followFixture(h.env.DB, 'c-old', 't1', BASEBALL, {
      season: '2025',
      eventSlug: '2025-ancien-championnat',
    });
    await followFixture(h.env.DB, 'c-other', 't2', BASEBALL);
    const access = await accessOf('eloi');

    const dto = await loadTeamStats(h.env.DB, access, TEAM, 'c-other', NOW);
    expect(dto.championshipId).toBe('c1');
    expect(dto.championships.map((c) => c.id)).toEqual(['c1', 'c-old']);
  });
});
