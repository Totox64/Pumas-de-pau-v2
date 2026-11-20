import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChildResponse } from '@pumas/shared-contracts';
import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';
import { genererClesAbonnement, genererClesVapid } from '../testing/push-keys';

async function harness() {
  const app = createApp();
  const db = new FakeD1Database();
  const vapid = await genererClesVapid();
  const env = {
    DB: db,
    SESSIONS: new FakeKVNamespace(),
    CACHE: new FakeKVNamespace(),
    SESSION_SECRET: 'test-secret-please-change',
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: 'mailto:test@example.com',
  } as unknown as AppEnv['Bindings'];
  const deferred: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (p: Promise<unknown>) => {
      deferred.push(p);
    },
    passThroughOnException: () => undefined,
  } as unknown as ExecutionContext;
  let cookie = '';
  async function request(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    const res = await app.request(path, { ...init, headers }, env, ctx);
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return res;
  }
  async function loginAs(id: string) {
    cookie = '';
    await request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `${id}@x.fr`, password: 'password123' }),
    });
  }
  return {
    db,
    request,
    loginAs,
    logout: () => {
      cookie = '';
    },
    flush: () => Promise.allSettled(deferred),
  };
}
type H = Awaited<ReturnType<typeof harness>>;

function send(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

const identity = (birthDate: string) => ({
  firstName: 'Lola',
  lastName: 'Etcheverry',
  birthDate,
});

/** A signed-in adult parent `p1`. */
async function parentHarness(): Promise<H> {
  const h = await harness();
  await seedAccount(h.db, { id: 'p1', birthDate: yearsAgo(40) });
  await h.loginAs('p1');
  return h;
}

describe('POST /profil/enfants', () => {
  it('crée un compte sans accès ni rôle, relié au parent', async () => {
    const h = await parentHarness();

    const res = await h.request(
      '/api/profil/enfants',
      send('POST', identity(yearsAgo(10))),
    );

    expect(res.status).toBe(201);
    const { child } = (await res.json()) as ChildResponse;
    expect(child.email).toBeNull();
    expect(child.firstName).toBe('Lola');
    const row = h.db.users.find((u) => u.id === child.id);
    expect(row?.email).toBeNull();
    expect(row?.password_hash).toBeNull();
    expect(h.db.userRoles.filter((r) => r.user_id === child.id)).toEqual([]);
    expect(h.db.userParents).toEqual([
      expect.objectContaining({ user_id: child.id, parent_id: 'p1' }),
    ]);
  });

  it('prévient le bureau comme une inscription', async () => {
    const h = await parentHarness();
    await seedAccount(h.db, {
      id: 'admin',
      birthDate: yearsAgo(40),
      roles: ['bureau-admin'],
    });
    const keys = await genererClesAbonnement();
    h.db.pushSubscriptions.push({
      endpoint: 'https://fcm.googleapis.com/fcm/send/admin',
      user_id: 'admin',
      ...keys,
      created_at: new Date().toISOString(),
    });
    // A failing push service leaves the queued row in place.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 503 })),
    );

    const res = await h.request(
      '/api/profil/enfants',
      send('POST', identity(yearsAgo(10))),
    );
    await h.flush();

    expect(res.status).toBe(201);
    const types = h.db.pushOutbox.map(
      (r) => (JSON.parse(r.payload) as { type: string }).type,
    );
    expect(types).toContain('nouveau-compte');
    expect(types).not.toContain('mineur-sans-parent');
  });

  it('refuse une date de majeur', async () => {
    const h = await parentHarness();

    const res = await h.request(
      '/api/profil/enfants',
      send('POST', identity(yearsAgo(18))),
    );

    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'CHILD_MUST_BE_MINOR',
    );
    expect(h.db.users).toHaveLength(1);
  });

  it('refuse un corps invalide', async () => {
    const h = await parentHarness();

    const res = await h.request(
      '/api/profil/enfants',
      send('POST', { firstName: '' }),
    );

    expect(res.status).toBe(400);
  });

  it('refuse un parent mineur', async () => {
    const h = await harness();
    await seedAccount(h.db, { id: 'teen', birthDate: yearsAgo(15) });
    await h.loginAs('teen');

    const res = await h.request(
      '/api/profil/enfants',
      send('POST', identity(yearsAgo(5))),
    );

    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'FORBIDDEN',
    );
    expect(h.db.users).toHaveLength(1);
  });

  it('refuse un onzième enfant', async () => {
    const h = await parentHarness();
    for (let i = 0; i < 10; i++) {
      await seedAccount(h.db, {
        id: `k${i}`,
        email: null,
        birthDate: yearsAgo(8),
      });
      seedLink(h.db, `k${i}`, 'p1');
    }

    const res = await h.request(
      '/api/profil/enfants',
      send('POST', identity(yearsAgo(10))),
    );

    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'CHILDREN_LIMIT_REACHED',
    );
    expect(h.db.userParents).toHaveLength(10);
    expect(h.db.users).toHaveLength(11);
  });

  it('ignore tout champ hors identité', async () => {
    const h = await parentHarness();

    const res = await h.request(
      '/api/profil/enfants',
      send('POST', {
        ...identity(yearsAgo(10)),
        email: 'evil@x.fr',
        roles: ['bureau-admin'],
        licenceNumber: 99,
      }),
    );

    expect(res.status).toBe(201);
    const { child } = (await res.json()) as ChildResponse;
    const row = h.db.users.find((u) => u.id === child.id);
    expect(row?.email).toBeNull();
    expect(row?.licence_number).toBeNull();
    expect(h.db.userRoles.filter((r) => r.user_id === child.id)).toEqual([]);
  });
});

