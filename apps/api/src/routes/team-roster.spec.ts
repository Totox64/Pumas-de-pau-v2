import { ageAt } from '@pumas/shared-contracts';
import { vi } from 'vitest';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

/** Sorted keys of a roster player: never the birth date nor the address. */
const PLAYER_KEYS = [
  'age',
  'email',
  'emergencyContacts',
  'firstName',
  'id',
  'isMinor',
  'lastName',
  'licenceNumber',
  'parents',
  'phone',
  'playedTeams',
];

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
    ).toEqual(Array(3).fill(PLAYER_KEYS));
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

  it('un joueur expose son téléphone et ses contacts effectifs, sans adresse', async () => {
    h.seed.account({
      id: 'kid',
      firstName: 'Kim',
      birthDate: '2015-05-05',
      roles: ['joueur'],
      played: ['t1'],
      contactDetails: {
        phone: '0612345678',
        address: { street: '1 rue X', postalCode: '64100', city: 'Bayonne' },
        enteredContacts: [{ name: 'Tata Jo', phone: '0611111111' }],
      },
    });
    h.seed.account({
      id: 'mum',
      firstName: 'Mia',
      lastName: 'Mère',
      roles: [],
      contactDetails: {
        phone: '0622222222',
        address: null,
        enteredContacts: [],
      },
    });
    h.seed.link('kid', 'mum');
    const res = await get('coach1', 't1');
    const { players } = (await res.json()) as {
      players: Record<string, unknown>[];
    };
    const kid = players.find((p) => p['id'] === 'kid');
    expect(kid).toMatchObject({
      phone: '0612345678',
      emergencyContacts: [
        { name: 'Tata Jo', phone: '0611111111', parentId: null },
        { name: 'Mia Mère', phone: '0622222222', parentId: 'mum' },
      ],
    });
    expect(Object.keys(kid ?? {}).sort()).toEqual(PLAYER_KEYS);
    expect(JSON.stringify(players)).not.toContain('rue X');
  });

  it('un joueur expose sa licence, son âge, son email et ses équipes jouées triées par nom', async () => {
    h.seed.account({
      id: 'kid',
      birthDate: '2012-06-01',
      email: 'kid@x.fr',
      licenceNumber: 2614587,
      roles: ['joueur'],
      played: ['t3', 't1'],
    });
    const { players } = (await (await get('coach1', 't1')).json()) as {
      players: Record<string, unknown>[];
    };
    expect(players.find((p) => p['id'] === 'kid')).toMatchObject({
      licenceNumber: 2614587,
      age: ageAt('2012-06-01'),
      email: 'kid@x.fr',
      playedTeams: [
        { id: 't1', name: 'U15' },
        { id: 't3', name: 'U9' },
      ],
    });
  });

  it('un joueur sans accès a un email nul', async () => {
    h.seed.account({
      id: 'kid',
      email: null,
      roles: ['joueur'],
      played: ['t1'],
    });
    const { players } = (await (await get('coach1', 't1')).json()) as {
      players: Record<string, unknown>[];
    };
    expect(players.find((p) => p['id'] === 'kid')).toMatchObject({
      email: null,
      licenceNumber: null,
    });
  });

  it('expose les parents effectifs avec email et téléphone, jamais leur adresse', async () => {
    h.seed.account({
      id: 'kid',
      birthDate: '2015-05-05',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'mum',
      firstName: 'Mia',
      lastName: 'Mère',
      email: 'mum@x.fr',
      contactDetails: {
        phone: '0622222222',
        address: { street: '9 rue Y', postalCode: '64000', city: 'Pau' },
        enteredContacts: [],
      },
    });
    h.seed.account({
      id: 'dad',
      firstName: 'Paul',
      lastName: 'Père',
      email: null,
    });
    h.seed.link('kid', 'mum');
    h.seed.link('kid', 'dad');
    const { players } = (await (await get('coach1', 't1')).json()) as {
      players: Record<string, unknown>[];
    };
    expect(players.find((p) => p['id'] === 'kid')?.['parents']).toEqual([
      {
        id: 'mum',
        firstName: 'Mia',
        lastName: 'Mère',
        email: 'mum@x.fr',
        phone: '0622222222',
      },
      {
        id: 'dad',
        firstName: 'Paul',
        lastName: 'Père',
        email: null,
        phone: null,
      },
    ]);
    const text = JSON.stringify(players);
    expect(text).not.toContain('rue Y');
    expect(text).not.toContain('birthDate');
  });

  it('un majeur avec accès n’a aucun parent', async () => {
    h.seed.account({
      id: 'adult',
      birthDate: '1990-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'mum', email: 'mum@x.fr' });
    h.seed.link('adult', 'mum');
    const { players } = (await (await get('coach1', 't1')).json()) as {
      players: Record<string, unknown>[];
    };
    expect(players.find((p) => p['id'] === 'adult')?.['parents']).toEqual([]);
  });

  it('ne met rien en cache', async () => {
    const res = await get('coach1', 't1');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('un joueur sans coordonnées a un téléphone nul et aucun contact', async () => {
    const { players } = (await (await get('coach1', 't1')).json()) as {
      players: { id: string; phone: unknown; emergencyContacts: unknown }[];
    };
    expect(players.find((p) => p.id === 'p-luc')).toMatchObject({
      phone: null,
      emergencyContacts: [],
    });
  });

  it('le nombre de requêtes ne dépend pas du nombre de joueurs', async () => {
    const count = async (n: number) => {
      const local = await sqliteHarness();
      local.seed.team('t1', 'U15');
      local.seed.team('t2', 'U12');
      local.seed.account({ id: 'c', roles: ['coach'], coached: ['t1'] });
      for (let i = 0; i < n; i++) {
        local.seed.account({
          id: `k${i}`,
          birthDate: '2015-01-01',
          roles: ['joueur'],
          played: ['t1', 't2'],
        });
        local.seed.account({
          id: `m${i}`,
          roles: [],
          contactDetails: {
            phone: '0622222222',
            address: null,
            enteredContacts: [],
          },
        });
        local.seed.link(`k${i}`, `m${i}`);
      }
      await local.loginAs('c');
      const prepare = vi.spyOn(local.env.DB, 'prepare');
      const res = await local.request('/api/teams/t1/effectif');
      expect(res.status).toBe(200);
      return prepare.mock.calls.length;
    };
    expect(await count(10)).toBe(await count(1));
  });
});

describe('GET /api/events/teams/:id/joueurs (unchanged)', () => {
  it('ne contient ni téléphone ni contacts d’urgence', async () => {
    const h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.account({ id: 'coach', roles: ['coach'], coached: ['t1'] });
    h.seed.account({
      id: 'p1',
      roles: ['joueur'],
      played: ['t1'],
      contactDetails: {
        phone: '0612345678',
        address: null,
        enteredContacts: [],
      },
    });
    await h.loginAs('coach');
    const res = await h.request('/api/events/teams/t1/joueurs');
    expect(res.status).toBe(200);
    const text = JSON.stringify(await res.json());
    expect(text).not.toContain('phone');
    expect(text).not.toContain('emergencyContacts');
  });
});
