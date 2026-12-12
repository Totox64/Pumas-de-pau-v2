import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { fakeWbsc } from '../federation-stats/testing/fake-wbsc';
import {
  BASEBALL,
  followFixture,
  linkFixtureRow,
  siteRoutes,
} from '../federation-stats/testing/stats-site';
import type { MatchingDto } from '@pumas/shared-contracts';

const ROW_A = '314672';
const ROW_B = '337582';

describe('rapprochement du coach ou du bureau (/api/stats/equipes/:id/championnats/:id/rapprochements)', () => {
  let h: SqliteHarness;
  let fake: ReturnType<typeof fakeWbsc>;

  const path = (teamId = 't1', championshipId = 'c1', rest = '') =>
    `/api/stats/equipes/${teamId}/championnats/${championshipId}/rapprochements${rest}`;
  const get = (p = path()) => h.request(p);
  const put = (
    siteRowId: string,
    userId: unknown,
    p = path('t1', 'c1', `/${siteRowId}`),
  ) =>
    h.request(p, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
  const del = (siteRowId: string, p = path('t1', 'c1', `/${siteRowId}`)) =>
    h.request(p, { method: 'DELETE' });
  /**
   * Refused calls run against a seeded link ROW_A → u1 (DELETE target) and a
   * PUT of the free ROW_B to an unlinked account: only an untouched link and no
   * rejection prove that neither call reached the repository.
   */
  const seedLinkForRefusedCalls = () =>
    linkFixtureRow(h.env.DB, 'c1', ROW_A, 'u1');
  const expectNoWrite = async () => {
    const links = await h.env.DB.prepare(
      'SELECT championship_id, site_row_id, user_id FROM site_player_matches',
    ).all();
    expect(links.results).toEqual([
      { championship_id: 'c1', site_row_id: ROW_A, user_id: 'u1' },
    ]);
    const rejections = await h.env.DB.prepare(
      'SELECT COUNT(*) AS n FROM match_rejections',
    ).first<{ n: number }>();
    expect(rejections?.n).toBe(0);
  };

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'Seniors');
    h.seed.team('t2', 'Féminines');
    h.seed.account({ id: 'coach', roles: ['coach'], coached: ['t1'] });
    h.seed.account({ id: 'coach2', roles: ['coach'], coached: ['t2'] });
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    h.seed.account({
      id: 'u1',
      firstName: 'Zoé',
      lastName: 'Zzz',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'u2',
      firstName: 'Yan',
      lastName: 'Yyy',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'other', roles: ['joueur'], played: ['t2'] });
    await followFixture(h.env.DB, 'c1', 't1', BASEBALL);
    fake = fakeWbsc(siteRoutes(BASEBALL));
  });
  afterEach(() => fake.restore());

  it('le coach de l’équipe lit les lignes sans compte, les joueurs sans ligne et les rapprochés', async () => {
    await h.loginAs('coach');

    const res = await get();

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as MatchingDto;
    expect(body.championshipId).toBe('c1');
    expect(body.championships).toEqual([
      { id: 'c1', name: BASEBALL.name, season: '2026' },
    ]);
    expect(body.unmatchedRows.map((r) => r.siteRowId)).toContain(ROW_A);
    expect(body.unmatchedPlayers.map((p) => p.userId).sort()).toEqual([
      'u1',
      'u2',
    ]);
    expect(body.matched).toEqual([]);
  });

  it('un bureau-admin non coach lit, relie et défait les rapprochements de toute équipe', async () => {
    await h.loginAs('admin');

    const read = await get();
    expect(read.status).toBe(200);
    expect(((await read.json()) as MatchingDto).championshipId).toBe('c1');

    const linked = await put(ROW_A, 'u1');
    expect(linked.status).toBe(200);
    expect(((await linked.json()) as MatchingDto).matched).toEqual([
      expect.objectContaining({ siteRowId: ROW_A, userId: 'u1' }),
    ]);

    const unlinked = await del(ROW_A);
    expect(unlinked.status).toBe(200);
    expect(((await unlinked.json()) as MatchingDto).matched).toEqual([]);
  });

  it('un bureau-admin reçoit 404 pour une équipe inconnue, comme pour un championnat d’une autre équipe', async () => {
    await seedLinkForRefusedCalls();
    await h.loginAs('admin');

    expect((await get(path('inconnue'))).status).toBe(404);
    expect((await get(path('t2', 'c1'))).status).toBe(404);
    expect(
      (await put(ROW_B, 'other', path('t2', 'c1', `/${ROW_B}`))).status,
    ).toBe(404);
    expect((await del(ROW_A, path('t2', 'c1', `/${ROW_A}`))).status).toBe(404);
    expect(fake.calls).toHaveLength(0);
    await expectNoWrite();
  });

  it('un joueur ou le coach d’une autre équipe reçoivent 404', async () => {
    await seedLinkForRefusedCalls();
    for (const id of ['u1', 'coach2']) {
      await h.loginAs(id);
      for (const res of [
        await get(),
        await put(ROW_B, 'u2'),
        await del(ROW_A),
        await get(path('inconnue')),
      ]) {
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({
          error: { code: 'NOT_FOUND', message: 'Équipe introuvable.' },
        });
      }
    }
    expect(fake.calls).toHaveLength(0);
    await expectNoWrite();
  });

  it('un championnat qui n’est pas de l’équipe reçoit 404', async () => {
    await h.loginAs('coach');

    const res = await get(path('t1', 'inconnu'));

    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'NOT_FOUND',
    );
  });

  it('502 quand l’effectif du site est indisponible', async () => {
    fake.restore();
    fake = fakeWbsc({});
    await h.loginAs('coach');

    const res = await get();

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Le site de la fédération ne répond pas. Réessayez plus tard.',
      },
    });
  });

  it('relier quand l’effectif du site est indisponible : 502, aucun lien', async () => {
    fake.restore();
    fake = fakeWbsc({});
    await h.loginAs('coach');

    const res = await put(ROW_A, 'u1');

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Le site de la fédération ne répond pas. Réessayez plus tard.',
      },
    });
    expect(
      h.db.prepare('SELECT COUNT(*) AS n FROM site_player_matches').get(),
    ).toEqual({ n: 0 });
  });

  it('relier une ligne à un joueur de l’effectif la fait passer dans les rapprochés, marque Manuel', async () => {
    await h.loginAs('coach');

    const res = await put(ROW_A, 'u1');

    expect(res.status).toBe(200);
    const body = (await res.json()) as MatchingDto;
    expect(body.unmatchedRows.map((r) => r.siteRowId)).not.toContain(ROW_A);
    expect(body.unmatchedPlayers.map((p) => p.userId)).toEqual(['u2']);
    expect(body.matched).toEqual([
      expect.objectContaining({
        siteRowId: ROW_A,
        userId: 'u1',
        userFirstName: 'Zoé',
        origin: 'manual',
      }),
    ]);
  });

  it('relier deux fois la même ligne ou le même compte : la seconde reçoit 409, aucun doublon', async () => {
    await h.loginAs('coach');

    const [a, b] = await Promise.all([put(ROW_A, 'u1'), put(ROW_A, 'u2')]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(await loser.json()).toEqual({
      error: { code: 'CONFLICT', message: 'Rapprochement déjà fait.' },
    });

    const winner = a.status === 200 ? 'u1' : 'u2';
    const loserUser = winner === 'u1' ? 'u2' : 'u1';
    expect((await put(ROW_B, winner)).status).toBe(409);
    expect((await put(ROW_B, loserUser)).status).toBe(200);
    const body = (await (await get()).json()) as MatchingDto;
    expect(new Set(body.matched.map((m) => m.siteRowId)).size).toBe(
      body.matched.length,
    );
    expect(new Set(body.matched.map((m) => m.userId)).size).toBe(
      body.matched.length,
    );
  });

  it('refuse un compte qui n’est pas joueur de l’équipe', async () => {
    await h.loginAs('coach');

    const res = await put(ROW_A, 'other');

    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );
  });

  it('404 pour une ligne absente de l’effectif du site, 400 pour une requête mal formée', async () => {
    await h.loginAs('coach');

    expect((await put('999999', 'u1')).status).toBe(404);
    for (const res of [
      await put('abc', 'u1'),
      await put('1234567890123', 'u1'),
      await put(ROW_A, ''),
      await put(ROW_A, 42),
      await put(ROW_A, undefined),
      await put(ROW_A, 'u'.repeat(65)),
    ]) {
      expect(res.status).toBe(400);
      expect(
        ((await res.json()) as { error: { code: string } }).error.code,
      ).toBe('VALIDATION_ERROR');
    }
    expect((await del('abc')).status).toBe(400);
  });

  it('refuse en 400 le coach (non joueur) et un ancien joueur', async () => {
    await h.loginAs('coach');
    await h.env.DB.prepare('DELETE FROM user_played_teams WHERE user_id = ?')
      .bind('u2')
      .run();

    expect((await put(ROW_A, 'coach')).status).toBe(400);
    expect((await put(ROW_A, 'u2')).status).toBe(400);
  });

  it('le coach défait le lien d’un compte qui a quitté l’équipe', async () => {
    await h.loginAs('coach');
    await put(ROW_A, 'u2');
    await h.env.DB.prepare('DELETE FROM user_played_teams WHERE user_id = ?')
      .bind('u2')
      .run();

    const res = await del(ROW_A);

    expect(res.status).toBe(200);
    const body = (await res.json()) as MatchingDto;
    expect(body.matched).toEqual([]);
    expect(body.unmatchedRows.map((r) => r.siteRowId)).toContain(ROW_A);
  });

  it('défaire remet la ligne parmi les lignes sans compte, sans confirmation', async () => {
    await h.loginAs('coach');
    await put(ROW_A, 'u1');

    const res = await del(ROW_A);

    expect(res.status).toBe(200);
    const body = (await res.json()) as MatchingDto;
    expect(body.matched).toEqual([]);
    expect(body.unmatchedRows.map((r) => r.siteRowId)).toContain(ROW_A);
    expect(body.unmatchedPlayers.map((p) => p.userId).sort()).toEqual([
      'u1',
      'u2',
    ]);
    const again = await del(ROW_A);
    expect(again.status).toBe(404);
  });
});
