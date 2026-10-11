import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../bindings';
import { FakeD1Database } from '../testing/fake-bindings';
import { genererClesAbonnement, genererClesVapid } from '../testing/push-keys';
import { sendPush } from './send';
import { upsertSubscription } from './subscriptions';
import type { PushNotification } from './transport';

describe('sendPush (contrat des émetteurs)', () => {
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
  };

  async function subscribe(endpoint: string, userId: string): Promise<void> {
    const keys = await genererClesAbonnement();
    await upsertSubscription(fake as unknown as D1Database, {
      endpoint,
      userId,
      ...keys,
    });
  }

  it('émet vers chaque appareil des comptes visés, et eux seuls', async () => {
    await subscribe('https://fcm.googleapis.com/fcm/send/a', 'u1');
    await subscribe('https://fcm.googleapis.com/fcm/send/b', 'u1');
    await subscribe('https://fcm.googleapis.com/fcm/send/c', 'u2');

    await sendPush(env, ['u1'], notification);

    const urls = (fetchMock.mock.calls as [string][]).map(([u]) => u).sort();
    expect(urls).toEqual([
      'https://fcm.googleapis.com/fcm/send/a',
      'https://fcm.googleapis.com/fcm/send/b',
    ]);
  });

  it('sans abonnement : aucune requête, résolution silencieuse', async () => {
    await expect(
      sendPush(env, ['inconnu'], notification),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('userIds vide : aucune requête ni lecture D1', async () => {
    const prepare = vi.spyOn(fake, 'prepare');

    await expect(sendPush(env, [], notification)).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });

  it('D1 en échec à la lecture des abonnements : loggé, ne rejette pas', async () => {
    vi.spyOn(fake, 'prepare').mockImplementation(() => {
      throw new Error('d1 down');
    });
    const errorSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);

    await expect(sendPush(env, ['u1'], notification)).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
