import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UserRepository, type UserRecord } from '../auth/users';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { loadPlayerStats } from './player-page';
import { profileKey } from './stats-reader';
import { StatsRepository } from './stats-repository';
import { fakeWbsc, fixture } from './testing/fake-wbsc';
import {
  BASEBALL,
  SOFTBALL,
  followFixture,
  linkFixtureRow,
  routeOf,
  siteRoutes,
} from './testing/stats-site';
import { careerUrl, gameLogsUrl } from './wbsc-client';

const NOW = new Date('2026-07-10T10:00:00.000Z');
const LATER = new Date('2026-07-10T12:00:00.000Z');

describe('page joueur (loadPlayerStats)', () => {
  let h: SqliteHarness;
  let fake: ReturnType<typeof fakeWbsc>;

  const userOf = async (id: string): Promise<UserRecord> => {
    const user = await new UserRepository(h.env.DB).findById(id);
    if (!user) throw new Error(id);
    return user;
  };
  const restub = (routes: Record<string, string>) => {
    fake.restore();
    fake = fakeWbsc(routes);
  };
  const paths = () => fake.calls.map((u) => u.pathname + u.search);

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'Seniors');
    h.seed.team('t2', 'Féminines');
    h.seed.account({
      id: 'eloi',
      firstName: 'Éloi',
      lastName: 'Bordes-Arrieta',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'agathe',
      firstName: 'Agathe',
      lastName: 'Larrieu',
      roles: ['joueur'],
      played: ['t2'],
    });
    await followFixture(h.env.DB, 'c1', 't1', BASEBALL);
    await followFixture(h.env.DB, 'c2', 't2', SOFTBALL);
    await linkFixtureRow(h.env.DB, 'c1', BASEBALL.siteRowId, 'eloi');
    await linkFixtureRow(h.env.DB, 'c2', SOFTBALL.siteRowId, 'agathe');
    fake = fakeWbsc({ ...siteRoutes(BASEBALL), ...siteRoutes(SOFTBALL) });
  });
  afterEach(() => fake.restore());

  it('page joueur : saison la plus récente, historique décroissant avec totaux, match par match du championnat choisi', async () => {
    const dto = await loadPlayerStats(
      h.env.DB,
      await userOf('agathe'),
      {},
      NOW,
    );

    expect(dto.state).toBe('ok');
    expect(dto.player).toEqual({
      id: 'agathe',
      firstName: 'Agathe',
      lastName: 'Larrieu',
    });
    expect(dto.federationUrl).toBe(
      'https://www.wbsc.org/en/player/larrieu-agathe-527394/history',
    );
    expect(dto.levels).toEqual([
      {
        key: 'FRA-CHALLENGE-FR-SB-F',
        label: 'Challenge de France Féminin de Softball',
      },
      { key: 'FRA-CHAMP-LIGUE', label: 'Ligue Régionale' },
    ]);
    expect(dto.level).toBe('FRA-CHAMP-LIGUE');
    expect(dto.season).toBe('2026');
    expect(dto.championships).toEqual([
      { id: 'c2', name: SOFTBALL.name, season: '2026' },
    ]);
    expect(dto.championshipId).toBe('c2');
    expect(dto.dataAsOf).toBeNull();

    const season = dto.currentSeason.batting;
    expect(season?.totals).toBeNull();
    expect(season?.rows).toHaveLength(1);
    expect(season?.rows[0].season).toBe('2026');
    expect(season?.rows[0].club).toBe('PAU');
    expect(season?.rows[0].values.slice(0, 4)).toEqual(['-', '6', '4', '35']);
    expect(Object.keys(dto.currentSeason).sort()).toEqual([
      'batting',
      'fielding',
      'pitching',
    ]);

    expect(dto.career.batting?.rows.map((r) => r.season)).toEqual([
      '2026',
      '2023',
    ]);
    expect(dto.career.batting?.totals?.slice(0, 4)).toEqual([
      '-',
      '8',
      '2',
      '21',
    ]);
    expect(dto.career.pitching?.totals?.[3]).toBe('71.40');

    const games = dto.games.batting;
    expect(games?.rows).toHaveLength(10);
    expect(games?.rows[0]).toMatchObject({
      date: '2026-03-19',
      matchup: 'PAU@FOR',
      gameSheetUrl: expect.stringContaining('/box-score/991377'),
    });
    const dates = games?.rows.map((r) => r.date) ?? [];
    expect(dates).toEqual([...dates].sort());
  });

  it('page joueur : lit l’historique du niveau choisi parmi ceux du joueur', async () => {
    const other = careerUrl(
      SOFTBALL.globalPlayerId,
      SOFTBALL.fedId,
      'FRA-CHALLENGE-FR-SB-F',
    );
    restub({
      ...siteRoutes(SOFTBALL),
      [routeOf(other)]: fixture('career-baseball-no-pitching.json'),
    });

    const dto = await loadPlayerStats(
      h.env.DB,
      await userOf('agathe'),
      { level: 'FRA-CHALLENGE-FR-SB-F' },
      NOW,
    );

    expect(dto.level).toBe('FRA-CHALLENGE-FR-SB-F');
    expect(paths()).toContain(routeOf(other));
    expect(dto.career.pitching).toBeUndefined();
    expect(dto.currentSeason.pitching).toBeUndefined();
    expect(dto.currentSeason.batting?.rows[0].values.slice(0, 3)).toEqual([
      '-',
      '16',
      '8',
    ]);
  });

  it('page joueur sans rapprochement : state no-stats', async () => {
    h.seed.account({
      id: 'zed',
      firstName: 'Zed',
      lastName: 'Inconnu',
      roles: ['joueur'],
      played: ['t1'],
    });

    const dto = await loadPlayerStats(h.env.DB, await userOf('zed'), {}, NOW);

    expect(dto).toEqual({
      state: 'no-stats',
      player: { id: 'zed', firstName: 'Zed', lastName: 'Inconnu' },
      federationUrl: null,
      levels: [],
      level: null,
      season: null,
      currentSeason: {},
      career: {},
      championships: [],
      championshipId: null,
      games: {},
      dataAsOf: null,
    });
    // One roster read of his team's most recent championship, nothing else.
    expect(paths()).toEqual([
      `/fr/events/${BASEBALL.eventSlug}/teams/${BASEBALL.wbscTeamId}`,
    ]);
  });

  it('page joueur : le rapprochement automatique de son équipe lui ouvre ses stats', async () => {
    h.seed.account({
      id: 'hugo',
      firstName: 'Hugo',
      lastName: 'Arribas-Lopez',
      birthDate: '1983-05-05',
      roles: ['joueur'],
      played: ['t1'],
    });

    const dto = await loadPlayerStats(h.env.DB, await userOf('hugo'), {}, NOW);

    expect(dto.championshipId).toBe('c1');
    expect(
      await new StatsRepository(h.env.DB).findMatch('c1', '314672'),
    ).toMatchObject({ userId: 'hugo' });
  });

  it('page joueur : lit l’identifiant global une seule fois puis le retient', async () => {
    const eloi = await userOf('eloi');
    const playerPage = `/fr/events/${BASEBALL.eventSlug}/teams/42023/players/309671`;

    const first = await loadPlayerStats(h.env.DB, eloi, {}, NOW);
    expect(first.state).toBe('ok');
    expect(paths().filter((p) => p === playerPage)).toHaveLength(1);
    // He already has a link in his team's championship: no roster read.
    expect(paths()).toHaveLength(3);
    expect(
      h.db
        .prepare(
          "SELECT global_player_id FROM site_player_matches WHERE user_id = 'eloi'",
        )
        .get(),
    ).toEqual({ global_player_id: '4318207' });
    expect(
      h.db
        .prepare(
          "SELECT fed_id, event_id, level FROM followed_championships WHERE id = 'c1'",
        )
        .get(),
    ).toEqual({ fed_id: '14', event_id: '3499', level: 'FRA-CHAMP-LIGUE' });

    fake.calls.length = 0;
    const second = await loadPlayerStats(h.env.DB, eloi, {}, LATER);
    expect(second.state).toBe('ok');
    expect(second.levels).toEqual(first.levels);
    expect(second.federationUrl).toBe(first.federationUrl);
    expect(paths()).not.toContain(playerPage);
    expect(paths()).toContain(
      routeOf(careerUrl('4318207', '14', 'FRA-CHAMP-LIGUE')),
    );
  });

  it('page joueur : suit l’identifiant global du championnat suivi le plus récent', async () => {
    const repo = new StatsRepository(h.env.DB);
    await followFixture(h.env.DB, 'c-old', 't1', BASEBALL, {
      season: '2025',
      eventSlug: '2025-ancien-championnat',
    });
    await repo.setSiteIds('c-old', {
      fedId: '14',
      eventId: '2000',
      level: 'FRA-CHAMP-LIGUE',
    });
    await linkFixtureRow(h.env.DB, 'c-old', '300001', 'eloi', '999');
    await repo.saveSnapshot(
      profileKey('c-old', '300001'),
      { championshipId: 'c-old', userId: 'eloi' },
      JSON.stringify({
        globalPlayerId: '999',
        fedId: '14',
        eventId: '2000',
        level: 'FRA-CHAMP-LIGUE',
        levels: [],
        federationUrl: null,
      }),
      NOW.toISOString(),
    );
    const oldGames = gameLogsUrl('999', '14', '2000');
    restub({
      ...siteRoutes(BASEBALL),
      [routeOf(oldGames)]: fixture('game-logs-softball.json'),
    });
    const eloi = await userOf('eloi');

    const latest = await loadPlayerStats(h.env.DB, eloi, {}, NOW);
    expect(latest.championships.map((c) => c.id)).toEqual(['c1', 'c-old']);
    expect(latest.championshipId).toBe('c1');
    expect(paths().some((p) => p.includes('pId=999'))).toBe(false);
    expect(latest.games.batting?.rows[0].matchup).toBe('BEN@PAU');

    fake.calls.length = 0;
    const old = await loadPlayerStats(
      h.env.DB,
      eloi,
      { championshipId: 'c-old' },
      NOW,
    );
    expect(old.state).toBe('ok');
    expect(old.championshipId).toBe('c-old');
    expect(old.games.batting?.rows[0].matchup).toBe('PAU@FOR');
    expect(old.career).toEqual(latest.career);
    expect(paths()).toEqual([routeOf(oldGames)]);
  });

  it('page joueur : ignore un championnat ou un niveau qui n’est pas le sien', async () => {
    const dto = await loadPlayerStats(
      h.env.DB,
      await userOf('eloi'),
      { championshipId: 'c2', level: 'NOPE' },
      NOW,
    );

    expect(dto.championshipId).toBe('c1');
    expect(dto.level).toBe('FRA-CHAMP-LIGUE');
    expect(paths().some((p) => p.includes(SOFTBALL.eventSlug))).toBe(false);
  });

  it('page joueur : site injoignable sans copie, « unavailable » ; avec copie, les chiffres datés', async () => {
    const eloi = await userOf('eloi');
    const games = routeOf(
      gameLogsUrl(BASEBALL.globalPlayerId, BASEBALL.fedId, BASEBALL.eventId),
    );
    const routes = siteRoutes(BASEBALL);
    const withoutGames = Object.fromEntries(
      Object.entries(routes).filter(([k]) => k !== games),
    );
    restub(withoutGames);

    const none = await loadPlayerStats(h.env.DB, eloi, {}, NOW);
    expect(none).toMatchObject({
      state: 'unavailable',
      championshipId: 'c1',
      season: null,
      currentSeason: {},
      career: {},
      games: {},
      dataAsOf: null,
    });

    h.db.prepare('DELETE FROM stats_snapshots WHERE key LIKE ?').run('games:%');
    restub(routes);
    await loadPlayerStats(h.env.DB, eloi, {}, NOW);
    restub({});
    const stale = await loadPlayerStats(h.env.DB, eloi, {}, LATER);
    expect(stale.state).toBe('ok');
    expect(stale.dataAsOf).toBe(NOW.toISOString());
    expect(stale.games.batting?.rows).toHaveLength(26);
  });
});
