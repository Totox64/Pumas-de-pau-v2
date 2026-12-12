import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  StatFamily,
  StatFamilyTables,
  StatTableDto,
} from '@pumas/shared-contracts';
import { WbscError } from './wbsc-client';
import {
  eventValue,
  htmlLinks,
  htmlText,
  parseCareer,
  parseEventPlayers,
  parseEventTeams,
  parseGameLogs,
  parsePlayerProfile,
  parseTeamPage,
} from './wbsc-parsers';
import { fixture } from './testing/fake-wbsc';

const json = (name: string): unknown => JSON.parse(fixture(name));
const values = (line: string): string[] => line.split(' ');

/** The family's table, failing the test when it is absent. */
function family<R>(
  tables: StatFamilyTables<R>,
  name: StatFamily,
): StatTableDto<R> {
  const table = tables[name];
  if (!table) throw new Error(`famille ${name} absente`);
  return table;
}

function expectFormatError(run: () => unknown): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(WbscError);
  expect((caught as WbscError).failure).toBe('format');
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const BATTING_KEYS =
  'g gs ab r h double triple hr rbi tb avg slg obp ops bb hbp so gdp sf sh sb cs';
const PITCHING_KEYS =
  'pitch_win pitch_loss era pitch_appear pitch_gs pitch_save pitch_cg pitch_sho pitch_ip pitch_h pitch_r pitch_er pitch_bb pitch_so pitch_double pitch_triple pitch_hr pitch_ab bavg pitch_wp pitch_hbp pitch_bk pitch_sfa pitch_sha pitch_ground pitch_fly pitch_whip';
const FIELDING_KEYS =
  'field_g field_c field_po field_a field_e fldp field_dp field_sba field_csb sbap field_pb field_ci';

describe('htmlText', () => {
  it('ne garde aucune balise dans les textes et décode les entités', () => {
    expect(htmlText('<span>Peio</span> <span>L&#39;Abbé&nbsp;</span>')).toBe(
      "Peio L'Abbé",
    );
  });

  it('décode les entités nommées, décimales et hexadécimales', () => {
    expect(
      htmlText('&amp;&lt;b&gt; &quot;x&quot; &apos;y&#39; &#233;&#xE9;'),
    ).toBe('&<b> "x" \'y\' éé');
  });

  it('ne décode qu’une fois et laisse une entité inconnue telle quelle', () => {
    expect(htmlText('&amp;quot; &bogus; &#x110000;')).toBe(
      '&quot; &bogus; &#x110000;',
    );
  });

  it('sépare nom et prénom du point d’accès du championnat', () => {
    expect(
      htmlText(
        '<span class="lastname">BORDES-ARRIETA</span><br><span class="firstname">Éloi</span>',
      ),
    ).toBe('BORDES-ARRIETA Éloi');
  });
});

describe('htmlLinks', () => {
  it('garde les liens du site et écarte les autres hôtes', () => {
    expect(
      htmlLinks(
        `<a href="https://ffbs.wbsc.org/fr/x?a=1&amp;b=2">x</a>
         <a href='https://www.wbsc.org/en/player/y'>y</a>
         <a href="https://evil.fr/x">z</a>
         <a href="http://ffbs.wbsc.org/fr/x">h</a>
         <a href="javascript:alert(1)">j</a>`,
      ),
    ).toEqual([
      'https://ffbs.wbsc.org/fr/x?a=1&b=2',
      'https://www.wbsc.org/en/player/y',
    ]);
  });
});

