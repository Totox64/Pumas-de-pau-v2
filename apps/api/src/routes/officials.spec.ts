import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { hashPassword } from '../auth/password';
import { clubToday, DEFAULT_VALIDITY_YEARS } from '@pumas/shared-contracts';
import type {
  HeldDiplomaDto,
  OfficialsOverviewResponse,
  Role,
} from '@pumas/shared-contracts';

function harness() {
  const app = createApp();
  const db = new FakeD1Database();
  const env = {
    DB: db,
    SESSIONS: new FakeKVNamespace(),
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];
  function client() {
    let cookie = '';
    return async (path: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      if (cookie) headers.set('cookie', cookie);
      const res = await app.request(path, { ...init, headers }, env);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return res;
    };
  }
  return { client, repo: new UserRepository(env.DB) };
}

function json(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

async function seed(
  h: ReturnType<typeof harness>,
  email: string,
  lastName: string,
  roles: Role[],
): Promise<string> {
  const u = await h.repo.create({
    email,
    password: await hashPassword('password123'),
    firstName: 'Sophie',
    lastName,
    birthDate: '1987-07-02',
  });
  await h.repo.updateAccount(u.id, {
    firstName: 'Sophie',
    lastName,
    birthDate: '1987-07-02',
    licenceNumber: null,
    teamIds: [],
    playedTeamIds: [],
    roles,
  });
  return u.id;
}

async function loginAs(h: ReturnType<typeof harness>, email: string) {
  const cli = h.client();
  await cli(
    '/api/auth/login',
    json('POST', { email, password: 'password123' }),
  );
  return cli;
}

describe('/officiels', () => {
  it('401 anonyme, 403 bureau-admin et officiel, 200 officiel-admin avec people triées, officiels et coachs sans diplôme compris', async () => {
    const h = harness();
    await seed(h, 'ba@x.fr', 'Ba', ['bureau-admin']);
    await seed(h, 'o@x.fr', 'Oo', ['officiel']);
    await seed(h, 'oa@x.fr', 'Zed', ['officiel-admin']);
    const b = await seed(h, 'b@x.fr', 'Bernard', ['officiel']);
    const a = await seed(h, 'a@x.fr', 'Arnaud', ['coach']);
    await h.repo.replaceDiplomas(b, [{ code: 'AF1', obtainedAt: null }]);
    await h.repo.replaceDiplomas(a, [{ code: 'DFA', obtainedAt: null }]);
    await seed(h, 'c@x.fr', 'Coach', ['coach']);
    await seed(h, 'n@x.fr', 'Sansrole', []);

    expect((await h.client()('/api/officiels')).status).toBe(401);
    expect((await (await loginAs(h, 'ba@x.fr'))('/api/officiels')).status).toBe(
      403,
    );
    expect((await (await loginAs(h, 'o@x.fr'))('/api/officiels')).status).toBe(
      403,
    );

    const res = await (await loginAs(h, 'oa@x.fr'))('/api/officiels');
    expect(res.status).toBe(200);
    const body = (await res.json()) as OfficialsOverviewResponse;
    expect(body.validityYears).toEqual(DEFAULT_VALIDITY_YEARS);
    expect(body.people.map((p) => p.lastName)).toEqual([
      'Arnaud',
      'Bernard',
      'Coach',
      'Oo',
    ]);
    expect(body.people.map((p) => p.isOfficial)).toEqual([
      false,
      true,
      false,
      true,
    ]);
    expect(body.people[2].diplomas).toEqual([]);
    expect(body.people[3].diplomas).toEqual([]);
    // Minimal projection (GDPR, possible minors): no email, birth date, licence, teams or roles.
    for (const person of body.people) {
      expect(Object.keys(person).sort()).toEqual([
        'diplomas',
        'firstName',
        'id',
        'isOfficial',
        'lastName',
      ]);
    }
  });

  it('un diplôme enregistré avec une date récente rend actif à la relecture', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-16T12:00:00Z'));
    try {
      const h = harness();
      await seed(h, 'oa@x.fr', 'Zed', ['officiel-admin']);
      const o = await seed(h, 'o@x.fr', 'Oo', ['officiel']);
      const oa = await loginAs(h, 'oa@x.fr');
      const old = { code: 'AF1' as const, obtainedAt: '2020-05-01' };
      const activeByCode = async () => {
        const body = (await (
          await oa('/api/officiels')
        ).json()) as OfficialsOverviewResponse;
        const person = body.people.find((p) => p.id === o);
        return person?.diplomas.map((d) => [d.code, d.active]);
      };
      const save = async (diplomas: HeldDiplomaDto[]) => {
        const res = await oa(
          `/api/users/${o}/diplomas`,
          json('PUT', { diplomas }),
        );
        expect(res.status).toBe(200);
      };

      await save([old]);
      expect(await activeByCode()).toEqual([['AF1', false]]);

      await save([old, { code: 'AF2_B', obtainedAt: clubToday() }]);
      expect(await activeByCode()).toEqual([
        ['AF1', true],
        ['AF2_B', true],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('PUT /officiels/durees-validite : 200 et relecture, 400 si invalide, 403 pour un officiel', async () => {
    const h = harness();
    await seed(h, 'o@x.fr', 'Oo', ['officiel']);
    await seed(h, 'oa@x.fr', 'Zed', ['officiel-admin']);
    const oa = await loginAs(h, 'oa@x.fr');
    const next = { ...DEFAULT_VALIDITY_YEARS, AI: 5 };

    const res = await oa(
      '/api/officiels/durees-validite',
      json('PUT', { validityYears: next }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ validityYears: next });
    const body = (await (
      await oa('/api/officiels')
    ).json()) as OfficialsOverviewResponse;
    expect(body.validityYears.AI).toBe(5);

    const bad = await oa(
      '/api/officiels/durees-validite',
      json('PUT', { validityYears: { ...next, AI: 0 } }),
    );
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );

    expect(
      (
        await (
          await loginAs(h, 'o@x.fr')
        )(
          '/api/officiels/durees-validite',
          json('PUT', { validityYears: next }),
        )
      ).status,
    ).toBe(403);
  });

  it('PUT /officiels/durees-validite : 401 anonyme, 400 si clé manquante, non entier, au-delà de 99 ans ou corps JSON invalide', async () => {
    const h = harness();
    await seed(h, 'oa@x.fr', 'Zed', ['officiel-admin']);
    const url = '/api/officiels/durees-validite';
    expect(
      (
        await h.client()(
          url,
          json('PUT', { validityYears: DEFAULT_VALIDITY_YEARS }),
        )
      ).status,
    ).toBe(401);

    const oa = await loginAs(h, 'oa@x.fr');
    const missing: Record<string, number | null> = {
      ...DEFAULT_VALIDITY_YEARS,
    };
    delete missing['CQP'];
    const bodies: RequestInit[] = [
      json('PUT', { validityYears: missing }),
      json('PUT', { validityYears: { ...DEFAULT_VALIDITY_YEARS, AI: 2.5 } }),
      json('PUT', { validityYears: { ...DEFAULT_VALIDITY_YEARS, AI: 100 } }),
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: '{not json',
      },
    ];
    for (const init of bodies) {
      const res = await oa(url, init);
      expect(res.status).toBe(400);
      expect(
        ((await res.json()) as { error: { code: string } }).error.code,
      ).toBe('VALIDATION_ERROR');
    }
  });
});
