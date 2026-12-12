import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import {
  StatsRepository,
  type FollowedChampionshipRecord,
  type MatchRecord,
} from './stats-repository';

const championship = (
  over: Partial<FollowedChampionshipRecord> = {},
): FollowedChampionshipRecord => ({
  id: 'c1',
  teamId: 't1',
  eventSlug: 'slug-1',
  wbscTeamId: '42023',
  name: 'R1',
  siteTeamName: 'Pumas',
  season: '2026',
  fedId: null,
  eventId: null,
  level: null,
  createdAt: '2026-12-11T10:00:00.000Z',
  ...over,
});
const match = (over: Partial<MatchRecord> = {}): MatchRecord => ({
  championshipId: 'c1',
  siteRowId: 'r1',
  userId: 'u1',
  origin: 'auto',
  siteFirstName: 'Aaa',
  siteLastName: 'Bbb',
  birthYear: 2014,
  globalPlayerId: null,
  ...over,
});

describe('StatsRepository (SQLite réel, migration 0024)', () => {
  let db: DatabaseSync;
  let repo: StatsRepository;
  const reject = (championshipId: string, siteRowId: string, userId: string) =>
    db
      .prepare(
        'INSERT INTO match_rejections (championship_id, site_row_id, user_id) VALUES (?, ?, ?)',
      )
      .run(championshipId, siteRowId, userId);
  const spell = (
    teamId: string,
    key: string,
    birthYear: number,
    userId: string,
  ) =>
    db
      .prepare(
        'INSERT INTO match_spellings (team_id, name_key, birth_year, user_id) VALUES (?, ?, ?, ?)',
      )
      .run(teamId, key, birthYear, userId);

  beforeEach(() => {
    db = migratedDatabase('0024_player_stats.sql');
    repo = new StatsRepository(asD1(db));
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('cat', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'cat', '12U'), ('t2', 'cat', '15U');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('u1', 'u1@x.fr', 'h', 's', 100, 'Aaa', 'Bbb', '2014-01-01'),
        ('u2', 'u2@x.fr', 'h', 's', 100, 'Ccc', 'Ddd', '2014-01-01');
    `);
  });

  describe('championnats suivis', () => {
    it('range par saison décroissante puis création décroissante', async () => {
      await repo.insertChampionship(championship({ id: 'a', season: '2025' }));
      await repo.insertChampionship(
        championship({ id: 'b', season: '2026', eventSlug: 's-b' }),
      );
      await repo.insertChampionship(
        championship({
          id: 'c',
          season: '2026',
          eventSlug: 's-c',
          createdAt: '2026-12-12T10:00:00.000Z',
        }),
      );

      expect((await repo.ofTeam('t1')).map((c) => c.id)).toEqual([
        'c',
        'b',
        'a',
      ]);
      expect((await repo.listAll()).length).toBe(3);
      expect(await repo.ofTeam('t2')).toEqual([]);
    });

    it('rend duplicate sur le même championnat et la même équipe du site, rethrow le reste', async () => {
      expect(await repo.insertChampionship(championship())).toBe('ok');
      expect(await repo.insertChampionship(championship({ id: 'other' }))).toBe(
        'duplicate',
      );
      expect(
        await repo.insertChampionship(championship({ id: 'o2', teamId: 't2' })),
      ).toBe('ok');
      await expect(
        repo.insertChampionship(championship({ id: 'o3', teamId: 'nope' })),
      ).rejects.toThrow();
    });

    it('supprime un championnat par équipe', async () => {
      await repo.insertChampionship(championship());

      expect(await repo.deleteChampionship('t2', 'c1')).toBe(false);
      expect(await repo.deleteChampionship('t1', 'c1')).toBe(true);
      expect(await repo.ofTeam('t1')).toEqual([]);
    });

    it('setSiteIds ne remplit que les colonnes encore vides', async () => {
      await repo.insertChampionship(championship({ fedId: 'F1' }));

      await repo.setSiteIds('c1', { fedId: 'F2', eventId: 'E2', level: 'R1' });
      await repo.setSiteIds('c1', { fedId: 'F3', eventId: 'E3', level: 'R3' });

      const [row] = await repo.ofTeam('t1');
      expect([row?.fedId, row?.eventId, row?.level]).toEqual([
        'F1',
        'E2',
        'R1',
      ]);
    });
  });

  describe('liens joueur', () => {
    beforeEach(async () => {
      await repo.insertChampionship(
        championship({ id: 'old', season: '2025' }),
      );
      await repo.insertChampionship(
        championship({ id: 'c1', eventSlug: 's2', season: '2026' }),
      );
    });

    it('insertMatches ignore les doublons et rend le nombre réellement inséré', async () => {
      expect(
        await repo.insertMatches([
          match(),
          match({ siteRowId: 'r2', userId: 'u2' }),
        ]),
      ).toBe(2);
      // Same row, then same account on another row: both ignored.
      expect(
        await repo.insertMatches([
          match({ userId: 'u2' }),
          match({ siteRowId: 'r3' }),
          match({ championshipId: 'old', siteRowId: 'r9' }),
        ]),
      ).toBe(1);
      expect(await repo.insertMatches([])).toBe(0);
      expect((await repo.matchesOf('c1')).map((m) => m.siteRowId)).toEqual([
        'r1',
        'r2',
      ]);
    });

    it('insertMatches saute un couple refusé entre-temps (défait pendant le passage automatique)', async () => {
      reject('c1', 'r1', 'u1');

      expect(
        await repo.insertMatches([
          match(),
          match({ siteRowId: 'r2', userId: 'u2' }),
        ]),
      ).toBe(1);
      expect((await repo.matchesOf('c1')).map((m) => m.siteRowId)).toEqual([
        'r2',
      ]);
    });

    it('matchesOfUser rend chaque lien avec son championnat, dans l’ordre de ofTeam', async () => {
      await repo.insertMatches([
        match({ championshipId: 'old', siteRowId: 'o1' }),
        match({ siteRowId: 'r1' }),
        match({ siteRowId: 'r2', userId: 'u2' }),
      ]);

      const rows = await repo.matchesOfUser('u1');

      expect(rows.map((r) => [r.championship.id, r.match.siteRowId])).toEqual([
        ['c1', 'r1'],
        ['old', 'o1'],
      ]);
      expect(rows[0].championship.siteTeamName).toBe('Pumas');
      expect(rows[0].match.origin).toBe('auto');
    });

    it('teamIdsMatching liste les équipes où le compte est lié', async () => {
      await repo.insertMatches([match()]);

      expect(await repo.teamIdsMatching('u1')).toEqual(new Set(['t1']));
      expect(await repo.teamIdsMatching('u2')).toEqual(new Set());
    });

    it('findMatch rend le lien d’une ligne, null sans lien', async () => {
      await repo.insertMatches([match()]);

      expect(await repo.findMatch('c1', 'r1')).toEqual(match());
      expect(await repo.findMatch('c1', 'zz')).toBeNull();
      expect(await repo.findMatch('old', 'r1')).toBeNull();
    });

    it('linkManually relie, lève le refus du couple et retient l’écriture, en une fois', async () => {
      reject('c1', 'r1', 'u1');
      spell('t1', 'bbb|aaa', 2014, 'u2');

      expect(
        await repo.linkManually('t1', match({ origin: 'manual' }), 'bbb|aaa'),
      ).toBe('ok');

      expect(await repo.matchesOf('c1')).toEqual([match({ origin: 'manual' })]);
      expect(await repo.rejectionsOf('c1')).toEqual([]);
      expect(await repo.spellingsOf('t1')).toEqual([
        { nameKey: 'bbb|aaa', birthYear: 2014, userId: 'u1' },
      ]);
    });

    it('linkManually sur une ligne ou un compte déjà relié rend conflict et ne touche à rien', async () => {
      await repo.insertMatches([match({ siteRowId: 'r1', userId: 'u2' })]);
      reject('c1', 'r1', 'u1');
      reject('c1', 'r2', 'u2');

      expect(
        await repo.linkManually('t1', match({ origin: 'manual' }), 'k1'),
      ).toBe('conflict');
      expect(
        await repo.linkManually(
          't1',
          match({ siteRowId: 'r2', userId: 'u2', birthYear: null }),
          'k2',
        ),
      ).toBe('conflict');

      expect(await repo.matchesOf('c1')).toEqual([
        match({ siteRowId: 'r1', userId: 'u2' }),
      ]);
      expect(await repo.rejectionsOf('c1')).toEqual([
        { siteRowId: 'r1', userId: 'u1' },
        { siteRowId: 'r2', userId: 'u2' },
      ]);
      expect(await repo.spellingsOf('t1')).toEqual([]);
    });

    it('unlinkWithRejection défait le lien, pose le refus, oublie l’écriture et les copies, en une fois', async () => {
      await repo.insertMatches([match()]);
      spell('t1', 'bbb|aaa', 2014, 'u1');
      spell('t1', 'bbb|aaa', 0, 'u1');
      const at = '2026-12-11T10:00:00.000Z';
      await repo.saveSnapshot(
        'games:u1:c1',
        { championshipId: 'c1' },
        '{}',
        at,
      );
      await repo.saveSnapshot(
        'profile:c1:r1',
        { championshipId: 'c1' },
        '{}',
        at,
      );
      await repo.saveSnapshot('roster:c1', { championshipId: 'c1' }, '{}', at);
      await repo.saveSnapshot('career:u1:g%1:R1', { userId: 'u1' }, '{}', at);
      await repo.saveSnapshot('career:u1:g%1:N2', { userId: 'u1' }, '{}', at);
      await repo.saveSnapshot('career:u1:gx1:R1', { userId: 'u1' }, '{}', at);

      expect(
        await repo.unlinkWithRejection(
          't1',
          match(),
          'bbb|aaa',
          ['games:u1:c1', 'profile:c1:r1'],
          ['career:u1:g%1:'],
        ),
      ).toBe(true);

      expect(await repo.matchesOf('c1')).toEqual([]);
      expect(await repo.rejectionsOf('c1')).toEqual([
        { siteRowId: 'r1', userId: 'u1' },
      ]);
      expect(await repo.spellingsOf('t1')).toEqual([
        { nameKey: 'bbb|aaa', birthYear: 0, userId: 'u1' },
      ]);
      expect(await repo.snapshot('games:u1:c1')).toBeNull();
      expect(await repo.snapshot('profile:c1:r1')).toBeNull();
      expect(await repo.snapshot('roster:c1')).not.toBeNull();
      expect(await repo.snapshot('career:u1:g%1:R1')).toBeNull();
      expect(await repo.snapshot('career:u1:g%1:N2')).toBeNull();
      // `%` in the prefix is no wildcard.
      expect(await repo.snapshot('career:u1:gx1:R1')).not.toBeNull();
    });

    it('unlinkWithRejection ne fait rien quand le lien a disparu ou pointe un autre compte', async () => {
      await repo.insertMatches([match({ userId: 'u2' })]);
      spell('t1', 'bbb|aaa', 2014, 'u1');
      const at = '2026-12-11T10:00:00.000Z';
      await repo.saveSnapshot(
        'games:u1:c1',
        { championshipId: 'c1' },
        '{}',
        at,
      );

      await repo.saveSnapshot('career:u1:g1:R1', { userId: 'u1' }, '{}', at);

      expect(
        await repo.unlinkWithRejection(
          't1',
          match(),
          'bbb|aaa',
          ['games:u1:c1'],
          ['career:u1:g1:'],
        ),
      ).toBe(false);
      expect(
        await repo.unlinkWithRejection(
          't1',
          match({ siteRowId: 'zz' }),
          'bbb|aaa',
          [],
          [],
        ),
      ).toBe(false);

      expect(await repo.matchesOf('c1')).toEqual([match({ userId: 'u2' })]);
      expect(await repo.rejectionsOf('c1')).toEqual([]);
      expect(await repo.spellingsOf('t1')).toHaveLength(1);
      expect(await repo.snapshot('games:u1:c1')).not.toBeNull();
      expect(await repo.snapshot('career:u1:g1:R1')).not.toBeNull();
    });

    it('setGlobalPlayerId renseigne l’identifiant mondial du lien', async () => {
      await repo.insertMatches([match()]);

      await repo.setGlobalPlayerId('c1', 'r1', 'g9');

      expect((await repo.matchesOf('c1'))[0].globalPlayerId).toBe('g9');
    });

    it('rejectionsOf et spellingsOf lisent les refus du championnat et les écritures de l’équipe', async () => {
      reject('c1', 'r2', 'u1');
      reject('c1', 'r1', 'u2');
      reject('old', 'r1', 'u1');
      spell('t1', 'aaa bbb', 2014, 'u1');
      spell('t1', 'aaa bbb', 0, 'u2');
      spell('t2', 'aaa bbb', 0, 'u1');

      expect(await repo.rejectionsOf('c1')).toEqual([
        { siteRowId: 'r1', userId: 'u2' },
        { siteRowId: 'r2', userId: 'u1' },
      ]);
      expect(await repo.spellingsOf('t1')).toEqual([
        { nameKey: 'aaa bbb', birthYear: 0, userId: 'u2' },
        { nameKey: 'aaa bbb', birthYear: 2014, userId: 'u1' },
      ]);
    });
  });

  describe('copies', () => {
    it('claimSnapshot ne réserve la clé que si la ligne n’a pas bougé depuis sa lecture', async () => {
      const t = '2026-12-11T10:00:00.000Z';
      const pause = '2026-12-11T10:05:00.000Z';

      expect(await repo.claimSnapshot('roster:c1', {}, null, pause, t)).toBe(
        true,
      );
      expect(await repo.snapshot('roster:c1')).toEqual({
        payload: null,
        fetchedAt: t,
        retryAfter: pause,
      });
      expect(await repo.claimSnapshot('roster:c1', {}, null, pause, t)).toBe(
        false,
      );

      await repo.saveSnapshot('roster:c1', {}, '{"a":1}', t);
      const seen = await repo.snapshot('roster:c1');
      expect(await repo.claimSnapshot('roster:c1', {}, seen, pause, t)).toBe(
        true,
      );
      expect(await repo.claimSnapshot('roster:c1', {}, seen, pause, t)).toBe(
        false,
      );
      expect(await repo.snapshot('roster:c1')).toEqual({
        payload: '{"a":1}',
        fetchedAt: t,
        retryAfter: pause,
      });

      await repo.releaseSnapshot('roster:c1');
      expect((await repo.snapshot('roster:c1'))?.retryAfter).toBeNull();
      await repo.claimSnapshot('games:u1:c1', {}, null, pause, t);
      await repo.releaseSnapshot('games:u1:c1');
      expect(await repo.snapshot('games:u1:c1')).toBeNull();
    });

    it('saveSnapshot remplace la copie et efface la pause', async () => {
      await repo.saveSnapshot(
        'roster:c1',
        {},
        '{"a":1}',
        '2026-12-11T10:00:00.000Z',
      );
      await repo.pauseSnapshot(
        'roster:c1',
        {},
        '2026-12-11T10:05:00.000Z',
        '2026-12-11T10:01:00.000Z',
      );
      await repo.saveSnapshot(
        'roster:c1',
        {},
        '{"a":2}',
        '2026-12-11T11:00:00.000Z',
      );

      expect(await repo.snapshot('roster:c1')).toEqual({
        payload: '{"a":2}',
        fetchedAt: '2026-12-11T11:00:00.000Z',
        retryAfter: null,
      });
      expect(await repo.snapshot('absent')).toBeNull();
    });

    it('pauseSnapshot garde la copie existante, sinon pose une ligne sans contenu', async () => {
      await repo.saveSnapshot('k1', {}, '{"a":1}', '2026-12-11T10:00:00.000Z');

      await repo.pauseSnapshot(
        'k1',
        {},
        '2026-12-11T11:05:00.000Z',
        '2026-12-11T11:00:00.000Z',
      );
      await repo.pauseSnapshot(
        'k2',
        {},
        '2026-12-11T11:05:00.000Z',
        '2026-12-11T11:00:00.000Z',
      );

      expect(await repo.snapshot('k1')).toEqual({
        payload: '{"a":1}',
        fetchedAt: '2026-12-11T10:00:00.000Z',
        retryAfter: '2026-12-11T11:05:00.000Z',
      });
      expect(await repo.snapshot('k2')).toEqual({
        payload: null,
        fetchedAt: '2026-12-11T11:00:00.000Z',
        retryAfter: '2026-12-11T11:05:00.000Z',
      });
    });

    it('enregistre le propriétaire de la copie, qui la suit à sa suppression', async () => {
      await repo.insertChampionship(championship());
      await repo.saveSnapshot('roster:c1', { championshipId: 'c1' }, '{}', 'x');
      await repo.saveSnapshot('career:u1', { userId: 'u1' }, '{}', 'x');

      await repo.deleteChampionship('t1', 'c1');
      db.exec(`DELETE FROM users WHERE id = 'u1'`);

      expect(await repo.snapshot('roster:c1')).toBeNull();
      expect(await repo.snapshot('career:u1')).toBeNull();
    });

    it('deleteSnapshot supprime une copie', async () => {
      await repo.saveSnapshot('k1', {}, '{}', '2026-12-11T10:00:00.000Z');
      await repo.deleteSnapshot('k1');
      expect(await repo.snapshot('k1')).toBeNull();
    });

    it('purgeSnapshots supprime les copies strictement plus anciennes que la limite', async () => {
      await repo.saveSnapshot('old', {}, '{}', '2026-11-10T09:59:59.999Z');
      await repo.saveSnapshot('edge', {}, '{}', '2026-11-10T10:00:00.000Z');
      await repo.pauseSnapshot('nocopy', {}, 'z', '2026-11-01T00:00:00.000Z');

      expect(await repo.purgeSnapshots('2026-11-10T10:00:00.000Z')).toBe(2);

      expect(await repo.snapshot('old')).toBeNull();
      expect(await repo.snapshot('nocopy')).toBeNull();
      expect(await repo.snapshot('edge')).not.toBeNull();
    });
  });
});
