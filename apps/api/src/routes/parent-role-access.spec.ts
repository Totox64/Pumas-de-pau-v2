/**
 * What the `parent` role alone does not open, through the real app on the real
 * statements (`sqliteHarness`). The shop it opens is covered by `shop.spec.ts`,
 * the events by `other-events-access.spec.ts`.
 */
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

let h: SqliteHarness;

beforeEach(async () => {
  h = await sqliteHarness();
  h.seed.team('t-u13', 'U13');
  h.seed.account({ id: 'parent-only', roles: ['parent'] });
  h.seed.account({ id: 'parent-of-player', roles: ['parent'] });
  h.seed.account({
    id: 'child',
    roles: ['joueur'],
    played: ['t-u13'],
    birthDate: '2015-01-01',
  });
  h.seed.link('child', 'parent-of-player');
  // A team has statistics only once it follows a championship.
  h.db.exec(
    `INSERT INTO followed_championships (id, team_id, event_slug, wbsc_team_id, name, team_name, season, created_at)
     VALUES ('champ', 't-u13', 'slug', '1', 'R1', 'Pumas', '2027', '2027-01-01T10:00')`,
  );
});

afterEach(async () => {
  await h.flush();
  h.db.close();
});

async function call(as: string, path: string, method = 'GET') {
  await h.loginAs(as);
  return h.request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: method === 'GET' || method === 'DELETE' ? undefined : '{}',
  });
}

describe.each(['parent-only', 'parent-of-player'])(
  'rôle « Parent » (%s)',
  (who) => {
    it.each([
      ['GET', '/api/users'],
      ['PUT', '/api/users/child'],
      ['DELETE', '/api/users/child'],
      ['PUT', '/api/users/child/diplomas'],
      ['GET', '/api/categories'],
      ['POST', '/api/categories'],
      ['GET', '/api/teams'],
      ['POST', '/api/teams'],
      ['PUT', '/api/teams/t-u13'],
      ['DELETE', '/api/teams/t-u13'],
      ['GET', '/api/officiels'],
      ['GET', '/api/expense-reports'],
      ['POST', '/api/expense-reports'],
      ['GET', '/api/championnats-suivis'],
      ['GET', '/api/partners'],
    ])('%s %s : 403', async (method, path) => {
      expect((await call(who, path, method)).status).toBe(403);
    });

    it('ne lit pas l’effectif d’une équipe', async () => {
      expect((await call(who, '/api/teams/t-u13/effectif')).status).toBe(404);
    });
  },
);

describe('présences et statistiques', () => {
  const rates = '/api/presences/taux?from=2027-01-01&to=2027-01-31';

  async function read(as: string, path: string) {
    const res = await call(as, path);
    expect(res.status).toBe(200);
    return res.json() as Promise<Record<string, unknown[]>>;
  }

  it('rien par le seul rôle', async () => {
    expect((await read('parent-only', rates))['teams']).toEqual([]);
    expect(
      (await read('parent-only', '/api/stats/destinations'))['destinations'],
    ).toEqual([]);
  });

  it('ceux de l’enfant joueur restent ouverts', async () => {
    expect((await read('parent-of-player', rates))['teams']).not.toEqual([]);
    expect(
      (await read('parent-of-player', '/api/stats/destinations'))[
        'destinations'
      ],
    ).not.toEqual([]);
  });
});