describe('parseTeamPage', () => {
  it.each([
    {
      file: 'team-baseball.html',
      championshipName: 'Nouvelle-Aquitaine Championnat R1 Baseball 2026',
      rosterCount: 23,
      first: ['398665', 'Adrien', 'ALDAY', 2009],
      second: ['314672', 'Hugo', 'ARRIBAS-LOPEZ', 1983],
      others: [
        ['376624', 'Enzo', 'LACAZE--SOUBIRON'],
        ['310132', 'Malo', 'SARRAILH CAZAUX'],
      ],
      coachNamesInRoster: ['MOUTET'],
    },
    {
      file: 'team-softball.html',
      championshipName:
        'Nouvelle-Aquitaine Championnat R1 Féminin Softball 2026',
      rosterCount: 17,
      first: ['342519', 'Zoé', 'Abadie', 2008],
      second: ['359907', 'Estelle', 'BARRERE', 1988],
      others: [
        ['310902', 'Melodie', 'SOURGEN LACOSTE'],
        ['395895', 'Clemence', 'IRATZOQUY'],
        ['394549', 'Maelle', 'SICRE'],
        ['349427', 'Élise', 'Hiriart'],
      ],
      coachNamesInRoster: ['UHART', 'LOUSTAU'],
    },
  ])(
    'lit nom du championnat, équipe, saison et effectif ($file)',
    ({
      file,
      championshipName,
      rosterCount,
      first,
      second,
      others,
      coachNamesInRoster,
    }) => {
      const page = parseTeamPage(fixture(file));
      expect(page).toMatchObject({
        championshipName,
        teamName: 'Pumas de Pau',
        season: '2026',
        fedId: null,
        eventId: null,
        level: null,
      });
      expect(page.roster).toHaveLength(rosterCount);
      const row = ([siteRowId, firstName, lastName, birthYear]: unknown[]) => ({
        siteRowId,
        firstName,
        lastName,
        birthYear,
      });
      expect(page.roster[0]).toEqual(row(first));
      expect(page.roster[1]).toEqual(row(second));
      for (const [siteRowId, firstName, lastName] of others) {
        expect(
          page.roster.find((r) => r.siteRowId === siteRowId),
        ).toMatchObject({ firstName, lastName });
      }
      // A roster name shared with a coach appears once: the coaches table is
      // not read.
      for (const coach of coachNamesInRoster) {
        expect(page.roster.filter((r) => r.lastName === coach)).toHaveLength(1);
      }
    },
  );

  it('refuse une page qui n’est pas une page d’équipe', () => {
    expectFormatError(() => parseTeamPage(fixture('standings.html')));
  });

  it('refuse une page sans le titre « Roster » suivi du tableau', () => {
    const html = fixture('team-baseball.html').replace(
      '<h3>Roster</h3>',
      '<h3>Effectif</h3>',
    );
    expectFormatError(() => parseTeamPage(html));
  });

  it('lit la saison dans l’adresse du championnat quand le nom n’a pas d’année', () => {
    const html = fixture('team-baseball.html').replace(
      '<h4>Nouvelle-Aquitaine Championnat R1 Baseball 2026</h4>',
      '<h4>Nouvelle-Aquitaine Championnat R1 Baseball</h4>',
    );
    expect(parseTeamPage(html)).toMatchObject({
      championshipName: 'Nouvelle-Aquitaine Championnat R1 Baseball',
      season: '2026',
    });
  });

  it('refuse une page dont la saison est introuvable', () => {
    const html = fixture('team-baseball.html')
      .replace(
        '<h4>Nouvelle-Aquitaine Championnat R1 Baseball 2026</h4>',
        '<h4>Championnat</h4>',
      )
      .replaceAll('/events/2026-', '/events/x-');
    expectFormatError(() => parseTeamPage(html));
  });
});

describe('parsePlayerProfile', () => {
  it.each([
    {
      file: 'player-baseball.html',
      globalPlayerId: '4318207',
      eventId: '3499',
      levels: [{ key: 'FRA-CHAMP-LIGUE', label: 'Ligue Régionale' }],
      federationUrl:
        'https://www.wbsc.org/en/player/bordes-arrieta-loi-4318207/history',
    },
    {
      file: 'player-softball.html',
      globalPlayerId: '527394',
      eventId: '3496',
      levels: [
        {
          key: 'FRA-CHALLENGE-FR-SB-F',
          label: 'Challenge de France Féminin de Softball',
        },
        { key: 'FRA-CHAMP-LIGUE', label: 'Ligue Régionale' },
      ],
      federationUrl:
        'https://www.wbsc.org/en/player/larrieu-agathe-527394/history',
    },
  ])(
    'lit identifiant global, fédération, championnat et niveaux ($file)',
    ({ file, globalPlayerId, eventId, levels, federationUrl }) => {
      expect(parsePlayerProfile(fixture(file))).toEqual({
        globalPlayerId,
        fedId: '14',
        eventId,
        level: 'FRA-CHAMP-LIGUE',
        levels,
        federationUrl,
      });
    },
  );

  it('écarte un lien « Carrière complète » hors des hôtes du site', () => {
    const html = fixture('player-baseball.html').replace(
      'https://www.wbsc.org/en/player/bordes-arrieta-loi-4318207/history',
      'https://evil.fr/history',
    );
    expect(parsePlayerProfile(html).federationUrl).toBeNull();
  });

  it('refuse une page sans data-route', () => {
    const html = fixture('player-baseball.html').replace(
      'data-route=',
      'data-other=',
    );
    expectFormatError(() => parsePlayerProfile(html));
  });

  it('refuse une page sans le module du joueur', () => {
    expectFormatError(() => parsePlayerProfile(fixture('team-baseball.html')));
  });
});

