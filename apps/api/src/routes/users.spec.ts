import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { hashPassword } from '../auth/password';
import type { AssignableCircle } from '@pumas/shared-contracts';

/**
 * Harnais multi-clients : plusieurs "navigateurs" (cookie jars) partageant les
 * mêmes bindings, pour tester l'attribution de rôle par le `bureau-admin` et le
 * reflet du changement **à la prochaine session** (critère US-001).
 */
function harness() {
  const app = createApp();
  const env = {
    DB: new FakeD1Database(),
    SESSIONS: new FakeKVNamespace(),
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];

  function client() {
    let cookie = '';
    return async function request(
      path: string,
      init: RequestInit = {}
    ): Promise<Response> {
      const headers = new Headers(init.headers);
      if (cookie) headers.set('cookie', cookie);
      const res = await app.request(path, { ...init, headers }, env);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return res;
    };
  }

  return { app, env, client, repo: new UserRepository(env.DB) };
}

function json(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/** Amorce un compte avec un rôle donné (contourne l'auto-inscription). */
async function seed(
  repo: UserRepository,
  email: string,
  password: string,
  role: AssignableCircle
): Promise<string> {
  const created = await repo.create({
    email,
    password: await hashPassword(password),
  });
  if (role !== 'membre-joueur') await repo.updateRole(created.id, role);
  return created.id;
}

describe('PUT /users/:id/role (réservé bureau-admin)', () => {
  it('refuse (401) un appelant non authentifié', async () => {
    const h = harness();
    const anon = h.client();

    const res = await anon(`/api/users/whoever/role`, json('PUT', { role: 'coach-staff' }));

    expect(res.status).toBe(401);
  });

  it('refuse (403) un coach-staff (cercle insuffisant)', async () => {
    const h = harness();
    await seed(h.repo, 'coach@example.com', 'password123', 'coach-staff');
    const target = await seed(h.repo, 'target@example.com', 'password123', 'membre-joueur');

    const coach = h.client();
    await coach('/api/auth/login', json('POST', { email: 'coach@example.com', password: 'password123' }));

    const res = await coach(`/api/users/${target}/role`, json('PUT', { role: 'bureau-admin' }));

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'FORBIDDEN', message: expect.any(String) },
    });
  });

  it('permet au bureau-admin d’attribuer un rôle (200)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', 'password123', 'bureau-admin');
    const target = await seed(h.repo, 'target@example.com', 'password123', 'membre-joueur');

    const admin = h.client();
    await admin('/api/auth/login', json('POST', { email: 'admin@example.com', password: 'password123' }));

    const res = await admin(`/api/users/${target}/role`, json('PUT', { role: 'coach-staff' }));

    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { role: string } };
    expect(body.user.role).toBe('coach-staff');
    expect((await h.repo.findById(target))?.role).toBe('coach-staff');
  });

  it('rejette un rôle non attribuable (400 INVALID_ROLE)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', 'password123', 'bureau-admin');
    const target = await seed(h.repo, 'target@example.com', 'password123', 'membre-joueur');

    const admin = h.client();
    await admin('/api/auth/login', json('POST', { email: 'admin@example.com', password: 'password123' }));

    const res = await admin(`/api/users/${target}/role`, json('PUT', { role: 'public' }));

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'INVALID_ROLE', message: expect.any(String) },
    });
  });

  it('renvoie 404 pour un utilisateur inexistant', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', 'password123', 'bureau-admin');

    const admin = h.client();
    await admin('/api/auth/login', json('POST', { email: 'admin@example.com', password: 'password123' }));

    const res = await admin(`/api/users/missing-id/role`, json('PUT', { role: 'coach-staff' }));

    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'USER_NOT_FOUND', message: expect.any(String) },
    });
  });

  it('reflète le changement de rôle à la PROCHAINE session, pas dans la session active (critère US-001)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', 'password123', 'bureau-admin');
    const target = await seed(h.repo, 'joueur@example.com', 'password123', 'membre-joueur');

    // Le compte cible ouvre une session (rôle figé = membre-joueur).
    const targetClient = h.client();
    await targetClient('/api/auth/login', json('POST', { email: 'joueur@example.com', password: 'password123' }));
    const before = (await (await targetClient('/api/auth/me')).json()) as {
      user: { role: string };
    };
    expect(before.user.role).toBe('membre-joueur');

    // Le bureau-admin le promeut coach-staff.
    const admin = h.client();
    await admin('/api/auth/login', json('POST', { email: 'admin@example.com', password: 'password123' }));
    await admin(`/api/users/${target}/role`, json('PUT', { role: 'coach-staff' }));

    // Session ACTIVE de la cible : toujours membre-joueur (rôle figé au login).
    const during = (await (await targetClient('/api/auth/me')).json()) as {
      user: { role: string };
    };
    expect(during.user.role).toBe('membre-joueur');

    // Nouvelle session (re-login) : le nouveau rôle s'applique.
    const targetAgain = h.client();
    await targetAgain('/api/auth/login', json('POST', { email: 'joueur@example.com', password: 'password123' }));
    const after = (await (await targetAgain('/api/auth/me')).json()) as {
      user: { role: string };
    };
    expect(after.user.role).toBe('coach-staff');
  });
});
