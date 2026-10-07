import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PUSH_AUTH_LENGTH,
  PUSH_ERROR_CODES,
  PUSH_P256DH_LENGTH,
  PUSH_TEST_MIN_INTERVAL_MS,
} from '@pumas/shared-contracts';
import { createApp } from '../app';
import {
  CLE_DERNIER_ENVOI_NOUVEAU_COMPTE,
  NOUVEAU_COMPTE_MIN_INTERVAL_MS,
} from '../auth/nouveau-compte-notification';
import type { AppEnv } from '../bindings';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import { genererClesAbonnement, genererClesVapid } from '../testing/push-keys';

/**
 * Harness dédié : cookie jar + ExecutionContext factice pour capturer les
 * envois différés (`waitUntil`) et pouvoir les attendre dans les tests.
 */
async function harness() {
  const app = createApp();
  const vapid = await genererClesVapid();
  const db = new FakeD1Database();
  const cache = new FakeKVNamespace();
  const env = {
    DB: db,
    SESSIONS: new FakeKVNamespace(),
    CACHE: cache,
    SESSION_SECRET: 'test-secret-please-change',
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: 'mailto:test@example.com',
  } as unknown as AppEnv['Bindings'];

  const differes: Promise<unknown>[] = [];
  // Seuls `waitUntil`/`passThroughOnException` servent aux routes testées ;
  // double partiel converti via `unknown`, comme les bindings ci-dessus.
  const ctx = {
    waitUntil: (p: Promise<unknown>) => {
      differes.push(p);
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

  async function connecter(email: string) {
    await request(
      '/api/auth/register',
      json('POST', {
        email,
        password: 'password123',
        firstName: 'Sophie',
        lastName: 'Bidegain',
        birthDate: '1987-07-02',
      }),
    );
    await request(
      '/api/auth/login',
      json('POST', {
        email,
        password: 'password123',
      }),
    );
  }

  return {
    request,
    connecter,
    db,
    cache,
    vapidPublicKey: vapid.publicKey,
    attendreDifferes: () => Promise.allSettled(differes),
    deconnecterCookie: () => {
      cookie = '';
    },
  };
}

function json(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

async function corpsAbonnement(
  endpoint = 'https://fcm.googleapis.com/fcm/send/1',
) {
  return { endpoint, ...(await genererClesAbonnement()) };
}

describe('routes push (spec §4)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('exige une session sur les quatre routes (401)', async () => {
    const h = await harness();
    const corps = await corpsAbonnement();
    const cas: [string, RequestInit][] = [
      ['/api/push/cle-publique', {}],
      ['/api/push/abonnement', json('PUT', corps)],
      ['/api/push/abonnement', json('DELETE', { endpoint: corps.endpoint })],
      ['/api/push/test', json('POST', { endpoint: corps.endpoint })],
    ];
    for (const [path, init] of cas) {
      const res = await h.request(path, init);
      expect(res.status, path).toBe(401);
    }
  });

  it('les clés de test ont les tailles exactes d’un vrai navigateur', async () => {
    const cles = await genererClesAbonnement();
    expect(cles.p256dh).toHaveLength(PUSH_P256DH_LENGTH);
    expect(cles.auth).toHaveLength(PUSH_AUTH_LENGTH);
  });

  it('GET cle-publique renvoie la clé VAPID publique de l’env', async () => {
    const h = await harness();
    await h.connecter('a@x.fr');
    const res = await h.request('/api/push/cle-publique');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { publicKey: string };
    expect(body.publicKey).toBe(h.vapidPublicKey);
  });

  it('PUT abonnement : 204, upsert, réassignation entre comptes', async () => {
    const h = await harness();
    const corps = await corpsAbonnement();

    await h.connecter('u1@x.fr');
    expect(
      (await h.request('/api/push/abonnement', json('PUT', corps))).status,
    ).toBe(204);

    h.deconnecterCookie();
    await h.connecter('u2@x.fr');
    await h.request('/api/push/abonnement', json('PUT', corps));

    expect(h.db.pushSubscriptions).toHaveLength(1);
    const u2 = h.db.users.find((u) => u.email === 'u2@x.fr');
    expect(h.db.pushSubscriptions[0].user_id).toBe(u2?.id);
  });

  it('PUT abonnement invalide : 400 VALIDATION_ERROR, rien en base', async () => {
    const h = await harness();
    await h.connecter('a@x.fr');
    const cles = await genererClesAbonnement();
    const invalides = [
      { endpoint: 'http://fcm.googleapis.com/fcm/send/1', ...cles },
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/1',
        ...cles,
        p256dh: '',
      },
      // Hôte hors liste blanche des push services (anti-SSRF).
      { endpoint: 'https://interne.example/1', ...cles },
      // Clé de taille inexacte (65 octets attendus pour p256dh).
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/1',
        ...cles,
        p256dh: cles.p256dh.slice(1),
      },
      {},
    ];
    for (const corps of invalides) {
      const res = await h.request('/api/push/abonnement', json('PUT', corps));
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({
        error: { code: 'VALIDATION_ERROR' },
      });
    }
    expect(h.db.pushSubscriptions).toHaveLength(0);
  });

  it('DELETE abonnement invalide : 400 VALIDATION_ERROR', async () => {
    const h = await harness();
    await h.connecter('a@x.fr');
    const invalides = [
      { endpoint: 'http://fcm.googleapis.com/fcm/send/1' },
      {},
    ];
    for (const corps of invalides) {
      const res = await h.request(
        '/api/push/abonnement',
        json('DELETE', corps),
      );
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({
        error: { code: 'VALIDATION_ERROR' },
      });
    }
  });

  it('DELETE abonnement : borné au compte courant, idempotent (204)', async () => {
    const h = await harness();
    const corps = await corpsAbonnement();
    await h.connecter('u1@x.fr');
    await h.request('/api/push/abonnement', json('PUT', corps));

    h.deconnecterCookie();
    await h.connecter('u2@x.fr');
    const resAutrui = await h.request(
      '/api/push/abonnement',
      json('DELETE', { endpoint: corps.endpoint }),
    );
    expect(resAutrui.status).toBe(204); // idempotent, sans fuite d'existence
    expect(h.db.pushSubscriptions).toHaveLength(1);

    h.deconnecterCookie();
    await h.connecter('u1@x.fr');
    await h.request(
      '/api/push/abonnement',
      json('DELETE', { endpoint: corps.endpoint }),
    );
    expect(h.db.pushSubscriptions).toHaveLength(0);
  });

  it('POST test invalide : 400 VALIDATION_ERROR, aucun envoi', async () => {
    const h = await harness();
    await h.connecter('a@x.fr');
    const invalides = [
      { endpoint: 'http://fcm.googleapis.com/fcm/send/1' },
      {},
    ];
    for (const corps of invalides) {
      const res = await h.request('/api/push/test', json('POST', corps));
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({
        error: { code: 'VALIDATION_ERROR' },
      });
    }
    await h.attendreDifferes();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST test sur un endpoint inconnu : 404, aucun envoi', async () => {
    const h = await harness();
    await h.connecter('u1@x.fr');
    const res = await h.request(
      '/api/push/test',
      json('POST', {
        endpoint: 'https://fcm.googleapis.com/fcm/send/jamais-abonne',
      }),
    );
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: { code: 'PUSH_SUBSCRIPTION_NOT_FOUND' },
    });
    await h.attendreDifferes();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST test : 202 et envoi au seul appareil visé', async () => {
    const h = await harness();
    await h.connecter('u1@x.fr');
    const a = await corpsAbonnement('https://fcm.googleapis.com/fcm/send/a');
    const b = await corpsAbonnement('https://fcm.googleapis.com/fcm/send/b');
    await h.request('/api/push/abonnement', json('PUT', a));
    await h.request('/api/push/abonnement', json('PUT', b));

    const res = await h.request(
      '/api/push/test',
      json('POST', { endpoint: 'https://fcm.googleapis.com/fcm/send/a' }),
    );
    expect(res.status).toBe(202);
    await h.attendreDifferes();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://fcm.googleapis.com/fcm/send/a',
    );
  });

  it('POST test sur l’endpoint d’autrui : 404, aucun envoi', async () => {
    const h = await harness();
    const corps = await corpsAbonnement();
    await h.connecter('u1@x.fr');
    await h.request('/api/push/abonnement', json('PUT', corps));

    h.deconnecterCookie();
    await h.connecter('u2@x.fr');
    const res = await h.request(
      '/api/push/test',
      json('POST', { endpoint: corps.endpoint }),
    );
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: { code: 'PUSH_SUBSCRIPTION_NOT_FOUND' },
    });
    await h.attendreDifferes();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('POST test — limite par compte (KV CACHE)', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    async function abonneEtConnecte(email: string, endpoint: string) {
      const h = await harness();
      await h.connecter(email);
      await h.request(
        '/api/push/abonnement',
        json('PUT', await corpsAbonnement(endpoint)),
      );
      return h;
    }

    const tester = (h: Awaited<ReturnType<typeof harness>>, endpoint: string) =>
      h.request('/api/push/test', json('POST', { endpoint }));

    it('un 2e test moins de 10 s après : 429 PUSH_TEST_RATE_LIMITED, un seul envoi', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const endpoint = 'https://fcm.googleapis.com/fcm/send/a';
      const h = await abonneEtConnecte('u1@x.fr', endpoint);

      expect((await tester(h, endpoint)).status).toBe(202);
      vi.advanceTimersByTime(PUSH_TEST_MIN_INTERVAL_MS - 1);
      const res = await tester(h, endpoint);

      expect(res.status).toBe(429);
      await expect(res.json()).resolves.toMatchObject({
        error: { code: PUSH_ERROR_CODES.TEST_RATE_LIMITED },
      });
      await h.attendreDifferes();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('10 s après le dernier test : de nouveau accepté (202)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const endpoint = 'https://fcm.googleapis.com/fcm/send/a';
      const h = await abonneEtConnecte('u1@x.fr', endpoint);

      expect((await tester(h, endpoint)).status).toBe(202);
      vi.advanceTimersByTime(PUSH_TEST_MIN_INTERVAL_MS);
      expect((await tester(h, endpoint)).status).toBe(202);
      await h.attendreDifferes();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('la limite est propre à chaque compte', async () => {
      const h = await abonneEtConnecte(
        'u1@x.fr',
        'https://fcm.googleapis.com/fcm/send/a',
      );
      expect(
        (await tester(h, 'https://fcm.googleapis.com/fcm/send/a')).status,
      ).toBe(202);

      h.deconnecterCookie();
      await h.connecter('u2@x.fr');
      await h.request(
        '/api/push/abonnement',
        json(
          'PUT',
          await corpsAbonnement('https://fcm.googleapis.com/fcm/send/b'),
        ),
      );
      expect(
        (await tester(h, 'https://fcm.googleapis.com/fcm/send/b')).status,
      ).toBe(202);
    });

    it('horodatage stocké par compte, TTL ≥ minimum KV (60 s) et ≥ intervalle de l’auto-test', async () => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/a';
      const h = await abonneEtConnecte('u1@x.fr', endpoint);
      const put = vi.spyOn(h.cache, 'put');

      await tester(h, endpoint);
      // Envoi différé attendu : sinon il fuit sur le `fetch` du test suivant.
      await h.attendreDifferes();

      const u1 = h.db.users.find((u) => u.email === 'u1@x.fr');
      expect(put).toHaveBeenCalledWith(
        `push-test:${u1?.id}`,
        expect.any(String),
        expect.anything(),
      );
      // Une clé expirée avant la fin de l'intervalle affaiblirait la limite.
      const { expirationTtl } = put.mock.calls[0][2] as {
        expirationTtl: number;
      };
      expect(expirationTtl).toBeGreaterThanOrEqual(60);
      expect(expirationTtl * 1000).toBeGreaterThanOrEqual(
        PUSH_TEST_MIN_INTERVAL_MS,
      );
    });

    it('écriture KV refusée (> 1 écriture/s sur la clé) : refus par défaut (429), aucun envoi, erreur loggée', async () => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/a';
      const h = await abonneEtConnecte('u1@x.fr', endpoint);
      vi.spyOn(h.cache, 'put').mockRejectedValueOnce(
        new Error('KV PUT failed: 429 Too Many Requests'),
      );
      const log = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);

      const res = await tester(h, endpoint);
      const corps = await res.json();

      expect(res.status).toBe(429);
      expect(corps).toMatchObject({
        error: { code: PUSH_ERROR_CODES.TEST_RATE_LIMITED },
      });
      await h.attendreDifferes();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('push-test'),
        expect.any(Error),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(endpoint);
    });

    it('lecture KV en échec : refus par défaut (429, pas 500), aucun envoi, erreur loggée', async () => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/a';
      const h = await abonneEtConnecte('u1@x.fr', endpoint);
      vi.spyOn(h.cache, 'get').mockRejectedValueOnce(
        new Error('KV GET failed'),
      );
      const log = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);

      const res = await tester(h, endpoint);

      expect(res.status).toBe(429);
      await expect(res.json()).resolves.toMatchObject({
        error: { code: PUSH_ERROR_CODES.TEST_RATE_LIMITED },
      });
      await h.attendreDifferes();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('push-test'),
        expect.any(Error),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(endpoint);
    });

    it.each(['pas-un-nombre', '', '   ', '0', 'Infinity', '-Infinity'])(
      'horodatage KV illisible (%j) : refus par défaut (429), aucun envoi, loggé',
      async (valeur) => {
        const endpoint = 'https://fcm.googleapis.com/fcm/send/a';
        const h = await abonneEtConnecte('u1@x.fr', endpoint);
        vi.spyOn(h.cache, 'get').mockResolvedValueOnce(valeur);
        const log = vi
          .spyOn(console, 'error')
          .mockImplementation(() => undefined);

        const res = await tester(h, endpoint);

        expect(res.status).toBe(429);
        await expect(res.json()).resolves.toMatchObject({
          error: { code: PUSH_ERROR_CODES.TEST_RATE_LIMITED },
        });
        await h.attendreDifferes();
        expect(fetchMock).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith(expect.stringContaining('push-test'));
        expect(JSON.stringify(log.mock.calls)).not.toContain(endpoint);
      },
    );

    it('un test refusé (404) ne consomme pas le créneau', async () => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/a';
      const h = await abonneEtConnecte('u1@x.fr', endpoint);

      expect(
        (await tester(h, 'https://fcm.googleapis.com/fcm/send/inconnu')).status,
      ).toBe(404);
      expect((await tester(h, endpoint)).status).toBe(202);
    });
  });

  describe('inscription → notification du bureau (DF-009)', () => {
    afterEach(() => vi.useRealTimers());

    type H = Awaited<ReturnType<typeof harness>>;

    /** Compte connecté + abonné sur `endpoint`, puis cookie oublié. */
    async function abonne(h: H, email: string, endpoint: string) {
      await h.connecter(email);
      await h.request(
        '/api/push/abonnement',
        json('PUT', await corpsAbonnement(endpoint)),
      );
      h.deconnecterCookie();
    }

    /** Donne `bureau-admin` en base (lu à l'envoi, pas figé en session). */
    function promouvoir(h: H, email: string) {
      const user = h.db.users.find((u) => u.email === email);
      if (!user) throw new Error(`compte ${email} absent`);
      h.db.userRoles.push({ user_id: user.id, role: 'bureau-admin' });
    }

    const inscrire = (h: H, email: string) =>
      h.request(
        '/api/auth/register',
        json('POST', {
          email,
          password: 'password123',
          firstName: 'Lucas',
          lastName: 'Etchegaray',
          birthDate: '2011-11-28',
        }),
      );

    it('pousse aux appareils des bureau-admin, et à eux seuls ; 201 inchangé', async () => {
      const h = await harness();
      // Ordre important : les comptes sans le rôle s'inscrivent AVANT qu'un
      // bureau-admin existe, sinon leur propre inscription le notifierait.
      await abonne(
        h,
        'coach@x.fr',
        'https://fcm.googleapis.com/fcm/send/coach',
      );
      await abonne(
        h,
        'admin@x.fr',
        'https://fcm.googleapis.com/fcm/send/admin-1',
      );
      await abonne(
        h,
        'admin@x.fr',
        'https://fcm.googleapis.com/fcm/send/admin-2',
      );
      promouvoir(h, 'admin@x.fr');
      await h.attendreDifferes();
      fetchMock.mockClear();

      const res = await inscrire(h, 'lucas@x.fr');

      expect(res.status).toBe(201);
      await h.attendreDifferes();
      const urls = (fetchMock.mock.calls as [string][]).map(([u]) => u).sort();
      expect(urls).toEqual([
        'https://fcm.googleapis.com/fcm/send/admin-1',
        'https://fcm.googleapis.com/fcm/send/admin-2',
      ]);
      await expect(
        h.cache.get(CLE_DERNIER_ENVOI_NOUVEAU_COMPTE),
      ).resolves.not.toBeNull();
    });

    it('une rafale d’inscriptions dans la fenêtre ne produit qu’un envoi', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const h = await harness();
      await abonne(
        h,
        'admin@x.fr',
        'https://fcm.googleapis.com/fcm/send/admin',
      );
      await h.attendreDifferes();
      promouvoir(h, 'admin@x.fr');
      fetchMock.mockClear();

      await inscrire(h, 'l1@x.fr');
      vi.advanceTimersByTime(4 * 60 * 1000);
      await inscrire(h, 'l2@x.fr');
      vi.advanceTimersByTime(5 * 60 * 1000);
      await inscrire(h, 'l3@x.fr');
      await h.attendreDifferes();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(NOUVEAU_COMPTE_MIN_INTERVAL_MS);
      await inscrire(h, 'l4@x.fr');
      await h.attendreDifferes();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('sans bureau-admin abonné : aucun fetch, fenêtre intacte', async () => {
      const h = await harness();
      await abonne(
        h,
        'coach@x.fr',
        'https://fcm.googleapis.com/fcm/send/coach',
      );
      fetchMock.mockClear();

      await inscrire(h, 'lucas@x.fr');
      await h.attendreDifferes();

      expect(fetchMock).not.toHaveBeenCalled();
      await expect(
        h.cache.get(CLE_DERNIER_ENVOI_NOUVEAU_COMPTE),
      ).resolves.toBeNull();
    });
  });
});
