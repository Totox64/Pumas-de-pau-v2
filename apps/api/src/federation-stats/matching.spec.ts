import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeamPlayerAccount } from '../referentiel/team-roster';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import {
  autoMatches,
  linkRow,
  loadMatching,
  loadRoster,
  unlinkRow,
  type MatchingContext,
} from './matching';
import { careerKey, gameLogsKey, profileKey, rosterKey } from './stats-reader';
import {
  StatsRepository,
  type FollowedChampionshipRecord,
  type MatchRecord,
} from './stats-repository';
import { fakeWbsc, fixture } from './testing/fake-wbsc';
import type { SiteRosterRow } from './wbsc-parsers';

const row = (
  siteRowId: string,
  lastName: string,
  firstName: string,
  birthYear: number | null,
): SiteRosterRow => ({ siteRowId, firstName, lastName, birthYear });
const account = (
  id: string,
  firstName: string,
  lastName: string,
  birthDate: string,
): TeamPlayerAccount => ({ id, firstName, lastName, birthDate });
const context = (over: Partial<MatchingContext> = {}): MatchingContext => ({
  championshipId: 'c1',
  roster: [],
  players: [],
  matches: [],
  rejections: [],
  spellings: [],
  ...over,
});
const linked = (
  r: SiteRosterRow,
  userId: string,
  origin: 'auto' | 'manual' = 'auto',
): MatchRecord => ({
  championshipId: 'c1',
  siteRowId: r.siteRowId,
  userId,
  origin,
  siteFirstName: r.firstName,
  siteLastName: r.lastName,
  birthYear: r.birthYear,
  globalPlayerId: null,
});

// Rows of fixtures/team-baseball.html (see fixtures/README.md).
const ELOI_ROW = row('309671', 'BORDES-ARRIETA', 'Éloi', 1996);
const ENZO_ROW = row('376624', 'LACAZE--SOUBIRON', 'Enzo', 2009);
const MALO_ROW = row('310132', 'SARRAILH CAZAUX', 'Malo', 2010);
const LUCAS_ROW = row('337582', 'CAMPAGNE', 'Lucas', 2000);
const ELOI = account('eloi', 'Éloi', 'Bordes-Arrieta', '1996-05-03');
const ENZO = account('enzo', 'Enzo', 'Lacaze-Soubiron', '2009-02-11');
const MALO = account('malo', 'Malo', 'Sarrailh-Cazaux', '2010-09-30');