describe('parseCareer', () => {
  it('lit la carrière baseball : colonnes, ligne de saison et totaux', () => {
    const career = parseCareer(json('career-baseball.json'));
    expect(Object.keys(career)).toEqual(['batting', 'pitching', 'fielding']);
    const batting = family(career, 'batting');
    expect(batting.columns.map((c) => c.key)).toEqual(
      values(`pos ${BATTING_KEYS}`),
    );
    expect(batting.columns[0]).toEqual({
      key: 'pos',
      label: 'Pos.',
      title: null,
    });
    expect(batting.columns.find((c) => c.key === 'avg')).toMatchObject({
      label: 'AVG',
      title: expect.stringMatching(/^AVG – Batting Average/),
    });
    const battingValues = values(
      '- 17 4 29 15 5 0 0 0 0 15 .321 .083 .571 .730 6 3 1 0 2 3 0 1',
    );
    expect(batting.rows).toEqual([
      { season: '2026', club: 'PAU', values: battingValues },
    ]);
    expect(batting.totals).toEqual(battingValues);
    expect(family(career, 'pitching').columns.map((c) => c.key)).toEqual(
      values(`pos ${PITCHING_KEYS}`),
    );
    expect(family(career, 'pitching').rows[0].values).toEqual(
      values(
        '- 0 1 12.60 7 0 0 9 0 27.2 56 6 3 15 83 9 0 0 30 .297 1 0 0 0 0 27 5 2.57',
      ),
    );
    expect(family(career, 'fielding').columns.map((c) => c.key)).toEqual(
      values(`pos ${FIELDING_KEYS}`),
    );
    expect(family(career, 'fielding').rows[0].values).toEqual(
      values('- 17 3 45 4 0 .955 0 0 0 33.0 0 0'),
    );
  });

  it('trie la carrière softball de la saison la plus récente à la plus ancienne', () => {
    const career = parseCareer(json('career-softball.json'));
    expect(family(career, 'batting').rows).toEqual([
      {
        season: '2026',
        club: 'PAU',
        values: values(
          '- 6 4 35 0 20 1 0 0 2 9 .818 .000 .467 1.473 11 0 1 0 0 0 1 0',
        ),
      },
      {
        season: '2023',
        club: 'PAU',
        values: values(
          '- 2 10 23 6 2 0 1 0 13 0 .200 .818 .800 1.313 1 0 0 0 0 0 0 2',
        ),
      },
    ]);
    expect(family(career, 'batting').totals).toEqual(
      values('- 8 2 21 7 2 0 0 0 2 1 .444 .667 .000 1.456 13 0 2 0 0 0 0 0'),
    );
    expect(family(career, 'pitching').rows[1].values).toEqual(
      values(
        '- 0 1 3.50 1 2 0 0 0 9.2 45 21 0 0 10 3 0 0 33 .286 1 2 0 0 3 12 5 0.00',
      ),
    );
    expect(family(career, 'pitching').totals).toEqual(
      values(
        '- 1 1 71.40 5 1 0 4 0 19.0 18 58 0 33 25 9 1 0 116 1.000 3 2 0 1 0 17 3 11.36',
      ),
    );
    expect(family(career, 'fielding').rows[1].values).toEqual(
      values('- 4 8 7 0 4 .727 0 0 0 0.0 0 0'),
    );
    expect(family(career, 'fielding').totals).toEqual(
      values('- 8 4 24 6 2 1.000 1 1 0 0.0 0 0'),
    );
  });

  it('ne garde que le texte des valeurs et du code d’équipe', () => {
    const career = json('career-baseball.json') as Record<string, unknown>;
    const row = (career['batting'] as Record<string, unknown>[])[0];
    const batting = family(
      parseCareer({
        ...career,
        batting: [{ ...row, teamcode: '<b>PAU</b>', avg: '<span>.268</span>' }],
      }),
      'batting',
    );
    expect(batting.rows[0].club).toBe('PAU');
    expect(
      batting.rows[0].values[batting.columns.findIndex((c) => c.key === 'avg')],
    ).toBe('.268');
  });

  it('affiche un WHIP entier avec deux décimales (3 ↦ 3.00)', () => {
    const career = json('career-baseball.json') as Record<string, unknown>;
    const row = (career['pitching'] as Record<string, unknown>[])[0];
    const pitching = family(
      parseCareer({ ...career, pitching: [{ ...row, pitch_whip: 3 }] }),
      'pitching',
    );
    expect(
      pitching.rows[0].values[
        pitching.columns.findIndex((c) => c.key === 'pitch_whip')
      ],
    ).toBe('3.00');
  });

  it('n’expose pas de famille sans ligne', () => {
    const career = parseCareer(json('career-baseball-no-pitching.json'));
    expect(Object.keys(career)).toEqual(['batting', 'fielding']);
    expect(family(career, 'batting').rows[0].values).toEqual(
      values('- 16 8 16 0 4 1 0 0 2 37 .281 .548 .512 .000 1 0 0 0 0 0 7 2'),
    );
    expect(family(career, 'fielding').rows[0].values).toEqual(
      values('- 5 12 13 0 0 .935 0 0 0 - 1 0'),
    );
  });

  it('rejette un format inattendu (en-têtes absents, tableau au lieu d’objet)', () => {
    const career = json('career-baseball.json') as Record<string, unknown>;
    expectFormatError(() => parseCareer([]));
    expectFormatError(() => parseCareer(null));
    expectFormatError(() =>
      parseCareer({ ...career, tableHeaders: undefined }),
    );
    expectFormatError(() => parseCareer({ ...career, tableHeaders: [] }));
    expectFormatError(() => parseCareer({ ...career, batting: {} }));
    expectFormatError(() =>
      parseCareer({
        ...career,
        tableHeaders: {
          ...(career['tableHeaders'] as object),
          batting: undefined,
        },
      }),
    );
  });
});