describe('PUT /profil/enfants/:id', () => {
  async function withChild(
    h: H,
    birthDate = yearsAgo(10),
    email: string | null = null,
  ) {
    await seedAccount(h.db, { id: 'kid', birthDate, email });
    seedLink(h.db, 'kid', 'p1');
  }

  it('corrige prénom, nom et date', async () => {
    const h = await parentHarness();
    await withChild(h);

    const res = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', {
        firstName: 'Nora',
        lastName: 'Iribarne',
        birthDate: yearsAgo(9),
      }),
    );

    expect(res.status).toBe(200);
    const { child } = (await res.json()) as ChildResponse;
    expect(child.firstName).toBe('Nora');
    expect(h.db.users.find((u) => u.id === 'kid')).toMatchObject({
      first_name: 'Nora',
      last_name: 'Iribarne',
      birth_date: yearsAgo(9),
    });
  });

  it('refuse une date qui rendrait l’enfant majeur', async () => {
    const h = await parentHarness();
    await withChild(h);

    const res = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', identity(yearsAgo(20))),
    );

    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'MINOR_TO_ADULT_FORBIDDEN',
    );
    expect(h.db.users.find((u) => u.id === 'kid')?.birth_date).toBe(
      yearsAgo(10),
    );
  });

  it('refuse un corps invalide avant tout', async () => {
    const h = await parentHarness();

    const res = await h.request(
      '/api/profil/enfants/unknown',
      send('PUT', { firstName: '' }),
    );

    expect(res.status).toBe(400);
  });

  it('un second parent a les mêmes pouvoirs', async () => {
    const h = await harness();
    await seedAccount(h.db, { id: 'p1', birthDate: yearsAgo(40) });
    await seedAccount(h.db, { id: 'p2', birthDate: yearsAgo(42) });
    await seedAccount(h.db, { id: 'kid', email: null, birthDate: yearsAgo(7) });
    seedLink(h.db, 'kid', 'p1');
    seedLink(h.db, 'kid', 'p2');
    await h.loginAs('p2');

    const res = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', identity(yearsAgo(7))),
    );

    expect(res.status).toBe(200);
  });

  it('ne laisse ni corriger ni supprimer un enfant majeur sans accès', async () => {
    const h = await parentHarness();
    await withChild(h, yearsAgo(18));

    const put = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', identity(yearsAgo(18))),
    );
    const del = await h.request('/api/profil/enfants/kid', send('DELETE'));

    expect(put.status).toBe(403);
    expect(del.status).toBe(403);
    expect(h.db.users.some((u) => u.id === 'kid')).toBe(true);
  });
});

