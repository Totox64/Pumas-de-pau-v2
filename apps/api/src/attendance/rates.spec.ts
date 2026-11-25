import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { loadRates, rateScopes } from './rates';
import type { CallerAccess } from '../evenements/scope';

const NOW = '2026-11-21T12:00';
const PERIOD = { from: '2026-09-01', to: '2026-11-21' };
const FROZEN = '2026-10-31T12:00';

describe('rateScopes', () => {
  const base: CallerAccess = {
    userId: 'me',
    teamScope: 'all',
    coachedTeamIds: new Set(),
    playedTeamIds: new Set(),
    children: [],
    officialsAdmin: false,
    official: null,
  };
  it('ne donne rien au bureau non coach, même avec teamScope all', () => {
    expect(rateScopes(base).size).toBe(0);
  });
  it('coach = tous ; joueur et enfants = leurs comptes ; le coach l’emporte', () => {
    const scopes = rateScopes({
      ...base,
      coachedTeamIds: new Set(['t1']),
      playedTeamIds: new Set(['t1', 't2']),
      children: [
        {
          id: 'kid',
          firstName: 'Kid',
          hasAccess: true,
          playedTeamIds: new Set(['t2']),
        },
      ],
    });
    expect(scopes.get('t1')).toBe('all');
    expect(scopes.get('t2')).toEqual(new Set(['me', 'kid']));
  });
});