describe('parseGameLogs', () => {
  it('lit les matchs baseball, triés par date', () => {
    const games = parseGameLogs(json('game-logs-baseball.json'));
    expect(family(games, 'batting').rows).toHaveLength(26);
    expect(family(games, 'pitching').rows).toHaveLength(7);
    expect(family(games, 'fielding').rows).toHaveLength(26);
    expect(family(games, 'batting').columns.map((c) => c.key)).toEqual(
      values(`pos ${BATTING_KEYS}`),
    );
    expect(family(games, 'batting').rows.map((r) => r.date)).toEqual(
      values(
        '2026-03-07 2026-03-07 2026-04-02 2026-04-02 2026-04-22 2026-04-22 2026-04-26 2026-04-26 2026-05-25 2026-05-25 2026-05-28 2026-05-28 2026-05-29 2026-05-29 2026-06-04 2026-06-04 2026-06-09 2026-06-09 2026-06-10 2026-06-10 2026-06-24 2026-06-24 2026-06-30 2026-06-30 2026-07-05 2026-07-05',
      ),
    );
    const sheet = (id: string) =>
      `https://ffbs.wbsc.org/fr/events/2026-nouvelle-aquitaine-championnat-r1-baseball/schedule-and-results/box-score/${id}`;
    expect(family(games, 'batting').rows[0]).toEqual({
      date: '2026-03-07',
      matchup: 'BEN@PAU',
      gameSheetUrl: sheet('890091'),
      values: values(
        '1B 1 1 1 1 0 0 2 0 0 1 .013 1.000 1.000 .781 1 1 1 0 0 0 1 0',
      ),
    });
    expect(family(games, 'pitching').rows[0]).toEqual({
      date: '2026-04-02',
      matchup: 'ANG@PAU',
      gameSheetUrl: sheet('913062'),
      values: values(
        'P 1 0 5.19 0 0 0 0 2 6.1 2 1 1 0 2 1 0 0 2 1.000 1 0 1 1 0 1 0 2.00',
      ),
    });
    expect(family(games, 'fielding').rows[0]).toMatchObject({
      date: '2026-03-07',
      matchup: 'BEN@PAU',
      values: values('CF 0 0 0 1 0 .277 1 1 0 - 0 1'),
    });
    expect(family(games, 'batting').totals).toEqual(
      values('- 17 4 29 15 5 0 0 0 0 15 .321 .083 .571 .730 6 3 1 0 2 3 0 1'),
    );
  });

  it('lit les matchs softball, triés par date en gardant l’ordre du site à égalité', () => {
    const games = parseGameLogs(json('game-logs-softball.json'));
    expect(family(games, 'batting').rows).toHaveLength(10);
    expect(family(games, 'pitching').rows).toHaveLength(3);
    expect(family(games, 'fielding').rows).toHaveLength(10);
    expect(family(games, 'batting').rows.map((r) => r.date)).toEqual(
      values(
        '2026-03-19 2026-03-19 2026-05-13 2026-05-13 2026-05-25 2026-05-25 2026-06-12 2026-06-24 2026-06-24 2026-07-09',
      ),
    );
    expect(family(games, 'batting').rows[0]).toEqual({
      date: '2026-03-19',
      matchup: 'PAU@FOR',
      gameSheetUrl:
        'https://ffbs.wbsc.org/fr/events/2026-nouvelle-aquitaine-championnat-r1-feminin-softball/schedule-and-results/box-score/991377',
      values: values(
        '3B/1B/P 1 0 1 1 0 1 1 0 0 1 1.000 .148 .199 .496 0 0 2 2 1 6 1 2',
      ),
    });
    // Same day: the site's order (#14 before #13) is kept, neither the game
    // number nor the raw "date number" string.
    expect(
      family(games, 'batting')
        .rows.slice(7, 9)
        .map((r) => r.matchup),
    ).toEqual(['PAU@TOU', 'FOR@PAU']);
    expect(family(games, 'pitching').rows[0]).toMatchObject({
      matchup: 'EYS@PAU',
      values: [
        '',
        ...values(
          '0 2 13.93 2 1 1 1 0 3.1 1 3 1 0 0 2 1 1 1 .454 0 1 1 0 1 0 2 2.00',
        ),
      ],
    });
    expect(family(games, 'fielding').rows[0].values).toEqual(
      values('P 1 0 0 1 0 .468 1 1 1 - 2 2'),
    );
    expect(family(games, 'pitching').totals).toEqual(
      values(
        '- 0 0 20.13 3 0 0 0 0 2.2 31 47 16 5 5 3 0 0 94 .356 0 2 0 4 3 3 4 2.56',
      ),
    );
  });

  it('écarte un lien de feuille de match hors des hôtes du site', () => {
    const logs = json('game-logs-softball.json') as Record<string, unknown>;
    const row = (logs['batting'] as Record<string, unknown>[])[0];
    const games = parseGameLogs({
      ...logs,
      batting: [
        {
          ...row,
          gamelabel:
            '<a data-info-order="2026-03-28 6" href="https://evil.fr/x">A – B<br><small>28/03/2026</small></a>',
        },
      ],
    });
    expect(family(games, 'batting').rows[0]).toMatchObject({
      date: '2026-03-28',
      matchup: 'A – B',
      gameSheetUrl: null,
    });
  });

  it('rejette un format inattendu (en-têtes absents, tableau au lieu d’objet)', () => {
    const logs = json('game-logs-baseball.json') as Record<string, unknown>;
    expectFormatError(() => parseGameLogs([]));
    expectFormatError(() => parseGameLogs({ ...logs, tableHeaders: [] }));
    expectFormatError(() => parseGameLogs({ ...logs, batting: 'x' }));
    expectFormatError(() =>
      parseGameLogs({ ...logs, batting: [{ gamelabel: 'sans date', g: 1 }] }),
    );
  });
});

