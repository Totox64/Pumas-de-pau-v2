import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountDto, ProfileResponse } from '@pumas/shared-contracts';
import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { FamilyRepository } from '../family/family-repository';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';

afterEach(() => {
  vi.restoreAllMocks();
});

function harness() {
  const app = createApp();
  const db = new FakeD1Database();
  const env = {
    DB: db,
    SESSIONS: new FakeKVNamespace(),
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];
  let cookie = '';
  async function request(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    const res = await app.request(path, { ...init, headers }, env);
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
    logout: () => (cookie = ''),
    session: () => cookie,
    resume: (saved: string) => (cookie = saved),
  };
}
type H = ReturnType<typeof harness>;

async function setup(h: H) {
  await seedAccount(h.db, {
    id: 'admin',
    birthDate: yearsAgo(40),
    roles: ['bureau-admin'],
  });
  await seedAccount(h.db, { id: 'p1', birthDate: yearsAgo(40) });
  await seedAccount(h.db, { id: 'p2', birthDate: yearsAgo(41) });
  await seedAccount(h.db, { id: 'p3', birthDate: yearsAgo(42) });
  await seedAccount(h.db, { id: 'kid', birthDate: yearsAgo(10), email: null });
  await h.loginAs('admin');
}

const put = (h: H, child: string, parent: string) =>
  h.request(`/api/users/${child}/parents/${parent}`, { method: 'PUT' });
const del = (h: H, child: string, parent: string) =>
  h.request(`/api/users/${child}/parents/${parent}`, { method: 'DELETE' });
const code = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;

