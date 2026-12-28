import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_CONTACT_DETAILS } from '@pumas/shared-contracts';
import type {
  ChildResponse,
  ProfileResponse,
  Role,
} from '@pumas/shared-contracts';
import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import {
  PASSWORD_RESET_LINK_TTL_MS,
  generateResetToken,
  hashResetToken,
} from '../auth/password-reset-token';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';
import { FamilyRepository } from '../family/family-repository';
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
  async function login(email: string, password: string) {
    cookie = '';
    return request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  }
  async function loginAs(id: string) {
    await login(`${id}@x.fr`, 'password123');
  }
  return {
    db,
    request,
    login,
    loginAs,
    logout: () => {
      cookie = '';
    },
    /** The current session cookie, to come back to it with `resume`. */
    session: () => cookie,
    resume: (saved: string) => {
      cookie = saved;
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
  it('ignore un groupe de coordonnées : enfant créé sans coordonnées', async () => {
    const h = await parentHarness();

    const res = await h.request(
      '/api/profil/enfants',
      send('POST', {
        ...identity(yearsAgo(10)),
        contactDetails: {
          phone: '0612345678',
          address: null,
          enteredContacts: [],
        },
      }),
    );

    expect(res.status).toBe(201);
    const { child } = (await res.json()) as ChildResponse;
    expect(child.contactDetails).toEqual(EMPTY_CONTACT_DETAILS);
    expect(h.db.users.find((u) => u.id === child.id)?.phone).toBeNull();
  });
});

describe('POST /profil/enfants — rôle « Parent » (DF-021)', () => {
  const create = (h: H) =>
    h.request('/api/profil/enfants', send('POST', identity(yearsAgo(10))));
  const sessionRoles = async (h: H) => {
    const res = await h.request('/api/auth/me');
    return ((await res.json()) as { user: { roles: Role[] } }).user.roles;
  };

  it('remplace la session au premier enfant : le rôle est actif sans reconnexion', async () => {
    const h = await parentHarness();
    const before = h.session();
    expect((await h.request('/api/shop')).status).toBe(403);

    expect((await create(h)).status).toBe(201);

    const after = h.session();
    expect(after).not.toBe(before);
    expect(await sessionRoles(h)).toEqual(['parent']);
    expect((await h.request('/api/shop')).status).not.toBe(403);
    h.resume(before);
    expect((await h.request('/api/auth/me')).status).toBe(401);
  });

  it('garde la session quand elle porte déjà le rôle', async () => {
    const h = await parentHarness();
    await create(h);
    const before = h.session();

    expect((await create(h)).status).toBe(201);

    expect(h.session()).toBe(before);
  });

  it('ne remplace pas une session révoquée pendant la création', async () => {
    const h = await parentHarness();
    const before = h.session();
    const createChild = FamilyRepository.prototype.createChild;
    vi.spyOn(FamilyRepository.prototype, 'createChild').mockImplementationOnce(
      async function (this: FamilyRepository, input) {
        const id = await createChild.call(this, input);
        const row = h.db.users.find((u) => u.id === 'p1');
        if (row) row.session_generation += 1;
        return id;
      },
    );

    expect((await create(h)).status).toBe(201);

    expect(h.session()).toBe(before);
    expect((await h.request('/api/auth/me')).status).toBe(401);
  });

  it('répond 201 et garde la session quand son remplacement échoue', async () => {
    const h = await parentHarness();
    const before = h.session();
    vi.spyOn(FakeKVNamespace.prototype, 'put').mockRejectedValueOnce(
      new Error('KV indisponible'),
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect((await create(h)).status).toBe(201);

    expect(h.db.userParents).toHaveLength(1);
    expect(h.session()).toBe(before);
    expect((await h.request('/api/auth/me')).status).toBe(200);
    expect(log).toHaveBeenCalledOnce();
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
    const before = { ...h.db.users.find((u) => u.id === 'kid') };

    const put = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', identity(yearsAgo(18))),
    );
    const del = await h.request('/api/profil/enfants/kid', send('DELETE'));

    expect(put.status).toBe(403);
    expect(await errorCode(put)).toBe('CHILD_IS_ADULT');
    expect(del.status).toBe(403);
    expect(await errorCode(del)).toBe('CHILD_IS_ADULT');
    expect(h.db.users.find((u) => u.id === 'kid')).toEqual(before);
  });
});