describe('eventValue', () => {
  it('normalise les entiers du championnat (.268, 1.029, .000, 1.000)', () => {
    expect(eventValue('avg', 268)).toBe('.268');
    expect(eventValue('ops', 1029)).toBe('1.029');
    expect(eventValue('avg', 0)).toBe('.000');
    expect(eventValue('fldp', 1000)).toBe('1.000');
    expect(eventValue('bavg', 341)).toBe('.341');
  });

  it('garde les pourcentages arrondis, les comptes et les chaînes du site', () => {
    expect(eventValue('sbap', 90)).toBe('90');
    expect(eventValue('g', 25)).toBe('25');
    expect(eventValue('era', ' 7.70 ')).toBe('7.70');
    expect(eventValue('pitch_whip', '3.00')).toBe('3.00');
    expect(eventValue('inconnue', 12)).toBe('12');
  });

  it('ne garde que le texte des valeurs du championnat', () => {
    expect(eventValue('era', '<span>7.70</span>')).toBe('7.70');
    const players = json('event-players-pitching-baseball.json') as Record<
      string,
      unknown
    >;
    const row = (players['data'] as Record<string, unknown>[])[0];
    const table = parseEventPlayers({
      ...players,
      data: [{ ...row, era: '<b>7.70</b>' }],
    });
    expect(
      table.rows[0].values[table.columns.findIndex((c) => c.key === 'era')],
    ).toBe('7.70');
  });

  it('rend une chaîne vide pour une valeur absente', () => {
    expect(eventValue('avg', null)).toBe('');
    expect(eventValue('avg', undefined)).toBe('');
  });
});

