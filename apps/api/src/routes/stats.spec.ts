import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { yearsAgo } from '../testing/family-seed';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { fakeWbsc } from '../federation-stats/testing/fake-wbsc';
import {
  BASEBALL,
  SOFTBALL,
  followFixture,
  linkFixtureRow,
  siteRoutes,
} from '../federation-stats/testing/stats-site';

describe('pages de stats (/api/stats)', () => {
  let h: SqliteHarness;
  let fake: ReturnType<typeof fakeWbsc>;

  const get = (path: string) => h.request(`/api/stats${path}`);

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'Seniors');
    h.seed.team('t2', 'Féminines');
    h.seed.account({
      id: 'eloi',
      firstName: 'Éloi',
      lastName: 'Bordes-Arrieta',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'malo',
      firstName: 'Malo',
      lastName: 'Sarrailh-Cazaux',
      birthDate: yearsAgo(15),
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.link('malo', 'eloi');
    h.seed.account({
      id: 'agathe',
      firstName: 'Agathe',
      lastName: 'Larrieu',
      roles: ['joueur'],
      played: ['t2'],
    });
    h.seed.account({ id: 'coach', roles: ['coach'], coached: ['t1'] });
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    await followFixture(h.env.DB, 'c1', 't1', BASEBALL);
    await followFixture(h.env.DB, 'c2', 't2', SOFTBALL);
    await linkFixtureRow(h.env.DB, 'c1', BASEBALL.siteRowId, 'eloi');
    await linkFixtureRow(h.env.DB, 'c1', '310132', 'malo');
    await linkFixtureRow(h.env.DB, 'c2', SOFTBALL.siteRowId, 'agathe');
    fake = fakeWbsc({ ...siteRoutes(BASEBALL), ...siteRoutes(SOFTBALL) });
  });
  afterEach(() => fake.restore());

  it('donne les destinations du compte : soi, ses enfants joueurs, ses équipes', async () => {
    await h.loginAs('eloi');

    const res = await get('/destinations');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      destinations: [
        { kind: 'self', id: 'eloi', label: 'Éloi Bordes-Arrieta' },
        { kind: 'child', id: 'malo', label: 'Malo Sarrailh-Cazaux' },
        { kind: 'team', id: 't1', label: 'Seniors' },
      ],
    });
    expect(fake.calls).toHaveLength(0);
  });

  it('sert la page d’un joueur et celle de son équipe à un coéquipier', async () => {
    await h.loginAs('malo');

    const player = await get('/joueurs/eloi');
    expect(player.status).toBe(200);
    expect(await player.json()).toMatchObject({
      state: 'ok',
      player: { id: 'eloi', firstName: 'Éloi', lastName: 'Bordes-Arrieta' },
      championshipId: 'c1',
      season: '2026',
    });

    const team = await get('/equipes/t1');
    expect(team.status).toBe(200);
    const body = (await team.json()) as {
      state: string;
      players: { batting: { rows: { userId: string; mark: string | null }[] } };
    };
    expect(body.state).toBe('ok');
    expect(body.players.batting.rows.map((r) => [r.userId, r.mark])).toEqual([
      ['eloi', null],
      ['malo', 'self'],
    ]);
  });

  it('refuse en 404, sans appeler le site, un compte qui ne peut pas voir ce joueur', async () => {
    await h.loginAs('agathe');

    for (const path of [
      '/joueurs/eloi',
      '/joueurs/inconnu',
      "/joueurs/'%20OR%201=1",
    ]) {
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({
        error: { code: 'NOT_FOUND', message: 'Joueur introuvable.' },
      });
    }
    for (const path of ['/equipes/t1', '/equipes/inconnue']) {
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({
        error: { code: 'NOT_FOUND', message: 'Équipe introuvable.' },
      });
    }
    expect((await get('/equipes/t1/championnats')).status).toBe(404);
    expect(fake.calls).toHaveLength(0);
  });

  it('le bureau non coach reçoit 404 sur une page d’équipe et une liste de destinations vide', async () => {
    await h.loginAs('admin');

    const destinations = await get('/destinations');
    expect(destinations.status).toBe(200);
    expect(await destinations.json()).toEqual({ destinations: [] });
    expect((await get('/equipes/t1')).status).toBe(404);
    expect((await get('/equipes/t1/championnats')).status).toBe(404);
    expect((await get('/joueurs/eloi')).status).toBe(404);
    expect(fake.calls).toHaveLength(0);
  });

  it('le coach lit la liste des championnats suivis de son équipe, sans appel au site', async () => {
    await h.loginAs('coach');

    const res = await get('/equipes/t1/championnats');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      championships: [{ id: 'c1', name: BASEBALL.name, season: '2026' }],
    });
    expect(fake.calls).toHaveLength(0);
  });

  it('ignore un championnat ou un niveau demandé qui n’appartient pas au joueur', async () => {
    await h.loginAs('eloi');

    const player = await get('/joueurs/eloi?championnat=c2&niveau=NOPE');
    expect(player.status).toBe(200);
    expect(await player.json()).toMatchObject({
      championshipId: 'c1',
      level: 'FRA-CHAMP-LIGUE',
    });

    const team = await get('/equipes/t1?championnat=c2');
    expect(team.status).toBe(200);
    expect(await team.json()).toMatchObject({ championshipId: 'c1' });
    expect(
      fake.calls.some((u) => u.pathname.includes(SOFTBALL.eventSlug)),
    ).toBe(false);
  });

  it('toutes les réponses des stats sont no-store, erreurs comprises', async () => {
    const anonymous = await get('/destinations');
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get('cache-control')).toBe('no-store');

    await h.loginAs('eloi');
    for (const [path, status] of [
      ['/destinations', 200],
      ['/joueurs/eloi', 200],
      ['/equipes/t1', 200],
      ['/equipes/t1/championnats', 200],
      ['/joueurs/agathe', 404],
      ['/equipes/t2', 404],
    ] as const) {
      const res = await get(path);
      expect(res.status).toBe(status);
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('aucune route publique : 401 sans session', async () => {
    for (const path of [
      '/destinations',
      '/joueurs/eloi',
      '/equipes/t1',
      '/equipes/t1/championnats',
    ]) {
      expect((await get(path)).status).toBe(401);
    }
    expect(fake.calls).toHaveLength(0);
  });
});
