import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../bindings';
import { FakeD1Database } from '../testing/fake-bindings';
import {
  genererAbonnementDechiffrable,
  genererClesAbonnement,
  genererClesVapid,
} from '../testing/push-keys';
import { envoyerAuxAbonnements, envoyerPush } from './envoyer';
import { listSubscriptionsOfUsers, upsertSubscription } from './subscriptions';

describe('envoyerPush (best effort, chiffrement réel)', () => {
  let fake: FakeD1Database;
  let env: Bindings;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    fake = new FakeD1Database();
    const vapid = await genererClesVapid();
    env = {
      DB: fake as unknown as D1Database,
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: 'mailto:test@example.com',
    } as unknown as Bindings;
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function abonner(endpoint: string, userId: string): Promise<void> {
    const cles = await genererClesAbonnement();
    await upsertSubscription(fake as unknown as D1Database, {
      endpoint,
      userId,
      ...cles,
    });
  }

  const notif = {
    type: 'test',
    titre: 'Titre',
    corps: 'Corps',
    url: '/notifications',
  };

  it('poste un corps chiffré et signé VAPID vers chaque abonnement', async () => {
    await abonner('https://fcm.googleapis.com/fcm/send/a', 'u1');
    await abonner('https://fcm.googleapis.com/fcm/send/b', 'u1');

    await envoyerPush(env, ['u1'], notif);

    // Envois parallèles : l'ordre des appels n'est pas garanti.
    const appels = fetchMock.mock.calls as [string, RequestInit][];
    expect(appels.map(([url]) => url).sort()).toEqual([
      'https://fcm.googleapis.com/fcm/send/a',
      'https://fcm.googleapis.com/fcm/send/b',
    ]);
    for (const [, init] of appels) {
      expect(init.method?.toUpperCase()).toBe('POST');
      const headers = new Headers(init.headers);
      expect(headers.get('authorization')).toMatch(/^vapid t=.+, k=.+$/i);
      expect(headers.get('content-encoding')).toBe('aes128gcm');
      // TTL explicite 24h (spec §5) : ne pas dépendre du défaut 60s de la lib.
      expect(headers.get('ttl')).toBe('86400');
      // Chiffré : le JSON ngsw ne doit PAS être lisible dans le corps.
      expect(new TextDecoder().decode(init.body as Uint8Array)).not.toContain(
        'notification',
      );
    }
  });

  it('le push service reçoit un payload ngsw déchiffrable (clic → url)', async () => {
    const appareil = await genererAbonnementDechiffrable();
    await upsertSubscription(fake as unknown as D1Database, {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ngsw',
      userId: 'u1',
      p256dh: appareil.p256dh,
      auth: appareil.auth,
    });

    await envoyerPush(env, ['u1'], notif);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const clair = await appareil.dechiffrer(init.body as Uint8Array);
    expect(JSON.parse(clair)).toEqual({
      notification: {
        title: 'Titre',
        body: 'Corps',
        icon: '/icons/icon-192x192.png',
        badge: '/icons/badge-96x96.png',
        data: {
          type: 'test',
          onActionClick: {
            default: {
              operation: 'navigateLastFocusedOrOpen',
              url: '/notifications',
            },
          },
        },
      },
    });
  });

  it('sans url : pas d’action de clic dans le payload', async () => {
    const appareil = await genererAbonnementDechiffrable();
    await upsertSubscription(fake as unknown as D1Database, {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ngsw',
      userId: 'u1',
      p256dh: appareil.p256dh,
      auth: appareil.auth,
    });

    await envoyerPush(env, ['u1'], { type: 'test', titre: 'T', corps: 'C' });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const clair = JSON.parse(
      await appareil.dechiffrer(init.body as Uint8Array),
    );
    expect(clair.notification.data).toEqual({ type: 'test' });
  });

  it('envoyerAuxAbonnements : n’émet que vers les abonnements fournis', async () => {
    await abonner('https://fcm.googleapis.com/fcm/send/cible', 'u1');
    await abonner('https://fcm.googleapis.com/fcm/send/autre', 'u1');
    const [cible] = (
      await listSubscriptionsOfUsers(fake as unknown as D1Database, ['u1'])
    ).filter((r) => r.endpoint === 'https://fcm.googleapis.com/fcm/send/cible');

    await envoyerAuxAbonnements(env, [cible], notif);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://fcm.googleapis.com/fcm/send/cible',
    );
  });

  it('sans abonnement : aucune requête, résolution silencieuse', async () => {
    await expect(envoyerPush(env, ['inconnu'], notif)).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('userIds vide : aucune requête ni lecture D1', async () => {
    const prepare = vi.spyOn(fake, 'prepare');

    await expect(envoyerPush(env, [], notif)).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });

  it.each([404, 410])(
    '%i : purge l’abonnement mort, conserve les autres',
    async (statut) => {
      await abonner('https://fcm.googleapis.com/fcm/send/mort', 'u1');
      await abonner('https://fcm.googleapis.com/fcm/send/vif', 'u1');
      fetchMock.mockImplementation(async (url: string) =>
        url.includes('mort')
          ? new Response(null, { status: statut })
          : new Response(null, { status: 201 }),
      );

      await envoyerPush(env, ['u1'], notif);

      expect(fake.pushSubscriptions.map((r) => r.endpoint)).toEqual([
        'https://fcm.googleapis.com/fcm/send/vif',
      ]);
    },
  );

  // 403 = clé VAPID refusée (paire tournée, clé privée mal posée) : jamais
  // une purge, sinon une erreur de configuration viderait toute la table
  // au premier envoi (DT-038).
  it.each([403, 500])(
    '%i : loggé (origine seule, jamais l’endpoint complet), abonnement conservé',
    async (statut) => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/appareil-secret-42';
      await abonner(endpoint, 'u1');
      fetchMock.mockResolvedValue(new Response(null, { status: statut }));
      const erreur = vi.spyOn(console, 'error').mockReturnValue(undefined);

      await expect(envoyerPush(env, ['u1'], notif)).resolves.toBeUndefined();

      expect(fake.pushSubscriptions).toHaveLength(1);
      expect(erreur).toHaveBeenCalledTimes(1);
      const texteLogge = erreur.mock.calls.flat().join(' ');
      expect(texteLogge).toContain('https://fcm.googleapis.com');
      expect(texteLogge).not.toContain('/fcm/send/appareil-secret-42');
    },
  );

  it('fetch rejeté (panne réseau) : continue avec les autres, conserve la ligne, log sans l’endpoint', async () => {
    const endpointA = 'https://fcm.googleapis.com/fcm/send/appareil-a-secret';
    const endpointB = 'https://fcm.googleapis.com/fcm/send/b';
    await abonner(endpointA, 'u1');
    await abonner(endpointB, 'u1');
    fetchMock.mockImplementation(async (url: string) => {
      if (url === endpointA) throw new TypeError('network error');
      return new Response(null, { status: 201 });
    });
    const erreur = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await expect(envoyerPush(env, ['u1'], notif)).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fake.pushSubscriptions).toHaveLength(2);
    expect(erreur).toHaveBeenCalledTimes(1);
    const texteLogge = erreur.mock.calls.flat().join(' ');
    expect(texteLogge).toContain('https://fcm.googleapis.com');
    expect(texteLogge).not.toContain('/fcm/send/appareil-a-secret');
  });

  it('erreur dont le message embarque l’endpoint complet : logguée sans cet endpoint', async () => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/appareil-secret-77';
    await abonner(endpoint, 'u1');
    fetchMock.mockRejectedValue(new TypeError(`fetch failed: ${endpoint}`));
    const erreur = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await envoyerPush(env, ['u1'], notif);

    const texteLogge = erreur.mock.calls
      .flat()
      .map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x)))
      .join(' ');
    expect(texteLogge).toContain('fetch failed');
    expect(texteLogge).not.toContain('/fcm/send/appareil-secret-77');
  });

  it('endpoint stocké hors liste blanche : jamais contacté, loggé, abonnement conservé', async () => {
    // Un futur writer qui contournerait la validation du PUT : second garde
    // anti-SSRF à l'émission.
    await abonner('https://interne.example/push/x', 'u1');
    const erreur = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await envoyerPush(env, ['u1'], notif);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(fake.pushSubscriptions).toHaveLength(1);
    expect(erreur).toHaveBeenCalledTimes(1);
    const texteLogge = erreur.mock.calls.flat().join(' ');
    expect(texteLogge).toContain('https://interne.example');
    expect(texteLogge).not.toContain('/push/x');
  });

  it('VAPID_PRIVATE_KEY absente (env déployé mal configuré) : buildPushPayload lève, loggé, résout sans exception', async () => {
    await abonner('https://fcm.googleapis.com/fcm/send/appareil-x', 'u1');
    const envSansClePrivee = { ...env, VAPID_PRIVATE_KEY: '' } as Bindings;
    const erreur = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await expect(
      envoyerPush(envSansClePrivee, ['u1'], notif),
    ).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(erreur).toHaveBeenCalledTimes(1);
    const texteLogge = erreur.mock.calls.flat().join(' ');
    expect(texteLogge).toContain('https://fcm.googleapis.com');
    expect(texteLogge).not.toContain('/fcm/send/appareil-x');
  });

  it('ne suit jamais une redirection : fetch en `redirect: manual`', async () => {
    await abonner('https://fcm.googleapis.com/fcm/send/a', 'u1');

    await envoyerPush(env, ['u1'], notif);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.redirect).toBe('manual');
  });

  it.each([301, 302, 307, 308])(
    '%i : redirection = échec loggé (origine seule), abonnement conservé',
    async (statut) => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/appareil-redirige';
      await abonner(endpoint, 'u1');
      fetchMock.mockResolvedValue(
        new Response(null, {
          status: statut,
          headers: { location: 'https://interne.example/admin' },
        }),
      );
      const erreur = vi.spyOn(console, 'error').mockReturnValue(undefined);

      await expect(envoyerPush(env, ['u1'], notif)).resolves.toBeUndefined();

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fake.pushSubscriptions).toHaveLength(1);
      expect(erreur).toHaveBeenCalledTimes(1);
      const texteLogge = erreur.mock.calls.flat().join(' ');
      expect(texteLogge).toContain('redirection');
      expect(texteLogge).toContain('https://fcm.googleapis.com');
      expect(texteLogge).not.toContain('appareil-redirige');
      expect(texteLogge).not.toContain('interne.example');
    },
  );

  it('lecture D1 en échec : ne rejette jamais, loggé sans endpoint, aucun envoi', async () => {
    vi.spyOn(fake, 'prepare').mockImplementation(() => {
      throw new Error('D1_ERROR: base indisponible');
    });
    const erreur = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await expect(envoyerPush(env, ['u1'], notif)).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(erreur).toHaveBeenCalledTimes(1);
  });
});