describe('DELETE /profil/enfants/:id', () => {
  it('supprime le compte de l’enfant', async () => {
    const h = await parentHarness();
    await seedAccount(h.db, { id: 'kid', email: null, birthDate: yearsAgo(6) });
    seedLink(h.db, 'kid', 'p1');

    const res = await h.request('/api/profil/enfants/kid', send('DELETE'));

    expect(res.status).toBe(204);
    expect(h.db.users.some((u) => u.id === 'kid')).toBe(false);
    expect(h.db.userParents).toEqual([]);
  });

  it('refuse de supprimer le dernier bureau-admin avec accès', async () => {
    const h = await parentHarness();
    await seedAccount(h.db, {
      id: 'kid',
      birthDate: yearsAgo(16),
      roles: ['bureau-admin'],
    });
    seedLink(h.db, 'kid', 'p1');

    const res = await h.request('/api/profil/enfants/kid', send('DELETE'));

    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'LAST_ADMIN_FORBIDDEN',
    );
    expect(h.db.users.some((u) => u.id === 'kid')).toBe(true);
  });
});

describe('cibles non autorisées', () => {
  type Setup = (h: H) => Promise<void>;
  const targets: [string, Setup][] = [
    [
      'non relié',
      (h) =>
        seedAccount(h.db, { id: 'kid', email: null, birthDate: yearsAgo(8) }),
    ],
    ['inconnu', async () => undefined],
    [
      'relié à un autre',
      async (h) => {
        await seedAccount(h.db, { id: 'p2', birthDate: yearsAgo(40) });
        await seedAccount(h.db, {
          id: 'kid',
          email: null,
          birthDate: yearsAgo(8),
        });
        seedLink(h.db, 'kid', 'p2');
      },
    ],
    [
      'majeur avec accès',
      async (h) => {
        await seedAccount(h.db, { id: 'kid', birthDate: yearsAgo(25) });
        seedLink(h.db, 'kid', 'p1');
      },
    ],
  ];

  it.each(targets)(
    'répond 404 pour un compte %s, base inchangée',
    async (_label, setup) => {
      for (const method of ['PUT', 'DELETE']) {
        const h = await parentHarness();
        await setup(h);
        const users = h.db.users.map((u) => ({ ...u }));
        const links = h.db.userParents.map((l) => ({ ...l }));

        const res = await h.request(
          '/api/profil/enfants/kid',
          send(method, method === 'PUT' ? identity(yearsAgo(8)) : undefined),
        );

        expect(res.status).toBe(404);
        expect(
          ((await res.json()) as { error: { code: string } }).error.code,
        ).toBe('USER_NOT_FOUND');
        expect(h.db.users).toEqual(users);
        expect(h.db.userParents).toEqual(links);
      }
    },
  );
});

describe('session et cache', () => {
  it('exige une session', async () => {
    const h = await parentHarness();
    h.logout();

    const post = await h.request(
      '/api/profil/enfants',
      send('POST', identity(yearsAgo(10))),
    );
    const put = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', identity(yearsAgo(10))),
    );
    const del = await h.request('/api/profil/enfants/kid', send('DELETE'));

    expect([post.status, put.status, del.status]).toEqual([401, 401, 401]);
  });

  it('ne met rien en cache', async () => {
    const h = await parentHarness();

    const res = await h.request(
      '/api/profil/enfants',
      send('POST', identity(yearsAgo(10))),
    );

    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
beforeEach(() => undefined);
