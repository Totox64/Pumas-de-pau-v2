import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { fakeWbsc, fixture } from '../federation-stats/testing/fake-wbsc';
import { teamPageUrl } from '../federation-stats/wbsc-client';

const SLUG = '2026-nouvelle-aquitaine-championnat-r1-baseball';
const TEAM_URL = `https://ffbs.wbsc.org/fr/events/${SLUG}/teams/42023`;
const pageKey = (ref: { eventSlug: string; wbscTeamId: string }) => {
  const u = teamPageUrl(ref);
  return u.pathname + u.search;
};

describe('championnats suivis (bureau-admin)', () => {
  let h: SqliteHarness;
  let wbsc: ReturnType<typeof fakeWbsc>;

  const count = (table: string) =>
    (h.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number })
      .n;
  const follow = async (url: string, teamId = 't1') =>
    h.request(`/api/teams/${teamId}/championnats`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    });

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'Baseball');
    h.seed.team('t2', 'Softball');
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    h.seed.account({ id: 'coach', roles: ['coach'], coached: ['t1'] });
    h.seed.account({ id: 'player', roles: ['joueur'], played: ['t1'] });
    wbsc = fakeWbsc({
      [pageKey({ eventSlug: SLUG, wbscTeamId: '42023' })]:
        fixture('team-baseball.html'),
      [`/fr/events/${SLUG}/standings`]: fixture('standings.html'),
    });
  });
  afterEach(() => wbsc.restore());

  it('un bureau-admin ajoute un championnat par l’adresse de la page d’équipe : nom, équipe et saison lus sur le site', async () => {
    h.seed.account({
      id: 'p-hugo',
      firstName: 'Hugo',
      lastName: 'Arribas-Lopez',
      birthDate: '1983-05-05',
      roles: ['joueur'],
      played: ['t1'],
    });
    await h.loginAs('admin');
    const res = await follow(TEAM_URL);
    expect(res.status).toBe(201);
    const { championship } = (await res.json()) as {
      championship: Record<string, string>;
    };
    expect(championship).toEqual({
      id: expect.any(String),
      teamId: 't1',
      name: 'Nouvelle-Aquitaine Championnat R1 Baseball 2026',
      siteTeamName: 'Pumas de Pau',
      season: '2026',
    });
    expect(count('followed_championships')).toBe(1);
    const copy = h.db.prepare('SELECT key FROM stats_snapshots').all() as {
      key: string;
    }[];
    expect(copy.map((r) => r.key)).toEqual([`roster:${championship['id']}`]);
    // The automatic matching ran on the saved copy (no second site call).
    const links = h.db
      .prepare('SELECT user_id, site_row_id FROM site_player_matches')
      .all();
    expect(links).toEqual([{ user_id: 'p-hugo', site_row_id: '314672' }]);
    expect(wbsc.calls).toHaveLength(1);

    const list = await h.request('/api/championnats-suivis');
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ championships: [championship] });
  });

  it('lit toujours la page en français, même collée en /en/', async () => {
    await h.loginAs('admin');
    const res = await follow(TEAM_URL.replace('/fr/', '/en/'));
    expect(res.status).toBe(201);
    expect(wbsc.calls[0].pathname.startsWith('/fr/')).toBe(true);
  });

  it.each([
    [
      'adresse d’un autre hôte',
      `https://example.org/fr/events/${SLUG}/teams/42023`,
    ],
    ['page de classement', `https://ffbs.wbsc.org/fr/events/${SLUG}/standings`],
    ['adresse de plus de 2048 caractères', `${TEAM_URL}?q=${'x'.repeat(2048)}`],
  ])('refuse %s avec INVALID_URL', async (_label, url) => {
    await h.loginAs('admin');
    const res = await follow(url);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: {
        code: 'INVALID_URL',
        message:
          "Cette adresse n'est pas celle d'une page d'équipe sur ffbs.wbsc.org.",
      },
    });
    expect(wbsc.calls).toHaveLength(0);
    expect(count('followed_championships')).toBe(0);
  });

  it('une page du site qui n’est pas une page d’équipe ou introuvable : INVALID_URL', async () => {
    wbsc.restore();
    wbsc = fakeWbsc({
      [`/fr/events/${SLUG}/teams/1`]: fixture('standings.html'),
    });
    await h.loginAs('admin');
    expect(
      (await follow(`https://ffbs.wbsc.org/fr/events/${SLUG}/teams/1`)).status,
    ).toBe(400);
    expect(
      (await follow(`https://ffbs.wbsc.org/fr/events/${SLUG}/teams/2`)).status,
    ).toBe(400);
    expect(count('followed_championships')).toBe(0);
  });

  it('refuse une équipe inconnue avec NOT_FOUND', async () => {
    await h.loginAs('admin');
    const res = await follow(TEAM_URL, 'nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({
      error: { code: 'NOT_FOUND', message: 'Équipe introuvable.' },
    });
  });

  it('refuse un 21e championnat avec LIMIT_REACHED et un doublon avec ALREADY_FOLLOWED', async () => {
    await h.loginAs('admin');
    expect((await follow(TEAM_URL)).status).toBe(201);
    const dup = await follow(TEAM_URL.replace('/fr/', '/en/'));
    expect(dup.status).toBe(409);
    expect(await dup.json()).toMatchObject({
      error: {
        code: 'ALREADY_FOLLOWED',
        message: 'Ce championnat est déjà suivi par cette équipe.',
      },
    });
    expect(wbsc.calls).toHaveLength(1);

    for (let i = 1; i < 20; i++) {
      h.db
        .prepare(
          `INSERT INTO followed_championships (id, team_id, event_slug, wbsc_team_id, name, team_name, season, created_at)
           VALUES (?, 't1', ?, '1', 'n', 't', '2026', '2026-01-01T00:00:00.000Z')`,
        )
        .run(`c-${i}`, `slug-${i}`);
    }
    expect(count('followed_championships')).toBe(20);
    const calls = wbsc.calls.length;
    const res = await follow(`https://ffbs.wbsc.org/fr/events/other/teams/9`);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      error: {
        code: 'LIMIT_REACHED',
        message: '20 championnats suivis au plus par équipe.',
      },
    });
    expect(wbsc.calls).toHaveLength(calls);
  });

  it('site injoignable : 502 UPSTREAM_UNAVAILABLE, rien d’enregistré', async () => {
    wbsc.restore();
    wbsc = fakeWbsc({
      [pageKey({ eventSlug: SLUG, wbscTeamId: '42023' })]: () =>
        new Response('', { status: 503 }),
    });
    await h.loginAs('admin');
    const res = await follow(TEAM_URL);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Le site de la fédération ne répond pas. Réessayez plus tard.',
      },
    });
    expect(count('followed_championships')).toBe(0);
    expect(count('stats_snapshots')).toBe(0);
  });

  it('retirer un championnat efface ses rapprochements et ses copies', async () => {
    h.seed.account({
      id: 'p-hugo',
      firstName: 'Hugo',
      lastName: 'Arribas-Lopez',
      birthDate: '1983-05-05',
      roles: ['joueur'],
      played: ['t1'],
    });
    await h.loginAs('admin');
    const created = (await (await follow(TEAM_URL)).json()) as {
      championship: { id: string };
    };
    const id = created.championship.id;
    expect(count('site_player_matches')).toBe(1);

    expect(
      (
        await h.request(`/api/teams/t2/championnats/${id}`, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(404);
    expect(count('followed_championships')).toBe(1);

    const res = await h.request(`/api/teams/t1/championnats/${id}`, {
      method: 'DELETE',
    });
    expect(res.status).toBe(204);
    expect(count('followed_championships')).toBe(0);
    expect(count('site_player_matches')).toBe(0);
    expect(count('stats_snapshots')).toBe(0);
    expect(
      (
        await h.request(`/api/teams/t1/championnats/${id}`, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(404);
  });

  it('un coach, un joueur ou un visiteur n’accède pas aux championnats suivis (403/401)', async () => {
    const calls = () => [
      h.request('/api/championnats-suivis'),
      follow(TEAM_URL),
      h.request('/api/teams/t1/championnats/x', { method: 'DELETE' }),
    ];
    for (const user of ['coach', 'player']) {
      await h.loginAs(user);
      for (const res of await Promise.all(calls())) {
        expect(res.status).toBe(403);
      }
    }
    const anon = await sqliteHarness();
    for (const res of await Promise.all([
      anon.request('/api/championnats-suivis'),
      anon.request('/api/teams/t1/championnats', { method: 'POST' }),
      anon.request('/api/teams/t1/championnats/x', { method: 'DELETE' }),
    ])) {
      expect(res.status).toBe(401);
    }
    expect(wbsc.calls).toHaveLength(0);
  });

  it('une équipe qui a des championnats suivis reste supprimable : ils partent avec elle', async () => {
    h.seed.team('t3', 'Vide');
    await h.loginAs('admin');
    expect((await follow(TEAM_URL, 't3')).status).toBe(201);
    expect(count('followed_championships')).toBe(1);
    const res = await h.request('/api/teams/t3', { method: 'DELETE' });
    expect(res.status).toBe(204);
    expect(count('followed_championships')).toBe(0);
    expect(count('stats_snapshots')).toBe(0);
  });

  it('répond en no-store', async () => {
    await h.loginAs('admin');
    const ok = await h.request('/api/championnats-suivis');
    expect(ok.headers.get('cache-control')).toBe('no-store');
    const bad = await follow('nope');
    expect(bad.status).toBe(400);
    expect(bad.headers.get('cache-control')).toBe('no-store');
    await h.loginAs('coach');
    const denied = await h.request('/api/championnats-suivis');
    expect(denied.status).toBe(403);
    expect(denied.headers.get('cache-control')).toBe('no-store');
  });
});