describe('PUT /profil/enfants/:id : coordonnées de l’enfant', () => {
  const contactDetails = {
    phone: '06 45 21 78 90',
    address: {
      street: '12 rue des Pyrénées',
      postalCode: '64000',
      city: 'Pau',
    },
    enteredContacts: [{ name: 'Jean Bidegain', phone: '06.12.34.56.78' }],
  };
  const saved = {
    phone: '0645217890',
    address: {
      street: '12 rue des Pyrénées',
      postalCode: '64000',
      city: 'Pau',
    },
    enteredContacts: [{ name: 'Jean Bidegain', phone: '0612345678' }],
    emergencyContacts: [
      { name: 'Jean Bidegain', phone: '0612345678', parentId: null },
    ],
  };
  const kid = (h: H) => h.db.users.find((u) => u.id === 'kid');

  /** Signed-in parent `p1` with a linked child `kid` without access. */
  async function withKid(birthDate = yearsAgo(10)): Promise<H> {
    const h = await parentHarness();
    await seedAccount(h.db, { id: 'kid', birthDate, email: null });
    seedLink(h.db, 'kid', 'p1');
    return h;
  }

  it('enregistre le groupe et rend les coordonnées normalisées', async () => {
    const h = await withKid();

    const res = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', { ...identity(yearsAgo(10)), contactDetails }),
    );

    expect(res.status).toBe(200);
    const { child } = (await res.json()) as ChildResponse;
    expect(child.contactDetails).toEqual(saved);
    expect(kid(h)).toMatchObject({
      phone: '0645217890',
      address_city: 'Pau',
      emergency_contact1_phone: '0612345678',
    });
  });

  it('sans groupe, laisse les coordonnées enregistrées intactes', async () => {
    const h = await withKid();
    await h.request(
      '/api/profil/enfants/kid',
      send('PUT', { ...identity(yearsAgo(10)), contactDetails }),
    );

    const res = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', { ...identity(yearsAgo(10)), firstName: 'Nora' }),
    );

    expect(res.status).toBe(200);
    const { child } = (await res.json()) as ChildResponse;
    expect(child.firstName).toBe('Nora');
    expect(child.contactDetails).toEqual(saved);
  });

  it('refuse un groupe invalide : 400, rien d’écrit', async () => {
    const h = await withKid();
    const before = { ...kid(h) };

    const res = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', {
        ...identity(yearsAgo(10)),
        firstName: 'Nora',
        contactDetails: { ...contactDetails, phone: '123' },
      }),
    );

    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe('VALIDATION_ERROR');
    expect(kid(h)).toEqual(before);
  });

  it('répond 404 pour l’enfant d’un autre parent, base inchangée', async () => {
    const h = await parentHarness();
    await seedAccount(h.db, { id: 'p2', birthDate: yearsAgo(40) });
    await seedAccount(h.db, { id: 'kid', birthDate: yearsAgo(8), email: null });
    seedLink(h.db, 'kid', 'p2');
    const before = { ...kid(h) };

    const res = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', { ...identity(yearsAgo(8)), contactDetails }),
    );

    expect(res.status).toBe(404);
    expect(kid(h)).toEqual(before);
  });

  it('refuse un enfant majeur sans accès, montré sans coordonnées dans le profil', async () => {
    const h = await withKid(yearsAgo(18));
    Object.assign(kid(h) ?? {}, { phone: '0645217890' });
    const before = { ...kid(h) };

    const res = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', { ...identity(yearsAgo(18)), contactDetails }),
    );

    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe('CHILD_IS_ADULT');
    expect(kid(h)).toEqual(before);
    const { profile } = (await (
      await h.request('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.children).toEqual([
      expect.objectContaining({ id: 'kid', contactDetails: null }),
    ]);
  });

  it('sans contact saisi, le parent appelant qui a un numéro est le seul contact effectif', async () => {
    const h = await withKid();
    await seedAccount(h.db, {
      id: 'p2',
      firstName: 'Paul',
      lastName: 'Martin',
      birthDate: yearsAgo(42),
    });
    seedLink(h.db, 'kid', 'p2');
    Object.assign(h.db.users.find((u) => u.id === 'p1') ?? {}, {
      first_name: 'Anne',
      last_name: 'Dupont',
      phone: '0600000001',
    });

    const res = await h.request(
      '/api/profil/enfants/kid',
      send('PUT', identity(yearsAgo(10))),
    );

    expect(res.status).toBe(200);
    const { child } = (await res.json()) as ChildResponse;
    expect(child.contactDetails?.emergencyContacts).toEqual([
      { name: 'Anne Dupont', phone: '0600000001', parentId: 'p1' },
    ]);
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

const errorCode = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;

/** Signed-in parent `p1` with a linked child `kid`. */
async function withLinkedChild(
  options: { birthDate?: string; email?: string | null; roles?: Role[] } = {},
): Promise<H> {
  const h = await harness();
  await seedAccount(h.db, { id: 'p1', birthDate: yearsAgo(40) });
  await seedAccount(h.db, {
    id: 'kid',
    birthDate: options.birthDate ?? yearsAgo(14),
    email: options.email,
    roles: options.roles,
  });
  seedLink(h.db, 'kid', 'p1');
  await h.loginAs('p1');
  return h;
}

const giveAccess = (email = 'lola@x.fr', password = 'child-pass-1') =>
  send('PUT', { email, password, currentPassword: 'password123' });
const changeEmail = (email: string) =>
  send('PUT', { email, currentPassword: 'password123' });
const removeAccess = (currentPassword = 'password123') =>
  send('DELETE', { currentPassword });

/** A pending reset request and a valid link for `userId`; returns the token. */
async function seedReset(h: H, userId: string): Promise<string> {
  const token = generateResetToken();
  const now = Date.now();
  const resets = new PasswordResetRepository(h.db as unknown as D1Database);
  await resets.createLink({
    userId,
    tokenHash: await hashResetToken(token),
    now: new Date(now).toISOString(),
    expiresAt: new Date(now + PASSWORD_RESET_LINK_TTL_MS).toISOString(),
  });
  h.db.passwordResetRequests.push({
    user_id: userId,
    requested_at: new Date(now).toISOString(),
  });
  return token;
}

describe('accès de l’enfant', () => {
  it('donne l’accès : l’enfant peut se connecter', async () => {
    const h = await withLinkedChild({ email: null });

    const res = await h.request('/api/profil/enfants/kid/acces', giveAccess());

    expect(res.status).toBe(200);
    const { child } = (await res.json()) as ChildResponse;
    expect(child.email).toBe('lola@x.fr');
    expect((await h.login('lola@x.fr', 'child-pass-1')).status).toBe(200);
  });

  it('refuse un mot de passe d’enfant trop court', async () => {
    const h = await withLinkedChild({ email: null });

    const res = await h.request(
      '/api/profil/enfants/kid/acces',
      giveAccess('lola@x.fr', 'short'),
    );

    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe('VALIDATION_ERROR');
    expect(h.db.users.find((u) => u.id === 'kid')?.email).toBeNull();
  });

  it('ne dit rien de l’email tant que le mot de passe du parent est faux', async () => {
    const h = await withLinkedChild({ email: null });
    await seedAccount(h.db, { id: 'taken', birthDate: yearsAgo(30) });
    await seedAccount(h.db, { id: 'teen', birthDate: yearsAgo(15) });
    seedLink(h.db, 'teen', 'p1');

    const give = await h.request(
      '/api/profil/enfants/kid/acces',
      send('PUT', {
        email: 'taken@x.fr',
        password: 'child-pass-1',
        currentPassword: 'wrong-password',
      }),
    );
    const change = await h.request(
      '/api/profil/enfants/teen/email',
      send('PUT', { email: 'taken@x.fr', currentPassword: 'wrong-password' }),
    );

    expect(give.status).toBe(403);
    expect(await errorCode(give)).toBe('INVALID_CURRENT_PASSWORD');
    expect(change.status).toBe(403);
    expect(await errorCode(change)).toBe('INVALID_CURRENT_PASSWORD');
  });

  it('refuse un email déjà pris, celui du parent compris', async () => {
    const h = await withLinkedChild({ email: null });
    await seedAccount(h.db, { id: 'teen', birthDate: yearsAgo(15) });
    seedLink(h.db, 'teen', 'p1');

    const give = await h.request(
      '/api/profil/enfants/kid/acces',
      giveAccess(' P1@X.fr '),
    );
    const change = await h.request(
      '/api/profil/enfants/teen/email',
      changeEmail(' P1@X.fr '),
    );

    expect(give.status).toBe(409);
    expect(await errorCode(give)).toBe('EMAIL_ALREADY_USED');
    expect(change.status).toBe(409);
    expect(await errorCode(change)).toBe('EMAIL_ALREADY_USED');
    expect(h.db.users.find((u) => u.id === 'kid')?.email).toBeNull();
    expect(h.db.users.find((u) => u.id === 'teen')?.email).toBe('teen@x.fr');
  });

  it('refuse de donner un accès déjà donné', async () => {
    const h = await withLinkedChild();

    const res = await h.request('/api/profil/enfants/kid/acces', giveAccess());

    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe('ACCESS_ALREADY_GIVEN');
    expect(h.db.users.find((u) => u.id === 'kid')?.email).toBe('kid@x.fr');
  });

  it('change l’email et déconnecte l’enfant', async () => {
    const h = await withLinkedChild();
    await h.loginAs('kid');
    const childSession = h.session();
    await h.loginAs('p1');

    const res = await h.request(
      '/api/profil/enfants/kid/email',
      changeEmail(' Lola@X.fr '),
    );

    expect(res.status).toBe(200);
    const { child } = (await res.json()) as ChildResponse;
    expect(child.email).toBe('lola@x.fr');
    h.resume(childSession);
    expect((await h.request('/api/auth/me')).status).toBe(401);
    expect((await h.login('lola@x.fr', 'password123')).status).toBe(200);
  });

  it('annule la demande et le lien de réinitialisation en attente', async () => {
    for (const action of [
      ['/api/profil/enfants/kid/email', changeEmail('lola@x.fr')],
      ['/api/profil/enfants/kid/acces', removeAccess()],
    ] as const) {
      const [path, init] = action;
      const h = await withLinkedChild();
      const token = await seedReset(h, 'kid');

      expect((await h.request(path, init)).status).toBe(200);

      expect(
        h.db.passwordResetRequests.filter((r) => r.user_id === 'kid'),
      ).toEqual([]);
      expect(
        h.db.passwordResetLinks.filter((r) => r.user_id === 'kid'),
      ).toEqual([]);
      const reset = await h.request(
        '/api/auth/password-reset',
        send('POST', { token, newPassword: 'another-pass-1' }),
      );
      expect(reset.status).toBe(400);
      expect(await errorCode(reset)).toBe('RESET_LINK_INVALID');
    }
  });

  it('retire l’accès : plus de connexion, plus d’abonnement', async () => {
    const h = await withLinkedChild({ roles: ['bureau-admin'] });
    await seedAccount(h.db, {
      id: 'admin',
      birthDate: yearsAgo(40),
      roles: ['bureau-admin'],
    });
    h.db.userTeams.push({ user_id: 'kid', team_id: 'team-1' });
    const keys = await genererClesAbonnement();
    h.db.pushSubscriptions.push({
      endpoint: 'https://fcm.googleapis.com/fcm/send/kid',
      user_id: 'kid',
      ...keys,
      created_at: new Date().toISOString(),
    });
    await h.loginAs('kid');
    const childSession = h.session();
    await h.loginAs('p1');

    const res = await h.request(
      '/api/profil/enfants/kid/acces',
      removeAccess(),
    );

    expect(res.status).toBe(200);
    const { child } = (await res.json()) as ChildResponse;
    expect(child.email).toBeNull();
    expect(h.db.users.find((u) => u.id === 'kid')).toMatchObject({
      email: null,
      password_hash: null,
      password_salt: null,
      password_iterations: null,
    });
    expect(h.db.pushSubscriptions.filter((s) => s.user_id === 'kid')).toEqual(
      [],
    );
    expect(h.db.userRoles).toContainEqual({
      user_id: 'kid',
      role: 'bureau-admin',
    });
    expect(h.db.userTeams).toContainEqual({
      user_id: 'kid',
      team_id: 'team-1',
    });
    expect(h.db.userParents).toEqual([
      expect.objectContaining({ user_id: 'kid', parent_id: 'p1' }),
    ]);
    h.resume(childSession);
    expect((await h.request('/api/auth/me')).status).toBe(401);
    const login = await h.login('kid@x.fr', 'password123');
    expect(login.status).toBe(401);
    expect(await errorCode(login)).toBe('INVALID_CREDENTIALS');
  });

  it('refuse de retirer l’accès du dernier bureau-admin', async () => {
    const h = await withLinkedChild({ roles: ['bureau-admin'] });

    const res = await h.request(
      '/api/profil/enfants/kid/acces',
      removeAccess(),
    );

    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe('LAST_ADMIN_FORBIDDEN');
    expect(h.db.users.find((u) => u.id === 'kid')?.email).toBe('kid@x.fr');
  });

  it('refuse de changer l’email ou de retirer l’accès d’un compte sans accès', async () => {
    const h = await withLinkedChild({ email: null });

    const change = await h.request(
      '/api/profil/enfants/kid/email',
      changeEmail('lola@x.fr'),
    );
    const remove = await h.request(
      '/api/profil/enfants/kid/acces',
      removeAccess(),
    );

    expect(change.status).toBe(409);
    expect(await errorCode(change)).toBe('ACCOUNT_WITHOUT_ACCESS');
    expect(remove.status).toBe(409);
    expect(await errorCode(remove)).toBe('ACCOUNT_WITHOUT_ACCESS');
    expect(h.db.users.find((u) => u.id === 'kid')?.email).toBeNull();
  });

  it('retirer puis redonner l’accès fixe un nouveau mot de passe', async () => {
    const h = await withLinkedChild();

    expect(
      (await h.request('/api/profil/enfants/kid/acces', removeAccess())).status,
    ).toBe(200);
    expect(
      (
        await h.request(
          '/api/profil/enfants/kid/acces',
          giveAccess('kid@x.fr', 'brand-new-pass'),
        )
      ).status,
    ).toBe(200);

    expect((await h.login('kid@x.fr', 'password123')).status).toBe(401);
    expect((await h.login('kid@x.fr', 'brand-new-pass')).status).toBe(200);
  });

  it('donner l’accès à un enfant majeur efface ses liens', async () => {
    const h = await withLinkedChild({ email: null, birthDate: yearsAgo(18) });

    const res = await h.request('/api/profil/enfants/kid/acces', giveAccess());

    expect(res.status).toBe(204);
    expect(h.db.userParents.filter((l) => l.user_id === 'kid')).toEqual([]);
    expect(h.db.users.find((u) => u.id === 'kid')?.email).toBe('lola@x.fr');
    const profile = (await (
      await h.request('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.profile.children).toEqual([]);
    const next = await h.request(
      '/api/profil/enfants/kid/email',
      changeEmail('other@x.fr'),
    );
    expect(next.status).toBe(404);
  });

  it('refuse l’accès donné entre-temps par l’autre parent, liens conservés', async () => {
    const h = await withLinkedChild({ email: null, birthDate: yearsAgo(18) });
    await seedAccount(h.db, { id: 'p2', birthDate: yearsAgo(40) });
    seedLink(h.db, 'kid', 'p2');
    const batch = h.db.batch.bind(h.db);
    // The other parent's write lands between the route's check and its own.
    vi.spyOn(h.db, 'batch').mockImplementationOnce(async (statements) => {
      const kid = h.db.users.find((u) => u.id === 'kid');
      if (kid) {
        Object.assign(kid, {
          email: 'first@x.fr',
          password_hash: 'h',
          password_salt: 's',
          password_iterations: 1,
        });
      }
      return batch(statements);
    });

    const res = await h.request('/api/profil/enfants/kid/acces', giveAccess());

    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe('ACCESS_ALREADY_GIVEN');
    expect(h.db.users.find((u) => u.id === 'kid')?.email).toBe('first@x.fr');
    expect(
      h.db.userParents
        .filter((l) => l.user_id === 'kid')
        .map((l) => l.parent_id),
    ).toEqual(['p1', 'p2']);
  });

  type Setup = (h: H) => Promise<void>;
  const targets: [string, Setup][] = [
    [
      'non relié',
      (h) =>
        seedAccount(h.db, { id: 'kid', email: null, birthDate: yearsAgo(8) }),
    ],
    ['inconnu', async () => undefined],
    [
      'majeur avec accès',
      async (h) => {
        await seedAccount(h.db, { id: 'kid', birthDate: yearsAgo(25) });
        seedLink(h.db, 'kid', 'p1');
      },
    ],
  ];
  const routes: [string, string, (password: string) => RequestInit][] = [
    [
      'donner l’accès',
      '/api/profil/enfants/kid/acces',
      (currentPassword) =>
        send('PUT', {
          email: 'lola@x.fr',
          password: 'child-pass-1',
          currentPassword,
        }),
    ],
    [
      'changer l’email',
      '/api/profil/enfants/kid/email',
      (currentPassword) => send('PUT', { email: 'lola@x.fr', currentPassword }),
    ],
    [
      'retirer l’accès',
      '/api/profil/enfants/kid/acces',
      (currentPassword) => send('DELETE', { currentPassword }),
    ],
  ];

  it.each(
    targets.flatMap(([label, setup]) =>
      routes.map(
        ([route, path, body]) => [route, label, setup, path, body] as const,
      ),
    ),
  )(
    'répond 404 pour un compte qui n’est pas relié (%s, %s)',
    async (_route, _label, setup, path, body) => {
      for (const currentPassword of ['password123', 'wrong-password']) {
        const h = await parentHarness();
        await setup(h);
        const users = h.db.users.map((u) => ({ ...u }));

        const res = await h.request(path, body(currentPassword));

        expect(res.status).toBe(404);
        expect(await errorCode(res)).toBe('USER_NOT_FOUND');
        expect(h.db.users).toEqual(users);
      }
    },
  );

  it('le parent ne peut pas changer le mot de passe d’un enfant qui a un accès', async () => {
    const h = await withLinkedChild();
    const before = h.db.users.find((u) => u.id === 'kid')?.password_hash;

    const give = await h.request(
      '/api/profil/enfants/kid/acces',
      giveAccess('kid@x.fr', 'hijacked-pass'),
    );
    const change = await h.request(
      '/api/profil/enfants/kid/email',
      send('PUT', {
        email: 'kid@x.fr',
        password: 'hijacked-pass',
        currentPassword: 'password123',
      }),
    );

    expect(give.status).toBe(409);
    expect(await errorCode(give)).toBe('ACCESS_ALREADY_GIVEN');
    expect(change.status).toBe(200);
    expect(h.db.users.find((u) => u.id === 'kid')?.password_hash).toBe(before);
    expect((await h.login('kid@x.fr', 'hijacked-pass')).status).toBe(401);
  });
});

describe('écritures concurrentes', () => {
  /**
   * The next batch or statement run sees `change` applied first: another
   * write lands between the route's checks and its own.
   */
  function meanwhile(h: H, change: () => void) {
    const batch = h.db.batch.bind(h.db);
    const prepare = h.db.prepare.bind(h.db);
    let done = false;
    const once = () => {
      if (!done) change();
      done = true;
    };
    vi.spyOn(h.db, 'batch').mockImplementation(async (statements) => {
      once();
      return batch(statements);
    });
    vi.spyOn(h.db, 'prepare').mockImplementation((sql) => {
      const statement = prepare(sql);
      if (!/^\s*(UPDATE|DELETE)/.test(sql)) return statement;
      const run = statement.run.bind(statement);
      statement.run = async () => {
        once();
        return run();
      };
      return statement;
    });
  }
  const unlink = (h: H) => () => {
    h.db.userParents.splice(0, h.db.userParents.length);
  };

  it.each([
    ['corriger l’identité', send('PUT', identity(yearsAgo(9)))],
    ['supprimer le compte', send('DELETE')],
  ] as const)(
    '%s : 404 sans rien écrire si le lien a été supprimé entre-temps',
    async (_label, init) => {
      const h = await withLinkedChild({ email: null });
      meanwhile(h, unlink(h));
      const before = h.db.users.find((u) => u.id === 'kid');
      const snapshot = { ...before };

      const res = await h.request('/api/profil/enfants/kid', init);

      expect(res.status).toBe(404);
      expect(await errorCode(res)).toBe('USER_NOT_FOUND');
      expect(h.db.users.find((u) => u.id === 'kid')).toEqual(snapshot);
    },
  );

  it.each([
    ['donner l’accès', '/api/profil/enfants/kid/acces', giveAccess(), null],
    [
      'changer l’email',
      '/api/profil/enfants/kid/email',
      changeEmail('new@x.fr'),
      'kid@x.fr',
    ],
    [
      'retirer l’accès',
      '/api/profil/enfants/kid/acces',
      removeAccess(),
      'kid@x.fr',
    ],
  ] as const)(
    '%s : 404 sans rien écrire si le lien a été supprimé entre-temps',
    async (_label, path, init, email) => {
      const h = await withLinkedChild({ email });
      meanwhile(h, unlink(h));

      const res = await h.request(path, init);

      expect(res.status).toBe(404);
      expect(await errorCode(res)).toBe('USER_NOT_FOUND');
      expect(h.db.users.find((u) => u.id === 'kid')).toMatchObject({
        email,
        session_generation: 0,
      });
    },
  );

  it('changer l’email : 409 si l’autre parent a retiré l’accès entre-temps', async () => {
    const h = await withLinkedChild();
    meanwhile(h, () => {
      const kid = h.db.users.find((u) => u.id === 'kid');
      if (kid) {
        Object.assign(kid, {
          email: null,
          password_hash: null,
          password_salt: null,
          password_iterations: null,
        });
      }
    });

    const res = await h.request(
      '/api/profil/enfants/kid/email',
      changeEmail('new@x.fr'),
    );

    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe('ACCOUNT_WITHOUT_ACCESS');
    expect(h.db.users.find((u) => u.id === 'kid')?.email).toBeNull();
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
  vi.restoreAllMocks();
});
