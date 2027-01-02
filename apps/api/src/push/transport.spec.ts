import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../bindings';
import { FakeD1Database } from '../testing/fake-bindings';
import {
  genererAbonnementDechiffrable,
  genererClesAbonnement,
  genererClesVapid,
} from '../testing/push-keys';
import { upsertSubscription } from './subscriptions';
import {
  deliver,
  sendToSubscriptions,
  type DeliveryOutcome,
  type PushNotification,
} from './transport';

describe('transport push (chiffrement réel, une tentative par appareil)', () => {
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

  const notification: PushNotification = {
    type: 'test',
    title: 'Titre',
    body: 'Corps',
    url: '/notifications',
  };

  async function subscribe(endpoint: string, userId: string) {
    const keys = await genererClesAbonnement();
    await upsertSubscription(fake as unknown as D1Database, {
      endpoint,
      userId,
      ...keys,
    });
    const row = fake.pushSubscriptions.find((r) => r.endpoint === endpoint);
    if (!row) throw new Error(`subscription not stored: ${endpoint}`);
    return row;
  }

  it('poste un corps chiffré et signé VAPID, en urgence haute, TTL 7 jours, fetch borné par un signal', async () => {
    const target = await subscribe(
      'https://fcm.googleapis.com/fcm/send/a',
      'u1',
    );

    await expect(deliver(env, target, notification)).resolves.toBe('delivered');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://fcm.googleapis.com/fcm/send/a');
    expect(init.method?.toUpperCase()).toBe('POST');
    expect(init.redirect).toBe('manual');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const headers = new Headers(init.headers);
    expect(headers.get('authorization')).toMatch(/^vapid t=.+, k=.+$/i);
    expect(headers.get('content-encoding')).toBe('aes128gcm');
    expect(headers.get('urgency')).toBe('high');
    expect(headers.get('ttl')).toBe('604800');
    expect(new TextDecoder().decode(init.body as Uint8Array)).not.toContain(
      'notification',
    );
  });

  it('le push service reçoit un payload ngsw déchiffrable (clic → url)', async () => {
    const device = await genererAbonnementDechiffrable();
    const target = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ngsw',
      p256dh: device.p256dh,
      auth: device.auth,
    };

    await deliver(env, target, notification);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const clear = await device.dechiffrer(init.body as Uint8Array);
    expect(JSON.parse(clear)).toEqual({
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
    const device = await genererAbonnementDechiffrable();
    const target = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ngsw',
      p256dh: device.p256dh,
      auth: device.auth,
    };

    await deliver(env, target, { type: 'test', title: 'T', body: 'C' });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const clear = JSON.parse(await device.dechiffrer(init.body as Uint8Array));
    expect(clear.notification.data).toEqual({ type: 'test' });
  });

  it('actions : boutons ngsw en sendRequest, clic du corps inchangé', async () => {
    const device = await genererAbonnementDechiffrable();
    const target = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ngsw',
      p256dh: device.p256dh,
      auth: device.auth,
    };

    await deliver(env, target, {
      type: 'test',
      title: 'T',
      body: 'C',
      url: '/evenements?evenement=e1',
      actions: [
        {
          action: 'present',
          title: 'Présent',
          url: '/api/notifications/reponse/a',
        },
        {
          action: 'absent',
          title: 'Absent',
          url: '/api/notifications/reponse/b',
        },
      ],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const clear = JSON.parse(await device.dechiffrer(init.body as Uint8Array));
    expect(clear.notification.actions).toEqual([
      { action: 'present', title: 'Présent' },
      { action: 'absent', title: 'Absent' },
    ]);
    expect(clear.notification.data.onActionClick).toEqual({
      default: {
        operation: 'navigateLastFocusedOrOpen',
        url: '/evenements?evenement=e1',
      },
      present: {
        operation: 'sendRequest',
        url: '/api/notifications/reponse/a',
      },
      absent: { operation: 'sendRequest', url: '/api/notifications/reponse/b' },
    });
  });

  it('actions sans url : sendRequest seuls, pas de default', async () => {
    const device = await genererAbonnementDechiffrable();
    const target = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ngsw',
      p256dh: device.p256dh,
      auth: device.auth,
    };

    await deliver(env, target, {
      type: 'test',
      title: 'T',
      body: 'C',
      actions: [
        { action: 'present', title: 'Présent', url: '/api/x/a' },
        { action: 'absent', title: 'Absent', url: '/api/x/b' },
      ],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const clear = JSON.parse(await device.dechiffrer(init.body as Uint8Array));
    expect(clear.notification.data.onActionClick).toEqual({
      present: { operation: 'sendRequest', url: '/api/x/a' },
      absent: { operation: 'sendRequest', url: '/api/x/b' },
    });
  });

  it('sans actions : pas de clé actions', async () => {
    const device = await genererAbonnementDechiffrable();
    const target = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ngsw',
      p256dh: device.p256dh,
      auth: device.auth,
    };

    await deliver(env, target, notification);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const clear = JSON.parse(await device.dechiffrer(init.body as Uint8Array));
    expect('actions' in clear.notification).toBe(false);
  });

  it.each<[number, DeliveryOutcome]>([
    [200, 'delivered'],
    [201, 'delivered'],
    [404, 'gone'],
    [410, 'gone'],
    [301, 'permanent'],
    [400, 'permanent'],
    [403, 'permanent'],
    [413, 'permanent'],
    [429, 'transient'],
    [500, 'transient'],
    [503, 'transient'],
  ])('statut %i → issue %s', async (status, outcome) => {
    const target = await subscribe(
      'https://fcm.googleapis.com/fcm/send/a',
      'u1',
    );
    fetchMock.mockResolvedValue(new Response(null, { status }));
    vi.spyOn(console, 'error').mockReturnValue(undefined);

    await expect(deliver(env, target, notification)).resolves.toBe(outcome);
  });

  it('statut non 2xx : loggé une fois, origine seule, jamais l’endpoint complet', async () => {
    const target = await subscribe(
      'https://fcm.googleapis.com/fcm/send/appareil-secret-42',
      'u1',
    );
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
    const errorSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await deliver(env, target, notification);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = errorSpy.mock.calls.flat().join(' ');
    expect(logged).toContain('https://fcm.googleapis.com');
    expect(logged).not.toContain('/fcm/send/appareil-secret-42');
  });

  it('fetch rejeté (panne réseau) : transient, log sans l’endpoint', async () => {
    const target = await subscribe(
      'https://fcm.googleapis.com/fcm/send/appareil-a-secret',
      'u1',
    );
    fetchMock.mockRejectedValue(
      new TypeError(
        'fetch failed https://fcm.googleapis.com/fcm/send/appareil-a-secret',
      ),
    );
    const errorSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await expect(deliver(env, target, notification)).resolves.toBe('transient');

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls.flat().join(' ')).not.toContain(
      '/fcm/send/appareil-a-secret',
    );
  });

  it('endpoint hors liste blanche : permanent, aucun fetch, log sans l’endpoint', async () => {
    const keys = await genererClesAbonnement();
    const errorSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await expect(
      deliver(
        env,
        { endpoint: 'https://evil.example.com/secret-path', ...keys },
        notification,
      ),
    ).resolves.toBe('permanent');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls.flat().join(' ')).not.toContain('secret-path');
  });

  it('clé d’abonnement invalide (chiffrement impossible) : permanent, aucun fetch', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await expect(
      deliver(
        env,
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/cle-cassee',
          p256dh: 'pas-une-cle',
          auth: 'xx',
        },
        notification,
      ),
    ).resolves.toBe('permanent');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls.flat().join(' ')).not.toContain('cle-cassee');
  });

  describe('sendToSubscriptions (auto-test)', () => {
    it('n’émet que vers les abonnements fournis', async () => {
      const target = await subscribe(
        'https://fcm.googleapis.com/fcm/send/cible',
        'u1',
      );
      await subscribe('https://fcm.googleapis.com/fcm/send/autre', 'u2');

      await sendToSubscriptions(env, [target], notification);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toBe(
        'https://fcm.googleapis.com/fcm/send/cible',
      );
    });

    it('part aussi en urgence haute, TTL 7 jours', async () => {
      const target = await subscribe(
        'https://fcm.googleapis.com/fcm/send/cible',
        'u1',
      );

      await sendToSubscriptions(env, [target], notification);

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      const headers = new Headers(init.headers);
      expect(headers.get('urgency')).toBe('high');
      expect(headers.get('ttl')).toBe('604800');
    });

    it.each([404, 410])(
      '%i : purge l’abonnement mort, conserve les autres',
      async (status) => {
        const dead = await subscribe(
          'https://fcm.googleapis.com/fcm/send/mort',
          'u1',
        );
        const alive = await subscribe(
          'https://fcm.googleapis.com/fcm/send/vif',
          'u2',
        );
        fetchMock.mockImplementation(async (url: string) =>
          url.includes('mort')
            ? new Response(null, { status })
            : new Response(null, { status: 201 }),
        );

        await sendToSubscriptions(env, [dead, alive], notification);

        expect(fake.pushSubscriptions.map((r) => r.endpoint)).toEqual([
          'https://fcm.googleapis.com/fcm/send/vif',
        ]);
      },
    );

    it('purge impossible : loggée sans l’endpoint complet, sans rejeter', async () => {
      const dead = await subscribe(
        'https://fcm.googleapis.com/fcm/send/mort',
        'u1',
      );
      fetchMock.mockResolvedValue(new Response(null, { status: 410 }));
      const errorSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);
      vi.spyOn(fake, 'prepare').mockImplementation(() => {
        throw new Error('D1_ERROR: indisponible');
      });

      await expect(
        sendToSubscriptions(env, [dead], notification),
      ).resolves.toBeUndefined();

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const message = String(errorSpy.mock.calls[0][0]);
      expect(message).toContain('https://fcm.googleapis.com');
      expect(message).not.toContain('/fcm/send/mort');
    });

    it('403 : abonnement conservé (jamais de purge sur une clé VAPID refusée)', async () => {
      const target = await subscribe(
        'https://fcm.googleapis.com/fcm/send/a',
        'u1',
      );
      fetchMock.mockResolvedValue(new Response(null, { status: 403 }));
      vi.spyOn(console, 'error').mockReturnValue(undefined);

      await sendToSubscriptions(env, [target], notification);

      expect(fake.pushSubscriptions).toHaveLength(1);
    });
  });
});
