import { vi } from 'vitest';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

vi.mock('../push/send', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../push/send')>()),
  drainOutbox: vi.fn(async () => ({
    claimed: 0,
    delivered: 0,
    retried: 0,
    abandoned: 0,
  })),
}));

/** 10:00 club time on 1 December. */
const NOW = '2026-12-01T09:00:00.000Z';
const LAUNCHED = '2026-11-25T10:00';

describe('convocation regroupée à l’arrivée dans une équipe', () => {
  let h: SqliteHarness;

  const update = async (
    actor: string,
    id: string,
    body: Record<string, unknown>,
  ) => {
    await h.loginAs(actor);
    const res = await h.request(`/api/users/${id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Prénom',
        lastName: 'Nom',
        birthDate: '2000-01-01',
        licenceNumber: null,
        teamIds: [],
        roles: ['joueur'],
        ...body,
      }),
    });
    await h.flush();
    return res;
  };
  const launched = (id: string, startsAt: string, extra = {}) =>
    h.seed.event({
      id,
      teamId: 't1',
      startsAt,
      launchedAt: LAUNCHED,
      ...extra,
    });
  const outbox = () =>
    h.outbox().map((o) => [o.userId, o.notification.title, o.notification.url]);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.team('t2', 'U12');
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    h.seed.account({ id: 'p1', roles: ['joueur'], played: ['t2'] });
    h.seed.subscription('admin');
    h.seed.subscription('p1');
  });
  afterEach(() => vi.useRealTimers());

  it('un joueur qui rejoint une équipe reçoit une seule convocation pour ses évènements lancés', async () => {
    launched('e1', '2026-12-05T18:00');
    launched('e2', '2026-12-06T18:00');
    launched('e3', '2026-12-07T18:00');
    const res = await update('admin', 'p1', { playedTeamIds: ['t1', 't2'] });
    expect(res.status).toBe(200);
    const rows = h.outbox();
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe('p1');
    expect(rows[0].notification.title).toBe('3 convocations');
  });

  it('un seul évènement lancé : la convocation de cet évènement', async () => {
    launched('e1', '2026-12-05T18:00');
    await update('admin', 'p1', { playedTeamIds: ['t1'] });
    const [row] = h.outbox();
    expect(row.notification.title).toBe('Convocation');
    expect(row.notification.url).toContain('e1');
  });

  it('les évènements en sélection, non lancés ou commencés ne comptent pas', async () => {
    launched('sel', '2026-12-05T18:00', { mode: 'selection' });
    h.seed.event({ id: 'new', teamId: 't1', startsAt: '2026-12-05T18:00' });
    launched('past', '2026-12-01T09:00');
    await update('admin', 'p1', { playedTeamIds: ['t1'] });
    expect(outbox()).toEqual([]);
  });

  it('un enfant sans accès : ses parents sont convoqués', async () => {
    h.seed.account({
      id: 'kid',
      email: null,
      birthDate: '2014-01-01',
      roles: [],
    });
    h.seed.account({ id: 'dad', roles: [] });
    h.seed.link('kid', 'dad');
    h.seed.subscription('kid');
    h.seed.subscription('dad');
    launched('e1', '2026-12-05T18:00');
    await update('admin', 'kid', {
      birthDate: '2014-01-01',
      playedTeamIds: ['t1'],
    });
    expect(outbox().map((o) => o[0])).toEqual(['dad']);
  });

  it('quitter une équipe ou perdre le rôle ne notifie personne et sort le joueur des listes à venir', async () => {
    h.seed.account({ id: 'p9', roles: ['joueur'], played: ['t1'] });
    h.seed.subscription('p9');
    launched('e1', '2026-12-05T18:00');
    launched('old', '2026-11-20T18:00', { frozenAt: '2026-11-20T18:00' });
    h.seed.invitee('old', 'p9', 'present');
    await update('admin', 'p9', { playedTeamIds: [] });
    expect(outbox()).toEqual([]);
    const invitees = h.db
      .prepare('SELECT event_id FROM event_invitees WHERE user_id = ?')
      .all('p9');
    expect(invitees).toEqual([{ event_id: 'old' }]);
    const live = h.db
      .prepare(
        `SELECT 1 FROM user_played_teams WHERE user_id = 'p9' AND team_id = 't1'`,
      )
      .all();
    expect(live).toEqual([]);

    await update('admin', 'p1', { roles: [] });
    expect(outbox()).toEqual([]);
  });

  it('le bureau qui s’attribue une équipe reçoit sa convocation', async () => {
    h.db.exec(
      `INSERT INTO user_roles (user_id, role) VALUES ('admin', 'joueur')`,
    );
    launched('e1', '2026-12-05T18:00');
    await update('admin', 'admin', {
      roles: ['bureau-admin', 'joueur'],
      playedTeamIds: ['t1'],
    });
    expect(outbox()).toEqual([
      ['admin', 'Convocation', expect.stringContaining('e1')],
    ]);
  });

  it('un compte qui reçoit le rôle joueur avec une équipe déjà portée est convoqué', async () => {
    h.seed.account({ id: 'p2', roles: [], played: ['t1'] });
    h.seed.subscription('p2');
    launched('e1', '2026-12-05T18:00');
    await update('admin', 'p2', { roles: ['joueur'], playedTeamIds: ['t1'] });
    expect(outbox()).toEqual([
      ['p2', 'Convocation', expect.stringContaining('e1')],
    ]);
  });
});