describe('parseEventPlayers', () => {
  it.each([
    {
      file: 'event-players-batting-baseball.json',
      keys: BATTING_KEYS,
      count: 35,
      ours: 20,
      first: ['343768', '42023'],
      own: [0, '343768'],
    },
    {
      file: 'event-players-pitching-baseball.json',
      keys: PITCHING_KEYS,
      count: 18,
      ours: 8,
      first: ['361480', '42023'],
      own: [0, '361480'],
    },
    {
      file: 'event-players-fielding-baseball.json',
      keys: FIELDING_KEYS,
      count: 35,
      ours: 20,
      first: ['379365', '42023'],
      own: [0, '379365'],
    },
    {
      file: 'event-players-batting-softball.json',
      keys: BATTING_KEYS,
      count: 32,
      ours: 17,
      first: ['366936', '42020'],
      own: [7, '387360'],
    },
    {
      file: 'event-players-pitching-softball.json',
      keys: PITCHING_KEYS,
      count: 12,
      ours: 2,
      first: ['314062', '42020'],
      own: [3, '385518'],
    },
    {
      file: 'event-players-fielding-softball.json',
      keys: FIELDING_KEYS,
      count: 32,
      ours: 17,
      first: ['349427', '42019'],
      own: [0, '349427'],
    },
  ])(
    'lit les lignes des joueurs du championnat ($file)',
    ({ file, keys, count, ours, first, own }) => {
      const table = parseEventPlayers(json(file));
      const ourTeam = file.endsWith('baseball.json') ? '42023' : '42019';
      expect(table.columns.map((c) => c.key)).toEqual(values(keys));
      expect(table.totals).toBeNull();
      expect(table.rows).toHaveLength(count);
      expect(table.rows.filter((r) => r.wbscTeamId === ourTeam)).toHaveLength(
        ours,
      );
      expect(table.rows[0]).toMatchObject({
        siteRowId: first[0],
        wbscTeamId: first[1],
      });
      const [rank, siteRowId] = own as [number, string];
      expect(table.rows.findIndex((r) => r.wbscTeamId === ourTeam)).toBe(rank);
      expect(table.rows[rank].siteRowId).toBe(siteRowId);
    },
  );

  it.each([
    [
      'event-players-batting-baseball.json',
      '309671',
      '17 4 29 15 5 0 0 0 0 15 .321 .083 .571 .730 6 3 1 0 2 3 0 1',
    ],
    [
      'event-players-pitching-baseball.json',
      '309671',
      '0 1 12.60 7 0 0 9 0 27.2 56 6 3 15 83 9 0 0 30 .297 1 0 0 0 0 27 5 1.53',
    ],
    [
      'event-players-fielding-baseball.json',
      '309671',
      '17 3 45 4 0 .955 0 0 0 33 0 0',
    ],
    [
      'event-players-batting-softball.json',
      '308173',
      '6 4 35 0 20 1 0 0 2 9 .818 .000 .467 1.473 11 0 1 0 0 0 1 0',
    ],
    [
      'event-players-pitching-softball.json',
      '308173',
      '0 0 20.13 3 0 0 0 0 2.2 31 47 16 5 5 3 0 0 94 .356 0 2 0 4 3 3 4 7.78',
    ],
    [
      'event-players-fielding-softball.json',
      '308173',
      '8 0 2 3 0 .500 0 0 0 100 0 0',
    ],
    [
      'event-players-batting-softball.json',
      '314062',
      '8 4 14 1 0 0 0 0 4 2 .000 .250 .692 1.504 7 0 1 0 0 0 0 0',
    ],
  ])('normalise les valeurs de la ligne %s / %s', (file, siteRowId, line) => {
    const row = parseEventPlayers(json(file)).rows.find(
      (r) => r.siteRowId === siteRowId,
    );
    expect(row?.values).toEqual(values(line));
  });

  it('rejette un format inattendu (en-têtes absents, tableau au lieu d’objet)', () => {
    const players = json('event-players-batting-baseball.json') as Record<
      string,
      unknown
    >;
    const row = (players['data'] as Record<string, unknown>[])[0];
    expectFormatError(() => parseEventPlayers([]));
    expectFormatError(() => parseEventPlayers({ data: players['data'] }));
    expectFormatError(() => parseEventPlayers({ ...players, data: {} }));
    expectFormatError(() =>
      parseEventPlayers({ ...players, data: [{ ...row, link: null }] }),
    );
  });
});

