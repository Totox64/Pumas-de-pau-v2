import type { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import { AttendanceRepository } from './attendance-repository';

/** Real statements on real SQLite built from the real migrations. */
describe('AttendanceRepository — SQL réel sur les migrations réelles', () => {
  let db: DatabaseSync;
  let d1: D1Database;
  let repo: AttendanceRepository;

  function account(
    id: string,
    opts: { roles?: string[]; played?: string[]; email?: boolean } = {},
  ) {
    const withAccess = opts.email !== false;
    db.prepare(
      `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date)
       VALUES (?, ?, ?, ?, ?, ?, 'N', '2010-01-01')`,
    ).run(
      id,
      withAccess ? `${id}@x.fr` : null,
      withAccess ? 'h' : null,
      withAccess ? 's' : null,
      withAccess ? 100 : null,
      id.toUpperCase(),
    );
    for (const role of opts.roles ?? ['joueur']) {
      db.prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)').run(
        id,
        role,
      );
    }
    for (const team of opts.played ?? []) {
      db.prepare(
        'INSERT INTO user_played_teams (user_id, team_id) VALUES (?, ?)',
      ).run(id, team);
    }
  }
  function event(
    id: string,
    o: {
      team?: string;
      startsAt?: string;
      mode?: string;
      frozen?: string | null;
      launched?: string | null;
      series?: string | null;
    } = {},
  ) {
    db.prepare(
      `INSERT INTO events (id, team_id, type, starts_at, ends_at, invitees_mode, invitees_frozen_at, launched_at, series_id)
       VALUES (?, ?, 'entrainement', ?, '2099-01-01T23:59', ?, ?, ?, ?)`,
    ).run(
      id,
      o.team ?? 't1',
      o.startsAt ?? '2030-05-01T18:00',
      o.mode ?? 'team',
      o.frozen ?? null,
      o.launched ?? null,
      o.series ?? null,
    );
  }
  function invitee(eventId: string, userId: string, status: string | null) {
    db.prepare(
      'INSERT INTO event_invitees (event_id, user_id, status) VALUES (?, ?, ?)',
    ).run(eventId, userId, status);
  }
  const rowsOfEvent = (eventId: string) =>
    db
      .prepare(
        'SELECT user_id, status, set_by_coach FROM event_invitees WHERE event_id = ? ORDER BY user_id',
      )
      .all(eventId);

  beforeEach(() => {
    db = migratedDatabase();
    d1 = asD1(db);
    repo = new AttendanceRepository(d1);
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U'), ('t2', 'c1', '15U');
    `);
  });

  afterEach(() => {
    db.close();
  });

  it('en mode équipe, la liste suit les joueurs de l’équipe', async () => {
    account('a', { played: ['t1'] });
    account('coach', { roles: ['coach'], played: ['t1'] });
    event('e1');
    expect(
      (await repo.listInvitees(['e1'])).get('e1')?.map((i) => i.userId),
    ).toEqual(['a']);

    account('b', { played: ['t1'] });
    expect(
      (await repo.listInvitees(['e1']))
        .get('e1')
        ?.map((i) => i.userId)
        .sort(),
    ).toEqual(['a', 'b']);
  });

  it('en sélection, un nouveau joueur de l’équipe n’entre pas', async () => {
    account('a', { played: ['t1'] });
    event('e1', { mode: 'selection' });
    invitee('e1', 'a', null);
    account('b', { played: ['t1'] });

    expect(
      (await repo.listInvitees(['e1'])).get('e1')?.map((i) => i.userId),
    ).toEqual(['a']);
  });

  it('une liste figée ne suit plus l’équipe', async () => {
    account('old', { played: ['t1'] });
    event('e1', { frozen: '2030-05-01T16:00' });
    invitee('e1', 'old', 'present');
    account('new', { played: ['t1'] });

    const list = (await repo.listInvitees(['e1'])).get('e1');
    expect(list?.map((i) => i.userId)).toEqual(['old']);
    expect(list?.[0]).toMatchObject({ status: 'present', setByCoach: false });
  });

  it('trois évènements de modes différents se lisent en une requête', async () => {
    account('a', { played: ['t1'] });
    account('b', { played: ['t1'] });
    event('live');
    event('sel', { mode: 'selection' });
    invitee('sel', 'b', 'absent');
    event('frozen', { frozen: '2030-05-01T16:00' });
    invitee('frozen', 'a', null);
    const prepare = vi.spyOn(d1, 'prepare');

    const lists = await repo.listInvitees(['live', 'sel', 'frozen']);

    expect(prepare).toHaveBeenCalledTimes(1);
    expect(
      lists
        .get('live')
        ?.map((i) => i.userId)
        .sort(),
    ).toEqual(['a', 'b']);
    expect(lists.get('sel')?.map((i) => i.userId)).toEqual(['b']);
    expect(lists.get('frozen')?.map((i) => i.userId)).toEqual(['a']);
  });

  it('un invité sans accès est rendu sans accès', async () => {
    account('kid', { played: ['t1'], email: false });
    account('adult', { played: ['t1'] });
    event('e1');

    const list = (await repo.listInvitees(['e1'])).get('e1') ?? [];
    expect(list.find((i) => i.userId === 'kid')?.hasAccess).toBe(false);
    expect(list.find((i) => i.userId === 'adult')?.hasAccess).toBe(true);
  });

  it('setStatus crée puis remplace l’état, et pose la marque du coach', async () => {
    account('a', { played: ['t1'] });
    event('e1');

    await repo.setStatus('e1', 'a', 'present', false);
    expect(rowsOfEvent('e1')).toEqual([
      { user_id: 'a', status: 'present', set_by_coach: 0 },
    ]);
    await repo.setStatus('e1', 'a', 'absent', true);
    expect(rowsOfEvent('e1')).toEqual([
      { user_id: 'a', status: 'absent', set_by_coach: 1 },
    ]);
    await repo.setStatus('e1', 'a', null, true);
    expect(rowsOfEvent('e1')).toEqual([
      { user_id: 'a', status: null, set_by_coach: 1 },
    ]);
  });

  it('answerAsInvitee écrit la réponse d’un invité de la liste vivante ou des lignes', async () => {
    account('a', { played: ['t1'] });
    account('b', { played: ['t1'] });
    event('e1');
    event('e2', { mode: 'selection' });
    invitee('e2', 'b', null);

    expect(await repo.answerAsInvitee('e1', 'a', 'present')).toBe(true);
    expect(await repo.answerAsInvitee('e2', 'b', 'absent')).toBe(true);
    expect(await repo.answerAsInvitee('e1', 'a', 'absent')).toBe(true);

    expect(rowsOfEvent('e1')).toEqual([
      { user_id: 'a', status: 'absent', set_by_coach: 0 },
    ]);
    expect(rowsOfEvent('e2')).toEqual([
      { user_id: 'b', status: 'absent', set_by_coach: 0 },
    ]);
  });

  it('answerAsInvitee ne recrée pas la ligne d’un invité retiré entre-temps', async () => {
    account('a', { played: ['t1'] });
    account('gone', { played: ['t2'] });
    account('former', { roles: [], played: ['t1'] });
    event('e1');
    event('e2', { mode: 'selection' });
    event('e3', { frozen: '2030-05-01T18:00' });

    expect(await repo.answerAsInvitee('e2', 'a', 'present')).toBe(false);
    expect(await repo.answerAsInvitee('e1', 'gone', 'present')).toBe(false);
    expect(await repo.answerAsInvitee('e1', 'former', 'present')).toBe(false);
    expect(await repo.answerAsInvitee('e3', 'a', 'present')).toBe(false);
    expect(await repo.answerAsInvitee('missing', 'a', 'present')).toBe(false);

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM event_invitees').get(),
    ).toEqual({ n: 0 });
  });

  it('retirer un invité de la sélection efface son état', async () => {
    account('a');
    account('b');
    event('e1', { mode: 'selection' });
    invitee('e1', 'a', 'present');
    invitee('e1', 'b', null);

    await repo.replaceInvitees('e1', 'selection', ['b'], false);

    expect(rowsOfEvent('e1')).toEqual([
      { user_id: 'b', status: null, set_by_coach: 0 },
    ]);
  });

  it('repasser en mode équipe garde les états saisis', async () => {
    account('a');
    account('b');
    event('e1', { mode: 'selection' });
    invitee('e1', 'a', 'present');
    invitee('e1', 'b', null);

    await repo.replaceInvitees('e1', 'team', [], false);

    expect(rowsOfEvent('e1')).toEqual([
      { user_id: 'a', status: 'present', set_by_coach: 0 },
    ]);
    expect(
      db
        .prepare('SELECT invitees_mode AS m FROM events WHERE id = ?')
        .get('e1'),
    ).toEqual({ m: 'team' });
  });

  it('une liste figée garde son mode et se remplace par la sélection', async () => {
    account('a');
    account('b');
    event('e1', { frozen: '2030-05-01T16:00' });
    invitee('e1', 'a', 'present');

    await repo.replaceInvitees('e1', 'selection', ['b'], true);

    expect(rowsOfEvent('e1')).toEqual([
      { user_id: 'b', status: null, set_by_coach: 0 },
    ]);
    expect(
      db
        .prepare('SELECT invitees_mode AS m FROM events WHERE id = ?')
        .get('e1'),
    ).toEqual({ m: 'team' });
  });

  it('30 sélectionnés se remplacent sans dépasser 100 paramètres', async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `p${i}`);
    for (const id of ids) account(id);
    event('e1', { mode: 'selection' });
    const binds: number[] = [];
    const real = d1.prepare.bind(d1);
    vi.spyOn(d1, 'prepare').mockImplementation((sql: string) => {
      const statement = real(sql);
      const bind = statement.bind.bind(statement);
      statement.bind = (...values: unknown[]) => {
        binds.push(values.length);
        return bind(...values);
      };
      return statement;
    });

    await repo.replaceInvitees('e1', 'selection', ids, false);

    expect(rowsOfEvent('e1')).toHaveLength(30);
    expect(binds.length).toBeGreaterThan(0);
    expect(Math.max(...binds)).toBeLessThanOrEqual(100);
  });

  it('replaceSeriesInvitees ne touche que les séances non lancées à partir de la date', async () => {
    account('a');
    event('past', { series: 's', startsAt: '2030-05-01T18:00' });
    event('next', { series: 's', startsAt: '2030-05-08T18:00' });
    event('done', {
      series: 's',
      startsAt: '2030-05-15T18:00',
      launched: '2030-05-01T10:00',
    });

    await repo.replaceSeriesInvitees(
      's',
      '2030-05-08T00:00',
      'selection',
      ['a'],
      '2030-05-02T10:00',
    );

    expect(rowsOfEvent('past')).toEqual([]);
    expect(rowsOfEvent('done')).toEqual([]);
    expect(rowsOfEvent('next')).toHaveLength(1);
    expect(
      db
        .prepare('SELECT id FROM events WHERE invitees_mode = ?')
        .all('selection'),
    ).toEqual([{ id: 'next' }]);
  });

  it('replaceSeriesInvitees laisse intacte une séance passée, figée, jamais lancée', async () => {
    account('a');
    account('b');
    event('old', {
      series: 's',
      startsAt: '2030-05-01T18:00',
      frozen: '2030-05-01T18:00',
    });
    invitee('old', 'a', 'present');
    event('next', { series: 's', startsAt: '2030-05-15T18:00' });

    // From a session before `old`, on 8 May: `old` has started meanwhile.
    await repo.replaceSeriesInvitees(
      's',
      '2030-04-24T18:00',
      'selection',
      ['b'],
      '2030-05-08T10:00',
    );

    expect(rowsOfEvent('old')).toEqual([
      { user_id: 'a', status: 'present', set_by_coach: 0 },
    ]);
    expect(rowsOfEvent('next')).toEqual([
      { user_id: 'b', status: null, set_by_coach: 0 },
    ]);
    expect(
      db
        .prepare('SELECT id, invitees_mode AS mode FROM events ORDER BY id')
        .all(),
    ).toEqual([
      { id: 'next', mode: 'selection' },
      { id: 'old', mode: 'team' },
    ]);

    await repo.replaceSeriesInvitees(
      's',
      '2030-04-24T18:00',
      'team',
      [],
      '2030-05-08T10:00',
    );
    expect(rowsOfEvent('old')).toHaveLength(1);
  });

  it('replaceSeriesInvitees en mode équipe garde les états, retire les lignes vides, épargne lancées et figées', async () => {
    account('a');
    account('b');
    event('next', {
      series: 's',
      startsAt: '2030-05-15T18:00',
      mode: 'selection',
    });
    invitee('next', 'a', 'present');
    invitee('next', 'b', null);
    event('launched', {
      series: 's',
      startsAt: '2030-05-22T18:00',
      mode: 'selection',
      launched: '2030-05-01T10:00',
    });
    invitee('launched', 'b', null);
    event('frozen', {
      series: 's',
      startsAt: '2030-05-29T18:00',
      mode: 'selection',
      frozen: '2030-05-01T10:00',
    });
    invitee('frozen', 'b', null);

    await repo.replaceSeriesInvitees(
      's',
      '2030-05-08T00:00',
      'team',
      [],
      '2030-05-08T10:00',
    );

    expect(rowsOfEvent('next')).toEqual([
      { user_id: 'a', status: 'present', set_by_coach: 0 },
    ]);
    expect(rowsOfEvent('launched')).toHaveLength(1);
    expect(rowsOfEvent('frozen')).toHaveLength(1);
    expect(
      db
        .prepare('SELECT id, invitees_mode AS mode FROM events ORDER BY id')
        .all(),
    ).toEqual([
      { id: 'frozen', mode: 'selection' },
      { id: 'launched', mode: 'selection' },
      { id: 'next', mode: 'team' },
    ]);
  });

  it('resetStatuses efface les réponses des évènements donnés', async () => {
    account('a');
    event('e1');
    event('e2');
    invitee('e1', 'a', 'present');
    invitee('e2', 'a', 'present');

    await repo.resetStatuses(['e1']);

    expect(rowsOfEvent('e1')).toEqual([
      { user_id: 'a', status: null, set_by_coach: 0 },
    ]);
    expect(rowsOfEvent('e2')[0]).toMatchObject({ status: 'present' });
  });

  it('eventsWithStatuses rend les évènements lancés de la fenêtre, commencés compris, ayant un état', async () => {
    account('a');
    const launched = '2030-01-01T10:00';
    event('ok', { startsAt: '2030-05-01T18:00', launched });
    event('started', { startsAt: '2030-04-01T00:00', launched });
    event('past', { startsAt: '2030-03-01T18:00', launched });
    event('later', { startsAt: '2030-09-01T18:00', launched });
    event('unlaunched', { startsAt: '2030-05-02T18:00' });
    event('empty', { startsAt: '2030-05-03T18:00', launched });
    for (const id of ['ok', 'started', 'past', 'later', 'unlaunched']) {
      invitee(id, 'a', 'present');
    }
    invitee('empty', 'a', null);

    const ids = await repo.eventsWithStatuses(
      '2030-04-01T00:00',
      '2030-06-01T00:00',
    );

    expect([...ids].sort()).toEqual(['ok', 'started']);
  });

  it('rowsOf par fenêtre ne rend que les comptes demandés', async () => {
    account('a');
    account('b');
    account('c');
    event('in', { startsAt: '2030-05-01T18:00' });
    event('out', { startsAt: '2030-08-01T18:00' });
    invitee('in', 'a', 'present');
    invitee('in', 'b', 'absent');
    invitee('in', 'c', 'present');
    invitee('out', 'a', 'present');

    const rows = await repo.rowsOf(['a', 'b'], {
      from: '2030-04-01T00:00',
      to: '2030-06-01T00:00',
    });

    expect([...rows.keys()]).toEqual(['in']);
    expect([...(rows.get('in')?.keys() ?? [])].sort()).toEqual(['a', 'b']);
    const one = await repo.rowsOf(['a'], { eventId: 'out' });
    expect(one.get('out')?.get('a')).toBe('present');
  });

  it('teamPlayers rend les joueurs de l’équipe, par prénom', async () => {
    account('b', { played: ['t1'] });
    account('a', { played: ['t1'] });
    account('x', { roles: ['coach'], played: ['t1'] });
    account('o', { played: ['t2'] });

    expect((await repo.teamPlayers('t1')).map((p) => p.userId)).toEqual([
      'a',
      'b',
    ]);
  });

  it('launchedUpcomingOfTeams rend les évènements lancés, à venir, en mode équipe, non figés', async () => {
    const launched = '2030-01-01T10:00';
    event('ok', { launched, startsAt: '2030-05-02T18:00' });
    event('frozen', { launched, frozen: '2030-03-01T18:00' });
    event('ok2', { launched, startsAt: '2030-05-01T18:00' });
    event('past', { launched, startsAt: '2030-03-01T18:00' });
    event('sel', { launched, mode: 'selection' });
    event('unlaunched');
    event('other', { launched, team: 't2' });

    const due = await repo.launchedUpcomingOfTeams(
      ['t1'],
      '2030-04-01T00:00',
      10,
    );
    expect(due.map((e) => e.id)).toEqual(['ok2', 'ok']);
    expect(due[0]).toEqual({
      id: 'ok2',
      teamId: 't1',
      type: 'entrainement',
      startsAt: '2030-05-01T18:00',
    });
    expect(
      await repo.launchedUpcomingOfTeams(['t1'], '2030-04-01T00:00', 1),
    ).toHaveLength(1);
  });
});