describe('autoMatches — rapprochement automatique', () => {
  it('rapproche nom, prénom et année identiques à la casse, aux accents, tirets et espaces près', () => {
    const shouted = row('1', 'Bordes Arrieta', 'ELOI', 2001);
    const eloi2001 = account('e', 'Éloi', 'Bordes-Arrieta', '2001-05-03');

    expect(
      autoMatches(
        context({
          roster: [shouted, ENZO_ROW, LUCAS_ROW, MALO_ROW],
          players: [MALO, eloi2001, ENZO],
        }),
      ),
    ).toEqual([
      linked(shouted, 'e'),
      linked(ENZO_ROW, 'enzo'),
      linked(MALO_ROW, 'malo'),
    ]);
  });

  it('ne rapproche pas une année différente ni une année inconnue', () => {
    expect(
      autoMatches(
        context({
          roster: [
            row('309671', 'BORDES-ARRIETA', 'Éloi', 1997),
            row('376624', 'LACAZE--SOUBIRON', 'Enzo', null),
          ],
          players: [ELOI, ENZO],
        }),
      ),
    ).toEqual([]);
  });

  it('ne rapproche pas deux homonymes de l’effectif, ni deux lignes du site de même écriture', () => {
    const twin = account('eloi-2', 'Eloi', 'BORDES ARRIETA', '1996-11-20');
    const sameSpelling = row('999001', 'Lacaze-Soubiron', 'enzo', 2009);

    expect(
      autoMatches(
        context({
          roster: [ELOI_ROW, ENZO_ROW, sameSpelling, MALO_ROW],
          players: [ELOI, twin, ENZO, MALO],
        }),
      ),
    ).toEqual([linked(MALO_ROW, 'malo')]);
  });

  it('ne repropose pas un couple ligne-compte défait', () => {
    expect(
      autoMatches(
        context({
          roster: [ELOI_ROW, ENZO_ROW],
          players: [ELOI, ENZO],
          rejections: [{ siteRowId: ELOI_ROW.siteRowId, userId: 'eloi' }],
        }),
      ),
    ).toEqual([linked(ENZO_ROW, 'enzo')]);
  });

  it('ne rapproche qu’un compte qui porte joueur sur cette équipe à ce moment', () => {
    expect(
      autoMatches(context({ roster: [ELOI_ROW, ENZO_ROW], players: [ENZO] })),
    ).toEqual([linked(ENZO_ROW, 'enzo')]);
  });

  it('ne touche ni aux lignes ni aux comptes déjà rapprochés dans ce championnat', () => {
    expect(
      autoMatches(
        context({
          roster: [ELOI_ROW, ENZO_ROW, MALO_ROW],
          players: [ELOI, ENZO, MALO],
          matches: [linked(ELOI_ROW, 'eloi'), linked(LUCAS_ROW, 'enzo')],
        }),
      ),
    ).toEqual([linked(MALO_ROW, 'malo')]);
  });

  it('retrouve par l’écriture retenue un compte relié à la main dans un championnat précédent', () => {
    const unknownYear = row('400001', 'CAMPAGNE', 'Lucas', null);
    const lucas = account('lucas', 'Luc', 'Campagne', '2000-04-04');

    expect(
      autoMatches(
        context({
          roster: [ELOI_ROW, unknownYear, MALO_ROW],
          players: [MALO, lucas, ELOI],
          spellings: [
            { nameKey: 'bordesarrieta|eloi', birthYear: 1996, userId: 'eloi' },
            { nameKey: 'campagne|lucas', birthYear: 0, userId: 'lucas' },
          ],
        }),
      ),
    ).toEqual([
      linked(ELOI_ROW, 'eloi', 'manual'),
      linked(unknownYear, 'lucas', 'manual'),
      linked(MALO_ROW, 'malo'),
    ]);
  });

  it('n’applique pas l’écriture retenue d’un compte qui ne joue plus dans l’équipe', () => {
    expect(
      autoMatches(
        context({
          roster: [ELOI_ROW, MALO_ROW],
          players: [MALO],
          spellings: [
            { nameKey: 'bordesarrieta|eloi', birthYear: 1996, userId: 'eloi' },
          ],
        }),
      ),
    ).toEqual([linked(MALO_ROW, 'malo')]);
  });

  it('écarte l’écriture retenue quand son compte est déjà pris ou refusé pour cette ligne', () => {
    const taken = account('taken', 'Paul', 'Martin', '1990-01-01');
    const refused = account('refused', 'Jean', 'Durand', '1991-01-01');

    expect(
      autoMatches(
        context({
          roster: [ELOI_ROW, ENZO_ROW],
          players: [ELOI, ENZO, taken, refused],
          matches: [linked(LUCAS_ROW, 'taken')],
          rejections: [{ siteRowId: ENZO_ROW.siteRowId, userId: 'refused' }],
          spellings: [
            { nameKey: 'bordesarrieta|eloi', birthYear: 1996, userId: 'taken' },
            {
              nameKey: 'lacazesoubiron|enzo',
              birthYear: 2009,
              userId: 'refused',
            },
          ],
        }),
      ),
    ).toEqual([linked(ELOI_ROW, 'eloi'), linked(ENZO_ROW, 'enzo')]);
  });

  it('n’applique pas l’écriture retenue à deux lignes de même écriture, ni ne rapproche par élimination', () => {
    const twinRow = row('999002', 'Bordes-Arrieta', 'Eloi', 1996);
    const twin = account('eloi-2', 'Éloi', 'Bordes-Arrieta', '1996-11-20');

    expect(
      autoMatches(
        context({
          roster: [twinRow, ELOI_ROW],
          players: [ELOI, twin],
          spellings: [
            { nameKey: 'bordesarrieta|eloi', birthYear: 1996, userId: 'eloi' },
          ],
        }),
      ),
    ).toEqual([]);
  });
});

