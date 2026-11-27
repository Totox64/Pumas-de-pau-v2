import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import type { Bindings } from '../bindings';
import { FakeD1Database } from '../testing/fake-bindings';
import {
  genererAbonnementDechiffrable,
  genererClesAbonnement,
  genererClesVapid,
} from '../testing/push-keys';
import {
  CLAIM_TIMEOUT_MS,
  OUTBOX_BATCH_SIZE,
  OUTBOX_MAX_AGE_MS,
  OUTBOX_MAX_ATTEMPTS,
  enqueueDeliveries,
} from './outbox';
import { drainOutbox, sendPush } from './send';
import { upsertSubscription } from './subscriptions';
import type { PushNotification } from './transport';

const T0 = new Date('2026-10-11T10:00:00.000Z');
const MINUTE = 60_000;

describe('file d’envoi push : sendPush + drainOutbox', () => {
  let fake: FakeD1Database;
  let db: D1Database;
  let env: Bindings;
  let fetchMock: ReturnType<typeof vi.fn>;
  let errorSpy: MockInstance;
  let logSpy: MockInstance;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
    fake = new FakeD1Database();
    db = fake as unknown as D1Database;
    const vapid = await genererClesVapid();
    env = {
      DB: db,
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: 'mailto:test@example.com',
    } as unknown as Bindings;
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    errorSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);
    logSpy = vi.spyOn(console, 'log').mockReturnValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const notification: PushNotification = {
    type: 'test',
    title: 'Titre',
    body: 'Corps',
  };

  async function subscribe(endpoint: string, userId: string): Promise<void> {
    const keys = await genererClesAbonnement();
    await upsertSubscription(db, { endpoint, userId, ...keys });
  }

  /** `count` devices spread over accounts of 10 (cap per account,
   * `MAX_SUBSCRIPTIONS_PER_ACCOUNT`): endpoints /1 … /count, in order.
   * Returns the account ids. */
  async function subscribeMany(count: number): Promise<string[]> {
    const userIds = new Set<string>();
    for (let n = 1; n <= count; n++) {
      const userId = `u${Math.ceil(n / 10)}`;
      userIds.add(userId);
      await subscribe(`https://fcm.googleapis.com/fcm/send/${n}`, userId);
    }
    return [...userIds];
  }

  function statusByUrl(rules: Record<string, number>): void {
    fetchMock.mockImplementation(async (url: string) => {
      const match = Object.keys(rules).find((k) => url.includes(k));
      return new Response(null, { status: match ? rules[match] : 201 });
    });
  }

  describe('sendPush', () => {
    it('dépose une ligne par appareil des comptes visés puis vide tout de suite', async () => {
      await subscribe('https://fcm.googleapis.com/fcm/send/a', 'u1');
      await subscribe('https://fcm.googleapis.com/fcm/send/b', 'u1');
      await subscribe('https://fcm.googleapis.com/fcm/send/c', 'u2');

      await sendPush(env, ['u1'], notification);

      const urls = (fetchMock.mock.calls as [string][]).map(([u]) => u).sort();
      expect(urls).toEqual([
        'https://fcm.googleapis.com/fcm/send/a',
        'https://fcm.googleapis.com/fcm/send/b',
      ]);
      expect(fake.pushOutbox).toEqual([]);
    });

    it('au-delà du lot : 40 envois immédiats, le reste attend le Cron', async () => {
      const userIds = await subscribeMany(OUTBOX_BATCH_SIZE + 20);

      await sendPush(env, userIds, notification);

      expect(fetchMock).toHaveBeenCalledTimes(OUTBOX_BATCH_SIZE);
      expect(fake.pushOutbox).toHaveLength(20);
      expect(fake.pushOutbox.every((r) => r.claimed_at === null)).toBe(true);
    });

    it('sans abonnement : aucune ligne, aucune requête, résolution silencieuse', async () => {
      await expect(
        sendPush(env, ['inconnu'], notification),
      ).resolves.toBeUndefined();
      expect(fake.pushOutbox).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('userIds vide : aucune lecture D1', async () => {
      const prepare = vi.spyOn(fake, 'prepare');
      await expect(sendPush(env, [], notification)).resolves.toBeUndefined();
      expect(prepare).not.toHaveBeenCalled();
    });

    it('un destinataire dont l’abonnement a disparu n’empêche pas les autres', async () => {
      await subscribe('https://fcm.googleapis.com/fcm/send/a', 'u1');
      await subscribe('https://fcm.googleapis.com/fcm/send/b', 'u2');
      await db
        .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
        .bind('https://fcm.googleapis.com/fcm/send/b')
        .run();

      await sendPush(env, ['u1', 'u2'], notification);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toBe(
        'https://fcm.googleapis.com/fcm/send/a',
      );
      expect(fake.pushOutbox).toEqual([]);
    });

    it('dépôt direct depuis les abonnements, à l’heure du Worker', async () => {
      await subscribe('https://fcm.googleapis.com/fcm/send/a', 'u1');
      fetchMock.mockResolvedValue(new Response(null, { status: 503 }));

      await sendPush(env, ['u1'], notification);

      expect(fake.pushOutbox).toHaveLength(1);
      expect(fake.pushOutbox[0].created_at).toBe(T0.toISOString());
    });

    it('D1 en échec au dépôt : loggé, pas de vidage, ne rejette pas', async () => {
      await subscribe('https://fcm.googleapis.com/fcm/send/a', 'u1');
      vi.spyOn(fake, 'batch').mockRejectedValue(new Error('d1 down'));

      await expect(
        sendPush(env, ['u1'], notification),
      ).resolves.toBeUndefined();

      expect(fetchMock).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0][0]).toBe('push-outbox: dépôt impossible');
    });
  });

  describe('drainOutbox', () => {
    async function enqueue(count: number): Promise<void> {
      const userIds = await subscribeMany(count);
      await enqueueDeliveries(db, userIds, notification, new Date());
    }

    it('file vide : aucun fetch, résumé à zéro, rien de loggé', async () => {
      await expect(drainOutbox(env)).resolves.toEqual({
        claimed: 0,
        delivered: 0,
        retried: 0,
        abandoned: 0,
      });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
    });

    it('un lot par appel, FIFO : 60 lignes = 40 puis 20, sans doublon', async () => {
      await enqueue(60);

      const endpoint = (n: number): string =>
        `https://fcm.googleapis.com/fcm/send/${n}`;
      const range = (from: number, to: number): string[] =>
        Array.from({ length: to - from + 1 }, (_, i) =>
          endpoint(from + i),
        ).sort();
      const fetched = (): string[] =>
        (fetchMock.mock.calls as [string][]).map(([u]) => u).sort();

      const first = await drainOutbox(env);
      expect(fetched()).toEqual(range(1, 40));
      fetchMock.mockClear();
      const second = await drainOutbox(env);
      expect(fetched()).toEqual(range(41, 60));
      fetchMock.mockClear();
      const third = await drainOutbox(env);

      expect(first).toMatchObject({ claimed: 40, delivered: 40 });
      expect(second).toMatchObject({ claimed: 20, delivered: 20 });
      expect(third.claimed).toBe(0);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(fake.pushOutbox).toEqual([]);
    });

    it('deux vidages concurrents ne réclament jamais la même ligne', async () => {
      await enqueue(60);

      // Real atomicity rests on D1's single-statement guarantee (the fake is
      // synchronous).
      const [first, second] = await Promise.all([
        drainOutbox(env),
        drainOutbox(env),
      ]);

      expect(first.claimed + second.claimed).toBe(60);
      expect(first.claimed).toBeGreaterThan(0);
      expect(second.claimed).toBeGreaterThan(0);
      expect(fetchMock).toHaveBeenCalledTimes(60);
      expect(
        new Set(fetchMock.mock.calls.map(([url]) => url as string)).size,
      ).toBe(60);
      expect(fake.pushOutbox).toEqual([]);
    });

    it('payload chiffré et résumé loggé une fois quand il y a eu du travail', async () => {
      await enqueue(2);

      await drainOutbox(env);

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(new Headers(init.headers).get('content-encoding')).toBe(
        'aes128gcm',
      );
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(String(logSpy.mock.calls[0][0])).toContain('2 réclamées');
    });

    it.each([404, 410])(
      '%i : abonnement purgé, ses autres lignes en attente aussi',
      async (status) => {
        await subscribe('https://fcm.googleapis.com/fcm/send/mort', 'u1');
        await subscribe('https://fcm.googleapis.com/fcm/send/vif', 'u1');
        await enqueueDeliveries(db, ['u1'], notification, new Date());
        await enqueueDeliveries(
          db,
          ['u1'],
          { ...notification, type: 'autre' },
          new Date(),
        );
        fake.pushOutbox[2].next_attempt_at = new Date(
          T0.getTime() + MINUTE,
        ).toISOString();
        fake.pushOutbox[3].next_attempt_at = new Date(
          T0.getTime() + MINUTE,
        ).toISOString();
        statusByUrl({ mort: status });

        const summary = await drainOutbox(env);

        expect(summary).toMatchObject({
          claimed: 2,
          delivered: 1,
          abandoned: 1,
        });
        expect(fake.pushSubscriptions.map((r) => r.endpoint)).toEqual([
          'https://fcm.googleapis.com/fcm/send/vif',
        ]);
        expect(fake.pushOutbox.map((r) => r.endpoint)).toEqual([
          'https://fcm.googleapis.com/fcm/send/vif',
        ]);
      },
    );

    it.each([301, 400, 403])(
      '%i : échec définitif, ligne supprimée, abonnement conservé',
      async (status) => {
        await enqueue(1);
        fetchMock.mockResolvedValue(new Response(null, { status }));

        const summary = await drainOutbox(env);

        expect(summary).toMatchObject({
          claimed: 1,
          delivered: 0,
          retried: 0,
          abandoned: 1,
        });
        expect(fake.pushOutbox).toEqual([]);
        expect(fake.pushSubscriptions).toHaveLength(1);
      },
    );

    it.each([429, 500, 503])(
      '%i : replanifié à +1 min, attempts = 1, ligne libérée',
      async (status) => {
        await enqueue(1);
        fetchMock.mockResolvedValue(new Response(null, { status }));

        const summary = await drainOutbox(env);

        expect(summary).toMatchObject({ claimed: 1, retried: 1, abandoned: 0 });
        expect(fake.pushOutbox[0]).toMatchObject({
          attempts: 1,
          claimed_at: null,
          next_attempt_at: new Date(T0.getTime() + MINUTE).toISOString(),
        });
      },
    );

    it('panne réseau (fetch rejeté) : replanifié comme un échec transitoire', async () => {
      await enqueue(1);
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));

      const summary = await drainOutbox(env);

      expect(summary).toMatchObject({ retried: 1 });
      expect(fake.pushOutbox[0].attempts).toBe(1);
    });

    it('ligne non due : ignorée jusqu’à sa date, puis rejouée', async () => {
      await enqueue(1);
      fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
      await drainOutbox(env);
      fetchMock.mockResolvedValue(new Response(null, { status: 201 }));

      vi.setSystemTime(new Date(T0.getTime() + MINUTE - 1));
      expect((await drainOutbox(env)).claimed).toBe(0);

      vi.setSystemTime(new Date(T0.getTime() + MINUTE));
      expect(await drainOutbox(env)).toMatchObject({
        claimed: 1,
        delivered: 1,
      });
      expect(fake.pushOutbox).toEqual([]);
    });

    it('backoff complet : 7 tentatives (1, 5, 21, 85, 341, 1365 min) puis abandon loggé', async () => {
      await enqueue(1);
      fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
      const attemptsAt: number[] = [];

      let now = T0;
      for (let i = 0; i < 7; i++) {
        vi.setSystemTime(now);
        const summary = await drainOutbox(env);
        expect(summary.claimed).toBe(1);
        attemptsAt.push((now.getTime() - T0.getTime()) / MINUTE);
        if (fake.pushOutbox.length === 0) break;
        now = new Date(fake.pushOutbox[0].next_attempt_at);
      }

      expect(attemptsAt).toEqual([0, 1, 5, 21, 85, 341, 1365]);
      expect(fake.pushOutbox).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(7);
      const abandons = errorSpy.mock.calls
        .map(([message]) => String(message))
        .filter((message) => message.includes('abandon'));
      expect(abandons).toEqual([
        'push-outbox: abandon après 7 tentatives (https://fcm.googleapis.com)',
      ]);
    });

    it('une ligne réclamée au-delà du plafond est soldée sans envoi', async () => {
      await enqueue(1);
      fake.pushOutbox[0].attempts = OUTBOX_MAX_ATTEMPTS;

      const summary = await drainOutbox(env);

      expect(fetchMock).not.toHaveBeenCalled();
      expect(summary).toMatchObject({ abandoned: 1 });
      expect(fake.pushOutbox).toEqual([]);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0]).toEqual([
        `push-outbox: abandon après ${OUTBOX_MAX_ATTEMPTS} tentatives, la dernière interrompue (https://fcm.googleapis.com)`,
      ]);
    });

    it('une réclamation orpheline compte comme tentative : 7 envois au plus même si le solde échoue toujours', async () => {
      await enqueue(1);
      vi.spyOn(fake, 'batch').mockRejectedValue(new Error('d1 down'));

      for (let i = 0; i < 12; i++) {
        vi.setSystemTime(new Date(T0.getTime() + i * (CLAIM_TIMEOUT_MS + 1)));
        await expect(drainOutbox(env)).resolves.toBeDefined();
      }

      expect(fetchMock).toHaveBeenCalledTimes(OUTBOX_MAX_ATTEMPTS);
      expect(errorSpy.mock.calls.flat().map(String)).toContain(
        `push-outbox: abandon après ${OUTBOX_MAX_ATTEMPTS} tentatives, la dernière interrompue (https://fcm.googleapis.com)`,
      );
    });

    it('réclamation orpheline : ignorée pendant 2 min, reprise ensuite', async () => {
      await enqueue(1);
      fake.pushOutbox[0].claimed_at = T0.toISOString();

      vi.setSystemTime(new Date(T0.getTime() + CLAIM_TIMEOUT_MS));
      expect((await drainOutbox(env)).claimed).toBe(0);

      vi.setSystemTime(new Date(T0.getTime() + CLAIM_TIMEOUT_MS + 1));
      expect((await drainOutbox(env)).delivered).toBe(1);
    });

    it('abonnement réassigné à un autre compte entre dépôt et envoi : jeté sans envoi', async () => {
      await enqueue(1);
      fake.pushSubscriptions[0].user_id = 'u2';

      const summary = await drainOutbox(env);

      expect(summary).toMatchObject({ claimed: 1, delivered: 0, abandoned: 1 });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(fake.pushOutbox).toEqual([]);
    });

    it('payload illisible : ligne abandonnée, le reste du lot part', async () => {
      await enqueue(2);
      fake.pushOutbox[0].payload = '{pas du json';

      const summary = await drainOutbox(env);

      expect(summary).toMatchObject({ claimed: 2, delivered: 1, abandoned: 1 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fake.pushOutbox).toEqual([]);
    });

    describe('actions du payload', () => {
      const actions = [
        { action: 'present', title: 'Présent', url: '/api/x/a' },
        { action: 'absent', title: 'Absent', url: '/api/x/b' },
      ];

      async function enqueueWithActions(value: unknown, extra = 0) {
        const device = await genererAbonnementDechiffrable();
        await upsertSubscription(db, {
          endpoint: 'https://fcm.googleapis.com/fcm/send/ngsw',
          userId: 'u1',
          p256dh: device.p256dh,
          auth: device.auth,
        });
        for (let n = 0; n < extra; n++) {
          await subscribe(`https://fcm.googleapis.com/fcm/send/ok${n}`, 'u1');
        }
        await enqueueDeliveries(db, ['u1'], notification, new Date());
        for (const row of fake.pushOutbox) {
          row.payload = JSON.stringify({
            ...JSON.parse(row.payload),
            actions: value,
          });
        }
        return device;
      }

      it('actions valides : livrées avec leurs boutons', async () => {
        const device = await enqueueWithActions(actions);

        const summary = await drainOutbox(env);

        expect(summary).toMatchObject({ claimed: 1, delivered: 1 });
        const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        const clear = JSON.parse(
          await device.dechiffrer(init.body as Uint8Array),
        );
        expect(clear.notification.actions).toEqual([
          { action: 'present', title: 'Présent' },
          { action: 'absent', title: 'Absent' },
        ]);
      });

      it.each([
        ['non tableau', { action: 'present' }],
        ['plus de 2 éléments', [...actions, actions[0]]],
        ['élément sans url chaîne', [{ action: 'present', title: 'P' }]],
        ['élément non objet', ['present']],
        [
          'identifiant default réservé',
          [{ action: 'default', title: 'P', url: '/api/x/a' }],
        ],
      ])(
        'actions %s : ligne abandonnée comme un payload illisible',
        async (_n, value) => {
          await enqueueWithActions(value);

          const summary = await drainOutbox(env);

          expect(summary).toMatchObject({
            claimed: 1,
            delivered: 0,
            abandoned: 1,
          });
          expect(fetchMock).not.toHaveBeenCalled();
          expect(fake.pushOutbox).toEqual([]);
        },
      );
    });

    it('les logs ne contiennent jamais l’endpoint complet', async () => {
      await subscribe(
        'https://fcm.googleapis.com/fcm/send/appareil-secret-42',
        'u1',
      );
      await enqueueDeliveries(db, ['u1'], notification, new Date());
      fetchMock.mockResolvedValue(new Response(null, { status: 503 }));

      for (let i = 0; i < 7; i++) {
        await drainOutbox(env);
        if (fake.pushOutbox.length === 0) break;
        vi.setSystemTime(new Date(fake.pushOutbox[0].next_attempt_at));
      }

      const everything = [...errorSpy.mock.calls, ...logSpy.mock.calls]
        .flat()
        .map(String)
        .join(' ');
      expect(everything).not.toContain('appareil-secret-42');
    });

    it('purge: true supprime les lignes de plus de 24 h non dues ; sans option elles restent', async () => {
      await enqueue(1);
      fake.pushOutbox[0].created_at = new Date(
        T0.getTime() - OUTBOX_MAX_AGE_MS - 1,
      ).toISOString();
      fake.pushOutbox[0].next_attempt_at = new Date(
        T0.getTime() + MINUTE,
      ).toISOString();

      await drainOutbox(env);
      expect(fake.pushOutbox).toHaveLength(1);

      await drainOutbox(env, { purge: true });
      expect(fake.pushOutbox).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('D1 en échec à la réclamation : résumé à zéro, loggé, ne rejette pas', async () => {
      vi.spyOn(fake, 'prepare').mockImplementation(() => {
        throw new Error('d1 down');
      });

      await expect(drainOutbox(env)).resolves.toEqual({
        claimed: 0,
        delivered: 0,
        retried: 0,
        abandoned: 0,
      });
      expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    it('D1 en échec au solde : loggé, ne rejette pas, les lignes restent réclamées (reprises après 2 min)', async () => {
      await enqueue(1);
      vi.spyOn(fake, 'batch').mockRejectedValue(new Error('d1 down'));

      await expect(drainOutbox(env)).resolves.toMatchObject({ delivered: 1 });

      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(fake.pushOutbox[0].claimed_at).toBe(T0.toISOString());
    });

    it('purge en échec : loggée à part, le solde a eu lieu, ne rejette pas', async () => {
      await enqueue(1);
      const prepare = fake.prepare.bind(fake);
      vi.spyOn(fake, 'prepare').mockImplementation((sql: string) => {
        if (sql.startsWith('DELETE FROM push_outbox WHERE created_at < ?')) {
          throw new Error('d1 down');
        }
        return prepare(sql);
      });

      await expect(drainOutbox(env, { purge: true })).resolves.toMatchObject({
        delivered: 1,
      });

      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0][0]).toBe('push-outbox: purge impossible');
      expect(fake.pushOutbox).toEqual([]);
    });
  });
});