describe('PUT /users/:id/parents/:parentId', () => {
  it('relie un mineur à un parent, effet immédiat', async () => {
    const h = harness();
    await setup(h);
    const res = await put(h, 'kid', 'p1');
    expect(res.status).toBe(200);
    const { account } = (await res.json()) as { account: AccountDto };
    expect(account.parentIds).toEqual(['p1']);
    await h.loginAs('p1');
    const profile = (await (
      await h.request('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.profile.children.map((c) => c.id)).toEqual(['kid']);
  });

  it('relier un parent avec numéro le met en contact effectif de l’account renvoyé', async () => {
    const h = harness();
    await setup(h);
    const row = h.db.users.find((u) => u.id === 'p1');
    if (row) row.phone = '0612345678';
    seedLink(h.db, 'kid', 'p2');

    const res = await put(h, 'kid', 'p1');

    const { account } = (await res.json()) as { account: AccountDto };
    expect(account.contactDetails.emergencyContacts).toEqual([
      { name: 'Prénom Nom', phone: '0612345678', parentId: 'p1' },
    ]);
  });

  it('relier deux fois ne crée qu’un lien', async () => {
    const h = harness();
    await setup(h);
    expect((await put(h, 'kid', 'p1')).status).toBe(200);
    expect((await put(h, 'kid', 'p1')).status).toBe(200);
    expect(h.db.userParents).toHaveLength(1);
  });

  it('un lien identique créé entre-temps répond 200', async () => {
    const h = harness();
    await setup(h);
    seedLink(h.db, 'kid', 'p1');
    // A concurrent identical request inserted the link after this one's check.
    vi.spyOn(FamilyRepository.prototype, 'isLinked').mockResolvedValueOnce(
      false,
    );

    const res = await put(h, 'kid', 'p1');

    expect(res.status).toBe(200);
    const { account } = (await res.json()) as { account: AccountDto };
    expect(account.parentIds).toEqual(['p1']);
    expect(h.db.userParents).toHaveLength(1);
  });

  it('un lien identique créé entre-temps n’est pas pris pour la limite', async () => {
    const h = harness();
    await setup(h);
    seedLink(h.db, 'kid', 'p2');
    seedLink(h.db, 'kid', 'p1');
    vi.spyOn(FamilyRepository.prototype, 'isLinked').mockResolvedValueOnce(
      false,
    );

    const res = await put(h, 'kid', 'p1');

    expect(res.status).toBe(200);
    expect(h.db.userParents).toHaveLength(2);
  });

  it('refuse un troisième parent', async () => {
    const h = harness();
    await setup(h);
    await put(h, 'kid', 'p1');
    await put(h, 'kid', 'p2');
    const res = await put(h, 'kid', 'p3');
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('PARENTS_LIMIT_REACHED');
  });

  it('refuse un onzième enfant', async () => {
    const h = harness();
    await setup(h);
    for (let i = 0; i < 10; i++) {
      await seedAccount(h.db, {
        id: `c${i}`,
        birthDate: yearsAgo(8),
        email: null,
      });
      seedLink(h.db, `c${i}`, 'p1');
    }
    const res = await put(h, 'kid', 'p1');
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('CHILDREN_LIMIT_REACHED');
  });

  it.each([
    ['mineur', 'minor'],
    ['sans accès', 'noaccess'],
    ['inconnu', 'ghost'],
    ['le compte lui-même', 'kid'],
  ])('refuse un parent %s', async (_label, parentId) => {
    const h = harness();
    await setup(h);
    await seedAccount(h.db, { id: 'minor', birthDate: yearsAgo(15) });
    await seedAccount(h.db, {
      id: 'noaccess',
      birthDate: yearsAgo(40),
      email: null,
    });
    const res = await put(h, 'kid', parentId);
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('PARENT_NOT_ELIGIBLE');
  });

  it('refuse de relier un parent à un compte majeur', async () => {
    const h = harness();
    await setup(h);
    const res = await put(h, 'p2', 'p1');
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('CHILD_MUST_BE_MINOR');
  });

  it('404 sur un compte inconnu', async () => {
    const h = harness();
    await setup(h);
    expect((await put(h, 'ghost', 'p1')).status).toBe(404);
    expect((await del(h, 'ghost', 'p1')).status).toBe(404);
  });
});

describe('rôle « Parent » posé par le bureau (DF-021)', () => {
  it('garde la session ouverte du parent, le rôle arrive à la connexion suivante', async () => {
    const h = harness();
    await setup(h);
    h.db.userRoles.push({ user_id: 'kid', role: 'joueur' });
    await h.loginAs('p1');
    const parentSession = h.session();
    await h.loginAs('admin');

    expect((await put(h, 'kid', 'p1')).status).toBe(200);

    expect(h.db.userRoles).toContainEqual({ user_id: 'p1', role: 'parent' });
    h.resume(parentSession);
    expect((await h.request('/api/auth/me')).status).toBe(200);
    expect((await h.request('/api/shop')).status).toBe(403);
    await h.loginAs('p1');
    expect((await h.request('/api/shop')).status).not.toBe(403);
  });
});

describe('DELETE /users/:id/parents/:parentId', () => {
  it('délie un parent', async () => {
    const h = harness();
    await setup(h);
    await put(h, 'kid', 'p1');
    await put(h, 'kid', 'p2');
    const res = await del(h, 'kid', 'p1');
    expect(res.status).toBe(200);
    const { account } = (await res.json()) as { account: AccountDto };
    expect(account.parentIds).toEqual(['p2']);
  });

  it('délier un parent non relié répond 200', async () => {
    const h = harness();
    await setup(h);
    expect((await del(h, 'kid', 'p1')).status).toBe(200);
  });

  it('refuse de délier le dernier parent d’un compte sans accès', async () => {
    const h = harness();
    await setup(h);
    await put(h, 'kid', 'p1');
    const res = await del(h, 'kid', 'p1');
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('LAST_PARENT_FORBIDDEN');
  });

  it('permet de délier quand il reste un autre parent', async () => {
    const h = harness();
    await setup(h);
    await put(h, 'kid', 'p1');
    await put(h, 'kid', 'p2');
    expect((await del(h, 'kid', 'p1')).status).toBe(200);
  });

  it('permet de délier le dernier parent d’un enfant avec accès', async () => {
    const h = harness();
    await setup(h);
    await seedAccount(h.db, { id: 'teen', birthDate: yearsAgo(16) });
    seedLink(h.db, 'teen', 'p1');
    expect((await del(h, 'teen', 'p1')).status).toBe(200);
    expect(h.db.userParents).toHaveLength(0);
  });
});

describe('accès aux routes de liens', () => {
  it('réservé au bureau-admin : coach 403, sans session 401', async () => {
    const h = harness();
    await setup(h);
    await seedAccount(h.db, {
      id: 'coach',
      birthDate: yearsAgo(30),
      roles: ['coach'],
    });
    await h.loginAs('coach');
    expect((await put(h, 'kid', 'p1')).status).toBe(403);
    expect((await del(h, 'kid', 'p1')).status).toBe(403);
    h.logout();
    expect((await put(h, 'kid', 'p1')).status).toBe(401);
  });
});