describe('loadRates — SQL réel', () => {
  let h: SqliteHarness;
  const rates = (scopes: Parameters<typeof loadRates>[1], period = PERIOD) =>
    loadRates(h.env.DB, scopes, period, NOW);
  const all = new Map([['t1', 'all' as const]]);

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'U12');
    h.seed.team('t2', 'U15');
    for (const [id, first] of [
      ['p1', 'Ann'],
      ['p2', 'Bob'],
      ['p3', 'Cid'],
    ])
      h.seed.account({
        id,
        firstName: first,
        roles: ['joueur'],
        played: ['t1'],
      });
  });

  function frozenEvent(
    id: string,
    startsAt: string,
    type: 'entrainement' | 'match',
    statuses: Record<string, 'present' | 'absent' | null>,
  ) {
    h.seed.event({ id, teamId: 't1', type, startsAt, frozenAt: FROZEN });
    for (const [user, status] of Object.entries(statuses))
      h.seed.invitee(id, user, status);
  }
  const ann = async () => (await rates(all))[0].rows[0];

  it('deux taux séparés, sans réponse compté à part', async () => {
    frozenEvent('e1', '2026-10-01T18:00', 'entrainement', { p1: 'present' });
    frozenEvent('e2', '2026-10-02T18:00', 'entrainement', { p1: 'present' });
    frozenEvent('e3', '2026-10-03T18:00', 'entrainement', { p1: 'absent' });
    frozenEvent('e4', '2026-10-04T18:00', 'entrainement', { p1: null });
    frozenEvent('e5', '2026-10-05T18:00', 'match', { p1: 'present' });
    const [team] = await rates(all);
    expect(team.trainings).toBe(4);
    expect(team.matches).toBe(1);
    expect(team.rows[0].training).toEqual({
      counted: 4,
      present: 2,
      absent: 1,
      unanswered: 1,
    });
    expect(team.rows[0].match).toEqual({
      counted: 1,
      present: 1,
      absent: 0,
      unanswered: 0,
    });
  });

  it('un évènement à venir, non figé ou hors période n’est pas compté', async () => {
    frozenEvent('e1', '2026-10-01T18:00', 'entrainement', { p1: 'present' });
    frozenEvent('e2', '2026-12-01T18:00', 'entrainement', { p1: 'present' });
    h.seed.event({ id: 'e3', teamId: 't1', startsAt: '2026-10-02T18:00' });
    h.seed.invitee('e3', 'p1', 'present');
    frozenEvent('e4', '2026-08-31T18:00', 'entrainement', { p1: 'present' });
    expect((await ann()).training.counted).toBe(1);
  });

  it('l’en-tête ne compte pas un évènement figé sans invité (figé par la migration)', async () => {
    frozenEvent('e1', '2026-10-01T18:00', 'entrainement', { p1: 'present' });
    frozenEvent('legacy', '2026-10-02T18:00', 'entrainement', {});
    frozenEvent('legacy-match', '2026-10-03T18:00', 'match', {});

    const [team] = await rates(all);

    expect(team.trainings).toBe(1);
    expect(team.matches).toBe(0);
  });

  it('compte un évènement du dernier jour de la période, pas du lendemain', async () => {
    frozenEvent('e1', '2026-10-31T23:30', 'entrainement', { p1: 'present' });
    frozenEvent('e2', '2026-11-01T00:00', 'entrainement', { p1: 'present' });
    const [team] = await rates(all, { from: '2026-10-01', to: '2026-10-31' });
    expect(team.rows[0].training.counted).toBe(1);
  });

  it('l’état compté est l’état final, correction du coach comprise', async () => {
    frozenEvent('e1', '2026-10-01T18:00', 'entrainement', { p1: 'absent' });
    h.db
      .prepare(
        `UPDATE event_invitees SET status = 'present', set_by_coach = 1 WHERE event_id = 'e1'`,
      )
      .run();
    expect((await ann()).training).toMatchObject({ present: 1, absent: 0 });
  });

  it('un joueur absent de la liste figée n’est pas compté pour cet évènement', async () => {
    frozenEvent('e1', '2026-10-01T18:00', 'entrainement', {
      p1: 'present',
      p2: 'present',
    });
    frozenEvent('e2', '2026-10-02T18:00', 'entrainement', { p1: 'present' });
    const [team] = await rates(all);
    expect(team.trainings).toBe(2);
    expect(team.rows.map((r) => r.training.counted)).toEqual([2, 1, 0]);
  });

  it('un joueur sans évènement compté a des compteurs à zéro', async () => {
    const [team] = await rates(all);
    expect(team.rows).toHaveLength(3);
    expect(team.rows[0].training.counted).toBe(0);
    expect(team.rows[0].match.counted).toBe(0);
  });

  it('un joueur parti garde ses présences passées dans l’historique de l’équipe sans y apparaître', async () => {
    frozenEvent('e1', '2026-10-01T18:00', 'entrainement', {
      p1: 'present',
      p2: 'absent',
    });
    h.db.prepare(`DELETE FROM user_played_teams WHERE user_id = 'p2'`).run();
    const [team] = await rates(all);
    expect(team.trainings).toBe(1);
    expect(team.rows.map((r) => r.userId)).toEqual(['p1', 'p3']);
    expect(team.rows[0].training).toMatchObject({ counted: 1, present: 1 });
  });

  it('trie les équipes par nom et les lignes par prénom puis nom', async () => {
    h.seed.account({
      id: 'p4',
      firstName: 'Ann',
      lastName: 'Zed',
      roles: ['joueur'],
      played: ['t2'],
    });
    h.seed.account({
      id: 'p5',
      firstName: 'Ann',
      lastName: 'Abel',
      roles: ['joueur'],
      played: ['t2'],
    });
    const teams = await rates(
      new Map([
        ['t2', 'all'],
        ['t1', 'all'],
      ]),
    );
    expect(teams.map((t) => t.team.name)).toEqual(['U12', 'U15']);
    expect(teams[1].rows.map((r) => r.userId)).toEqual(['p5', 'p4']);
  });

  it('limite les lignes aux comptes du périmètre', async () => {
    const [team] = await rates(new Map([['t1', new Set(['p2'])]]));
    expect(team.rows.map((r) => r.userId)).toEqual(['p2']);
  });

  it('un compte sans rôle joueur n’est pas une ligne', async () => {
    h.db.prepare(`DELETE FROM user_roles WHERE user_id = 'p3'`).run();
    const [team] = await rates(all);
    expect(team.rows.map((r) => r.userId)).toEqual(['p1', 'p2']);
  });
});