describe('parseEventTeams', () => {
  it.each([
    {
      file: 'event-teams-batting-baseball.json',
      keys: BATTING_KEYS.replace(' gs', ''),
      first: ['42014', 'Blue Jays De Saint-aubin'],
      rank: 5,
      line: '25 611 226 189 24 8 1 147 232 .309 .380 .471 .851 162 33 132 1 9 8 183 23',
    },
    {
      file: 'event-teams-pitching-baseball.json',
      keys: PITCHING_KEYS.replace(' pitch_gs', ''),
      first: ['42014', 'Blue Jays De Saint-aubin'],
      rank: 5,
      line: '14 10 6.01 38 0 14 1 139.2 187 210 120 139 120 22 7 2 624 .300 32 30 0 17 2 128 153 2.34',
    },
    {
      file: 'event-teams-fielding-baseball.json',
      keys: FIELDING_KEYS,
      first: ['42014', 'Blue Jays De Saint-aubin'],
      rank: 5,
      line: '25 650 419 150 81 .875 13 111 9 93 29 1',
    },
    {
      file: 'event-teams-batting-softball.json',
      keys: BATTING_KEYS.replace(' gs', ''),
      first: ['42024', 'Cocottes La Force/anglet/périgueux'],
      rank: 2,
      line: '10 218 145 69 4 0 1 87 76 .317 .349 .540 .889 94 12 38 3 0 0 81 4',
    },
    {
      file: 'event-teams-pitching-softball.json',
      keys: PITCHING_KEYS.replace(' pitch_gs', ''),
      first: ['42024', 'Cocottes La Force/anglet/périgueux'],
      rank: 2,
      line: null,
    },
    {
      file: 'event-teams-fielding-softball.json',
      keys: FIELDING_KEYS,
      first: ['42024', 'Cocottes La Force/anglet/périgueux'],
      rank: 2,
      line: null,
    },
  ])(
    'lit les totaux des équipes dans l’ordre du site ($file)',
    ({ file, keys, first, rank, line }) => {
      const table = parseEventTeams(json(file));
      const ourTeam = file.endsWith('baseball.json') ? '42023' : '42019';
      expect(table.columns.map((c) => c.key)).toEqual(values(keys));
      expect(table.totals).toBeNull();
      expect(table.rows).toHaveLength(6);
      expect(table.rows[0]).toMatchObject({
        wbscTeamId: first[0],
        name: first[1],
      });
      expect(table.rows[rank]).toMatchObject({
        wbscTeamId: ourTeam,
        name: 'Pumas De Pau',
      });
      if (line) expect(table.rows[rank].values).toEqual(values(line));
    },
  );

  it('rejette un format inattendu (en-têtes absents, tableau au lieu d’objet)', () => {
    const teams = json('event-teams-batting-baseball.json') as Record<
      string,
      unknown
    >;
    expectFormatError(() => parseEventTeams([]));
    expectFormatError(() => parseEventTeams({ data: teams['data'] }));
    expectFormatError(() => parseEventTeams({ ...teams, headers: {} }));
  });
});
