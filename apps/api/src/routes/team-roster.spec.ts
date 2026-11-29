import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

describe('GET /api/teams/:id/effectif (accounts, coaches of the team only)', () => {
  let h: SqliteHarness;

  const get = async (user: string, teamId: string) => {
    await h.loginAs(user);
    return h.request(`/api/teams/${teamId}/effectif`);
  };

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.team('t2', 'U12');
    h.seed.team('t3', 'U9');
    h.seed.account({ id: 'coach1', roles: ['coach'], coached: ['t1', 't3'] });
    h.seed.account({ id: 'coach2', roles: ['coach'], coached: ['t2'] });
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    h.seed.account({ id: 'norole', roles: [] });
    // Kept its `user_teams` row but lost the `coach` role.
    h.seed.account({ id: 'ex-coach', roles: [], coached: ['t1'] });
    h.seed.account({
      id: 'p-luc',
      firstName: 'Luc',
      lastName: 'Etchart',
      birthDate: '2015-03-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'p-anne',
      firstName: 'Anne',
      lastName: 'Bidart',
      birthDate: '1990-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    // Namesake with a greater id: the order must stay stable.
    h.seed.account({
      id: 'p-anne2',
      firstName: 'Anne',
      lastName: 'Bidart',
      birthDate: '1991-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'p-t2', roles: ['joueur'], played: ['t2'] });
    h.seed.account({ id: 'played-norole', roles: [], played: ['t1'] });
  });

  it('un coach de l’équipe lit les comptes joueurs, triés par prénom, nom puis id', async () => {
    const res = await get('coach1', 't1');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { team: { id: string } };
    expect(body.team.id).toBe('t1');
    expect(body).toMatchObject({
      players: [
        { id: 'p-anne', firstName: 'Anne', lastName: 'Bidart', isMinor: false },
        {
          id: 'p-anne2',
          firstName: 'Anne',
          lastName: 'Bidart',
          isMinor: false,
        },
        { id: 'p-luc', firstName: 'Luc', lastName: 'Etchart', isMinor: true },
      ],
    });
    expect(
      (body as unknown as { players: object[] }).players.map((p) =>
        Object.keys(p).sort(),
      ),
    ).toEqual(Array(3).fill(['firstName', 'id', 'isMinor', 'lastName']));
  });

  it('une équipe sans joueur renvoie une liste vide', async () => {
    const res = await get('coach1', 't3');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { players: unknown[] }).players).toEqual([]);
  });

  it('un coach d’une autre équipe reçoit 404 « Équipe introuvable. »', async () => {
    const res = await get('coach2', 't1');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Équipe introuvable.' },
    });
  });

  it('bureau-admin sans coach, compte sans rôle et ancien coach reçoivent 404', async () => {
    for (const user of ['admin', 'norole', 'ex-coach']) {
      expect((await get(user, 't1')).status).toBe(404);
    }
  });

  it('une équipe inconnue renvoie 404', async () => {
    expect((await get('coach1', 'inconnue')).status).toBe(404);
  });

  it('un anonyme reçoit 401', async () => {
    expect((await h.request('/api/teams/t1/effectif')).status).toBe(401);
  });
});
