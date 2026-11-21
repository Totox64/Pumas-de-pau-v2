import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import type { AttendanceRatesResponse } from '@pumas/shared-contracts';

const QUERY = '/api/presences/taux?from=2026-09-01&to=2026-11-01';

describe('GET /api/presences/taux', () => {
  let h: SqliteHarness;
  const get = async (user: string, path = QUERY) => {
    await h.loginAs(user);
    return h.request(path);
  };
  const ids = async (user: string) => {
    const res = await get(user);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AttendanceRatesResponse;
    return body.teams.map((t) => [t.team.id, t.rows.map((r) => r.userId)]);
  };

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'U12');
    h.seed.team('t2', 'U15');
    h.seed.account({
      id: 'p1',
      firstName: 'Ann',
      roles: ['joueur'],
      played: ['t1', 't2'],
    });
    h.seed.account({
      id: 'p2',
      firstName: 'Bob',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'p3',
      firstName: 'Cid',
      roles: ['joueur'],
      played: ['t2'],
    });
    h.seed.account({ id: 'coach', roles: ['coach'], coached: ['t1'] });
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    h.seed.account({
      id: 'kid',
      birthDate: '2016-01-01',
      roles: ['joueur'],
      played: ['t1', 't2'],
    });
    h.seed.account({ id: 'dad', roles: [] });
    h.seed.link('kid', 'dad');
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      startsAt: '2026-10-01T18:00',
      frozenAt: '2026-10-01T18:00',
    });
    h.seed.invitee('e1', 'p1', 'present');
  });

  it('un coach voit tous les joueurs actuels de ses équipes coachées, pas ceux d’une autre', async () => {
    expect(await ids('coach')).toEqual([['t1', ['p1', 'p2', 'kid']]]);
  });

  it('un joueur de deux équipes voit sa seule ligne dans chacune, calculée sur cette équipe', async () => {
    expect(await ids('p1')).toEqual([
      ['t1', ['p1']],
      ['t2', ['p1']],
    ]);
    const body = (await (await get('p1')).json()) as AttendanceRatesResponse;
    expect(body.teams[0].rows[0].training.counted).toBe(1);
    expect(body.teams[1].rows[0].training.counted).toBe(0);
  });

  it('un parent voit la ligne de chacun de ses enfants joueurs, par équipe', async () => {
    expect(await ids('dad')).toEqual([
      ['t1', ['kid']],
      ['t2', ['kid']],
    ]);
  });

  it('un bureau admin non coach ne voit aucune ligne', async () => {
    const res = await get('admin');
    expect(await res.json()).toEqual({ teams: [] });
  });

  it('refuse sans session', async () => {
    h = await sqliteHarness();
    expect((await h.request(QUERY)).status).toBe(401);
  });

  it.each([
    ['from > to', '?from=2026-11-02&to=2026-11-01'],
    ['date irréelle', '?from=2026-02-30&to=2026-11-01'],
    ['fenêtre de 401 jours', '?from=2026-01-01&to=2027-02-05'],
    ['paramètres absents', ''],
  ])('période invalide : %s', async (_label, query) => {
    const res = await get('coach', `/api/presences/taux${query}`);
    expect(res.status).toBe(400);
  });

  it('accepte une fenêtre de 400 jours', async () => {
    const res = await get(
      'coach',
      '/api/presences/taux?from=2026-01-01&to=2027-02-04',
    );
    expect(res.status).toBe(200);
  });
});
