import { vi } from 'vitest';
import { FakeD1Database } from '../testing/fake-bindings';
import {
  D1_MAX_BOUND_PARAMETERS,
  MAX_SUBSCRIPTIONS_PER_ACCOUNT,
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

  it('lit par lots de ≤ 100 paramètres liés (limite D1)', async () => {
    const { d1, fake } = db();
    const ids = Array.from({ length: 250 }, (_, i) => `u${i}`);
    for (const id of ids) {
      await upsertSubscription(
        d1,
        sub(`https://fcm.googleapis.com/fcm/send/${id}`, id),
      );
    }
    const prepare = vi.spyOn(fake, 'prepare');

    const rows = await listSubscriptionsOfUsers(d1, ids);

    expect(D1_MAX_BOUND_PARAMETERS).toBe(100);
    expect(rows).toHaveLength(250);
    const requetes = prepare.mock.calls.map(([sql]) => sql);
    expect(requetes).toHaveLength(3);
    for (const sql of requetes) {
      expect((sql.match(/\?/g) ?? []).length).toBeLessThanOrEqual(
        D1_MAX_BOUND_PARAMETERS,
      );
    }
  });
});

describe('push/subscriptions — plafond par compte', () => {
  const ep = (n: string) => `https://fcm.googleapis.com/fcm/send/${n}`;

  /** Remplit `userId` à 10 abonnements ; `n°plusAncien` reçoit la date la plus ancienne. */
  async function remplir(
    d1: D1Database,
    fake: FakeD1Database,
    userId: string,
    plusAncien: number,
  ): Promise<void> {
    for (let i = 0; i < MAX_SUBSCRIPTIONS_PER_ACCOUNT; i += 1) {
      await upsertSubscription(d1, sub(ep(`${userId}-${i}`), userId));
    }
    for (const [i, row] of fake.pushSubscriptions
      .filter((r) => r.user_id === userId)
      .entries()) {
      row.created_at =
        i === plusAncien
          ? '2026-01-01T00:00:00.000Z'
          : `2026-02-${String(10 + i).padStart(2, '0')}T00:00:00.000Z`;
    }
  }

  const deUtilisateur = (fake: FakeD1Database, userId: string) =>
    fake.pushSubscriptions
      .filter((r) => r.user_id === userId)
      .map((r) => r.endpoint)
      .sort();

  it('plafond à 10 : un 11e nouvel endpoint évince le plus ancien du compte', async () => {
    const { d1, fake } = db();
    expect(MAX_SUBSCRIPTIONS_PER_ACCOUNT).toBe(10);
    await remplir(d1, fake, 'u1', 4);

    await upsertSubscription(d1, sub(ep('nouveau'), 'u1'));

    const restants = deUtilisateur(fake, 'u1');
    expect(restants).toHaveLength(10);
    expect(restants).toContain(ep('nouveau'));
    expect(restants).not.toContain(ep('u1-4'));
  });

  it('ré-enregistrer un endpoint déjà à soi (compte plein) n’évince rien', async () => {
    const { d1, fake } = db();
    await remplir(d1, fake, 'u1', 0);

    await upsertSubscription(d1, sub(ep('u1-3'), 'u1'));

    expect(deUtilisateur(fake, 'u1')).toHaveLength(10);
    expect(deUtilisateur(fake, 'u1')).toContain(ep('u1-0'));
  });

  it('l’éviction ne touche que le compte concerné', async () => {
    const { d1, fake } = db();
    await remplir(d1, fake, 'u1', 0);
    await remplir(d1, fake, 'u2', 0);

    await upsertSubscription(d1, sub(ep('nouveau'), 'u1'));

    expect(deUtilisateur(fake, 'u2')).toHaveLength(10);
    expect(deUtilisateur(fake, 'u2')).toContain(ep('u2-0'));
  });

  it('éviction bornée au compte : un endpoint réassigné entre-temps à un autre compte n’est pas supprimé', async () => {
    const { d1, fake } = db();
    await remplir(d1, fake, 'u1', 4);
    // Course : entre la lecture des endpoints de u1 et le batch, un PUT
    // concurrent réassigne le plus ancien (u1-4) au compte u2.
    const batchOriginal = fake.batch.bind(fake);
    vi.spyOn(fake, 'batch').mockImplementationOnce(async (statements) => {
      const cible = fake.pushSubscriptions.find(
        (r) => r.endpoint === ep('u1-4'),
      );
      if (!cible) throw new Error('abonnement « u1-4 » absent');
      cible.user_id = 'u2';
      return batchOriginal(statements);
    });

    await upsertSubscription(d1, sub(ep('nouveau'), 'u1'));

    expect(deUtilisateur(fake, 'u2')).toEqual([ep('u1-4')]);
    expect(deUtilisateur(fake, 'u1')).toContain(ep('nouveau'));
  });

  it('réassignation : l’endpoint venu d’un autre compte compte pour le nouveau, avec une date remise à neuf', async () => {
    const { d1, fake } = db();
    await upsertSubscription(d1, sub(ep('partage'), 'u1'));
    const partage = fake.pushSubscriptions.find(
      (r) => r.endpoint === ep('partage'),
    );
    if (!partage) throw new Error('abonnement « partage » absent');
    // Plus ancien que tout : sans remise à neuf, il serait évincé aussitôt.
    partage.created_at = '2025-01-01T00:00:00.000Z';
    await remplir(d1, fake, 'u2', 7);

    await upsertSubscription(d1, sub(ep('partage'), 'u2'));

    const restants = deUtilisateur(fake, 'u2');
    expect(restants).toHaveLength(10);
    expect(restants).toContain(ep('partage'));
    expect(restants).not.toContain(ep('u2-7'));
    expect(deUtilisateur(fake, 'u1')).toEqual([]);
    expect(partage.created_at > '2026-02-20').toBe(true);
  });
});