const SLUG = '2026-nouvelle-aquitaine-championnat-r1-baseball';
const TEAM_PAGE = `/fr/events/${SLUG}/teams/42023`;
const T0 = new Date('2026-12-11T10:00:00.000Z');
const later = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const CHAMPIONSHIP: FollowedChampionshipRecord = {
  id: 'c1',
  teamId: 't1',
  eventSlug: SLUG,
  wbscTeamId: '42023',
  name: 'Nouvelle-Aquitaine Championnat R1 Baseball 2026',
  siteTeamName: 'Pumas de Pau',
  season: '2026',
  fedId: null,
  eventId: null,
  level: null,
  createdAt: '2026-12-01T10:00:00.000Z',
};

describe('rapprochement sur l’effectif du site (SQLite réel)', () => {
  let db: DatabaseSync;
  let repo: StatsRepository;
  let site: ReturnType<typeof fakeWbsc>;

  const players = (...ids: string[]) =>
    db.exec(
      ids
        .map(
          (
            id,
          ) => `INSERT INTO user_roles (user_id, role) VALUES ('${id}', 'joueur');
            INSERT INTO user_played_teams (user_id, team_id) VALUES ('${id}', 't1');`,
        )
        .join('\n'),
    );
  const matchedRows = async () =>
    (await repo.matchesOf('c1')).map((m) => [m.siteRowId, m.userId, m.origin]);

  beforeEach(async () => {
    db = migratedDatabase('0024_player_stats.sql');
    repo = new StatsRepository(asD1(db));
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('cat', 'Seniors');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'cat', 'Seniors baseball');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('eloi', 'eloi@x.fr', 'h', 's', 100, 'Éloi', 'Bordes-Arrieta', '1996-05-03'),
        ('enzo', 'enzo@x.fr', 'h', 's', 100, 'Enzo', 'Lacaze-Soubiron', '2009-02-11'),
        ('malo', 'malo@x.fr', 'h', 's', 100, 'Malo', 'Sarrailh-Cazaux', '2010-09-30'),
        ('paul', 'paul@x.fr', 'h', 's', 100, 'Paul', 'Martin', '1990-01-01'),
        ('coach', 'coach@x.fr', 'h', 's', 100, 'Lucas', 'Campagne', '2000-04-04');
      INSERT INTO user_roles (user_id, role) VALUES ('coach', 'coach');
      INSERT INTO user_teams (user_id, team_id) VALUES ('coach', 't1');
    `);
    players('eloi', 'enzo', 'malo', 'paul');
    await repo.insertChampionship(CHAMPIONSHIP);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    site = fakeWbsc({ [TEAM_PAGE]: fixture('team-baseball.html') });
  });
  afterEach(() => {
    site.restore();
    vi.restoreAllMocks();
  });

  it('lit l’effectif du site et rapproche les comptes de l’équipe', async () => {
    const served = await loadRoster(asD1(db), CHAMPIONSHIP, T0);

    expect(served?.value.roster).toHaveLength(23);
    expect(served?.fetchedAt).toBe(T0.toISOString());
    expect(site.calls.map((u) => u.pathname)).toEqual([TEAM_PAGE]);
    expect(await matchedRows()).toEqual([
      ['309671', 'eloi', 'auto'],
      ['310132', 'malo', 'auto'],
      ['376624', 'enzo', 'auto'],
    ]);
    expect((await repo.matchesOf('c1'))[0]).toEqual({
      championshipId: 'c1',
      siteRowId: '309671',
      userId: 'eloi',
      origin: 'auto',
      siteFirstName: 'Éloi',
      siteLastName: 'BORDES-ARRIETA',
      birthYear: 1996,
      globalPlayerId: null,
    });

    // Within the hour the copy is served and the pass runs again, idle.
    expect((await loadRoster(asD1(db), CHAMPIONSHIP, later(30)))?.stale).toBe(
      false,
    );
    expect(site.calls).toHaveLength(1);
    expect(await matchedRows()).toHaveLength(3);
  });

  it('un lien établi tient quand le joueur quitte l’équipe', async () => {
    await loadRoster(asD1(db), CHAMPIONSHIP, T0);
    db.exec(`DELETE FROM user_played_teams WHERE user_id = 'eloi'`);

    await loadRoster(asD1(db), CHAMPIONSHIP, later(120));
    const matching = await loadMatching(
      asD1(db),
      CHAMPIONSHIP,
      [CHAMPIONSHIP],
      later(120),
    );

    expect(site.calls).toHaveLength(2);
    expect(await matchedRows()).toContainEqual(['309671', 'eloi', 'auto']);
    expect(matching?.matched.map((m) => m.userId)).toContain('eloi');
    expect(matching?.unmatchedPlayers.map((p) => p.userId)).toEqual(['paul']);
  });

  it('loadMatching sépare lignes et joueurs sans rapprochement, et rapprochés triés par nom', async () => {
    const older = {
      ...CHAMPIONSHIP,
      id: 'c0',
      season: '2025',
      name: 'R1 2025',
    };

    const matching = await loadMatching(
      asD1(db),
      CHAMPIONSHIP,
      [CHAMPIONSHIP, older],
      T0,
    );

    expect(matching?.championships).toEqual([
      { id: 'c1', name: CHAMPIONSHIP.name, season: '2026' },
      { id: 'c0', name: 'R1 2025', season: '2025' },
    ]);
    expect(matching?.championshipId).toBe('c1');
    expect(matching?.unmatchedRows).toHaveLength(20);
    expect(matching?.unmatchedRows.slice(0, 2)).toEqual([
      {
        siteRowId: '314672',
        firstName: 'Hugo',
        lastName: 'ARRIBAS-LOPEZ',
        birthYear: 1991,
      },
      {
        siteRowId: '337582',
        firstName: 'Lucas',
        lastName: 'CAMPAGNE',
        birthYear: 2000,
      },
    ]);
    expect(matching?.unmatchedPlayers).toEqual([
      { userId: 'paul', firstName: 'Paul', lastName: 'Martin' },
    ]);
    expect(matching?.matched).toEqual([
      {
        siteRowId: '309671',
        firstName: 'Éloi',
        lastName: 'BORDES-ARRIETA',
        birthYear: 1996,
        userId: 'eloi',
        userFirstName: 'Éloi',
        userLastName: 'Bordes-Arrieta',
        origin: 'auto',
      },
      expect.objectContaining({ siteRowId: '376624', userId: 'enzo' }),
      expect.objectContaining({ siteRowId: '310132', userId: 'malo' }),
    ]);
  });

  it('relier puis défaire : la ligne revient sans compte, le refus, l’écriture et les copies sont tenus à jour', async () => {
    expect(await linkRow(asD1(db), CHAMPIONSHIP, '337582', 'paul', T0)).toBe(
      'ok',
    );
    expect(await matchedRows()).toContainEqual(['337582', 'paul', 'manual']);
    expect(await repo.spellingsOf('t1')).toEqual([
      { nameKey: 'campagne|lucas', birthYear: 2000, userId: 'paul' },
    ]);

    const owner = { championshipId: 'c1' };
    const at = T0.toISOString();
    await repo.saveSnapshot(gameLogsKey('paul', 'c1'), owner, '{}', at);
    await repo.saveSnapshot(profileKey('c1', '337582'), owner, '{}', at);
    await repo.saveSnapshot(gameLogsKey('eloi', 'c1'), owner, '{}', at);
    await repo.setGlobalPlayerId('c1', '337582', 'g_7');
    const paul = { userId: 'paul' };
    await repo.saveSnapshot(careerKey('paul', 'g_7', 'R1'), paul, '{}', at);
    await repo.saveSnapshot(careerKey('paul', 'g_7', 'N2'), paul, '{}', at);
    // `_` is no wildcard: the copy of another global id is kept.
    await repo.saveSnapshot(careerKey('paul', 'gx7', 'R1'), paul, '{}', at);
    await repo.saveSnapshot(careerKey('eloi', 'g_7', 'R1'), paul, '{}', at);

    expect(await unlinkRow(asD1(db), CHAMPIONSHIP, '337582')).toBe(true);
    expect(await matchedRows()).not.toContainEqual(
      expect.arrayContaining(['337582']),
    );
    expect(await repo.rejectionsOf('c1')).toEqual([
      { siteRowId: '337582', userId: 'paul' },
    ]);
    expect(await repo.spellingsOf('t1')).toEqual([]);
    expect(await repo.snapshot(gameLogsKey('paul', 'c1'))).toBeNull();
    expect(await repo.snapshot(profileKey('c1', '337582'))).toBeNull();
    expect(await repo.snapshot(gameLogsKey('eloi', 'c1'))).not.toBeNull();
    expect(await repo.snapshot(careerKey('paul', 'g_7', 'R1'))).toBeNull();
    expect(await repo.snapshot(careerKey('paul', 'g_7', 'N2'))).toBeNull();
    expect(await repo.snapshot(careerKey('paul', 'gx7', 'R1'))).not.toBeNull();
    expect(await repo.snapshot(careerKey('eloi', 'g_7', 'R1'))).not.toBeNull();
    expect(await repo.snapshot(rosterKey('c1'))).not.toBeNull();
    const matching = await loadMatching(
      asD1(db),
      CHAMPIONSHIP,
      [CHAMPIONSHIP],
      T0,
    );
    expect(matching?.unmatchedRows.map((r) => r.siteRowId)).toContain('337582');
    expect(matching?.unmatchedPlayers.map((p) => p.userId)).toEqual(['paul']);
    expect(await unlinkRow(asD1(db), CHAMPIONSHIP, '337582')).toBe(false);

    expect(await linkRow(asD1(db), CHAMPIONSHIP, '337582', 'paul', T0)).toBe(
      'ok',
    );
    expect(await repo.rejectionsOf('c1')).toEqual([]);
    expect(await repo.spellingsOf('t1')).toEqual([
      { nameKey: 'campagne|lucas', birthYear: 2000, userId: 'paul' },
    ]);
  });

  it('défaire un rapprochement automatique ne le repropose pas à la lecture suivante', async () => {
    await loadRoster(asD1(db), CHAMPIONSHIP, T0);

    expect(await unlinkRow(asD1(db), CHAMPIONSHIP, '309671')).toBe(true);
    await loadRoster(asD1(db), CHAMPIONSHIP, later(120));

    expect(await matchedRows()).toEqual([
      ['310132', 'malo', 'auto'],
      ['376624', 'enzo', 'auto'],
    ]);
    expect(await repo.rejectionsOf('c1')).toEqual([
      { siteRowId: '309671', userId: 'eloi' },
    ]);
  });

  it('relier un compte déjà rapproché dans ce championnat rend conflict', async () => {
    await loadRoster(asD1(db), CHAMPIONSHIP, T0);

    expect(await linkRow(asD1(db), CHAMPIONSHIP, '337582', 'eloi', T0)).toBe(
      'conflict',
    );
    expect(await linkRow(asD1(db), CHAMPIONSHIP, '309671', 'paul', T0)).toBe(
      'conflict',
    );
    expect(await matchedRows()).toHaveLength(3);
    expect(await repo.spellingsOf('t1')).toEqual([]);
  });

  it('refuse une ligne absente de l’effectif et un compte qui n’est pas joueur de l’équipe', async () => {
    expect(await linkRow(asD1(db), CHAMPIONSHIP, '999999', 'paul', T0)).toBe(
      'row-not-found',
    );
    expect(await linkRow(asD1(db), CHAMPIONSHIP, '337582', 'coach', T0)).toBe(
      'not-a-player',
    );
    expect(await linkRow(asD1(db), CHAMPIONSHIP, '337582', 'nobody', T0)).toBe(
      'not-a-player',
    );
    expect(await repo.matchesOf('c1')).toHaveLength(3);
  });

  it('homonymes de l’effectif : aucun rapprochement automatique, le lien à la main fonctionne', async () => {
    db.exec(`INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date)
      VALUES ('eloi-2', 'eloi2@x.fr', 'h', 's', 100, 'Eloi', 'BORDES ARRIETA', '1996-12-24')`);
    players('eloi-2');

    await loadRoster(asD1(db), CHAMPIONSHIP, T0);
    expect(await matchedRows()).toEqual([
      ['310132', 'malo', 'auto'],
      ['376624', 'enzo', 'auto'],
    ]);

    expect(await linkRow(asD1(db), CHAMPIONSHIP, '309671', 'eloi-2', T0)).toBe(
      'ok',
    );
    expect(await matchedRows()).toContainEqual(['309671', 'eloi-2', 'manual']);
    const matching = await loadMatching(
      asD1(db),
      CHAMPIONSHIP,
      [CHAMPIONSHIP],
      T0,
    );
    expect(matching?.unmatchedPlayers.map((p) => p.userId)).toEqual([
      'eloi',
      'paul',
    ]);
  });

  it('lignes du site de même écriture : aucun rapprochement automatique, le lien à la main fonctionne', async () => {
    site.restore();
    site = fakeWbsc({
      // Row 309671 rewritten as LACAZE--SOUBIRON Enzo 2009, like row 376624.
      [TEAM_PAGE]: fixture('team-baseball.html').replace(
        /(players\/309671"><strong>)BORDES-ARRIETA(<\/strong>) Éloi([\s\S]*?<td class="text-center">)1996/,
        '$1LACAZE--SOUBIRON$2 Enzo$32009',
      ),
    });

    const served = await loadRoster(asD1(db), CHAMPIONSHIP, T0);
    expect(
      served?.value.roster.filter((r) => r.lastName === 'LACAZE--SOUBIRON'),
    ).toEqual([
      {
        siteRowId: '309671',
        firstName: 'Enzo',
        lastName: 'LACAZE--SOUBIRON',
        birthYear: 2009,
      },
      {
        siteRowId: '376624',
        firstName: 'Enzo',
        lastName: 'LACAZE--SOUBIRON',
        birthYear: 2009,
      },
    ]);
    expect(await matchedRows()).toEqual([['310132', 'malo', 'auto']]);

    expect(await linkRow(asD1(db), CHAMPIONSHIP, '376624', 'enzo', T0)).toBe(
      'ok',
    );
    expect(await matchedRows()).toEqual([
      ['310132', 'malo', 'auto'],
      ['376624', 'enzo', 'manual'],
    ]);
    // The twin row stays unmatched: the kept spelling's account is taken.
    await loadRoster(asD1(db), CHAMPIONSHIP, later(120));
    expect(await matchedRows()).toHaveLength(2);
  });

  it('effectif du site injoignable sans copie : loadMatching rend null, linkRow unavailable', async () => {
    site.restore();
    site = fakeWbsc({ [TEAM_PAGE]: new Response('', { status: 503 }) });

    expect(
      await loadMatching(asD1(db), CHAMPIONSHIP, [CHAMPIONSHIP], T0),
    ).toBeNull();
    expect(await loadRoster(asD1(db), CHAMPIONSHIP, T0)).toBeNull();
    expect(await linkRow(asD1(db), CHAMPIONSHIP, '337582', 'paul', T0)).toBe(
      'unavailable',
    );
    expect(await repo.matchesOf('c1')).toEqual([]);
  });
});
