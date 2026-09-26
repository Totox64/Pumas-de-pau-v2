import { FakeD1Database } from '../testing/fake-bindings';
import {
  deleteSubscriptionByEndpoint,
  deleteSubscriptionOfUser,
  getSubscription,
  listSubscriptionsOfUsers,
  upsertSubscription,
} from './subscriptions';

function db(): { d1: D1Database; fake: FakeD1Database } {
  const fake = new FakeD1Database();
  return { d1: fake as unknown as D1Database, fake };
}

const sub = (endpoint: string, userId: string) => ({
  endpoint,
  userId,
  p256dh: 'BPk',
  auth: 'aBc',
});

describe('push/subscriptions (repository D1)', () => {
  it('upsert : crée puis réassigne un endpoint à un autre compte', async () => {
    const { d1 } = db();
    await upsertSubscription(
      d1,
      sub('https://fcm.googleapis.com/fcm/send/1', 'u1'),
    );
    await upsertSubscription(
      d1,
      sub('https://fcm.googleapis.com/fcm/send/1', 'u2'),
    );

    const row = await getSubscription(
      d1,
      'https://fcm.googleapis.com/fcm/send/1',
    );
    expect(row?.user_id).toBe('u2');
    await expect(listSubscriptionsOfUsers(d1, ['u1'])).resolves.toEqual([]);
  });

  it('liste les abonnements de plusieurs utilisateurs (multi-appareils)', async () => {
    const { d1 } = db();
    await upsertSubscription(
      d1,
      sub('https://fcm.googleapis.com/fcm/send/a', 'u1'),
    );
    await upsertSubscription(
      d1,
      sub('https://fcm.googleapis.com/fcm/send/b', 'u1'),
    );
    await upsertSubscription(
      d1,
      sub('https://fcm.googleapis.com/fcm/send/c', 'u2'),
    );
    await upsertSubscription(
      d1,
      sub('https://fcm.googleapis.com/fcm/send/d', 'u3'),
    );

    const rows = await listSubscriptionsOfUsers(d1, ['u1', 'u2']);
    expect(rows.map((r) => r.endpoint).sort()).toEqual([
      'https://fcm.googleapis.com/fcm/send/a',
      'https://fcm.googleapis.com/fcm/send/b',
      'https://fcm.googleapis.com/fcm/send/c',
    ]);
  });

  it('deleteSubscriptionOfUser ne supprime pas l’abonnement d’un autre compte', async () => {
    const { d1 } = db();
    await upsertSubscription(
      d1,
      sub('https://fcm.googleapis.com/fcm/send/1', 'u1'),
    );

    await deleteSubscriptionOfUser(
      d1,
      'https://fcm.googleapis.com/fcm/send/1',
      'u2',
    );
    expect(
      await getSubscription(d1, 'https://fcm.googleapis.com/fcm/send/1'),
    ).not.toBeNull();

    await deleteSubscriptionOfUser(
      d1,
      'https://fcm.googleapis.com/fcm/send/1',
      'u1',
    );
    expect(
      await getSubscription(d1, 'https://fcm.googleapis.com/fcm/send/1'),
    ).toBeNull();
  });

  it('deleteSubscriptionByEndpoint purge sans condition de compte (410)', async () => {
    const { d1 } = db();
    await upsertSubscription(
      d1,
      sub('https://fcm.googleapis.com/fcm/send/1', 'u1'),
    );
    await deleteSubscriptionByEndpoint(
      d1,
      'https://fcm.googleapis.com/fcm/send/1',
    );
    expect(
      await getSubscription(d1, 'https://fcm.googleapis.com/fcm/send/1'),
    ).toBeNull();
  });

  it('la suppression d’un utilisateur purge ses abonnements (cascade)', async () => {
    const { d1, fake } = db();
    fake.users.push({
      id: 'u1',
      email: 'a@x.fr',
      password_hash: 'h',
      password_salt: 's',
      password_iterations: 1,
      first_name: 'A',
      last_name: 'B',
      birth_date: '2000-01-01',
      licence_number: null,
      category_id: null,
      player_id: null,
      created_at: 'now',
      updated_at: 'now',
    });
    await upsertSubscription(
      d1,
      sub('https://fcm.googleapis.com/fcm/send/1', 'u1'),
    );

    await fake.prepare('DELETE FROM users WHERE id = ?').bind('u1').run();

    expect(fake.pushSubscriptions).toHaveLength(0);
  });
});
