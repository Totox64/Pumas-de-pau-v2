import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeD1Database } from '../testing/fake-bindings';
import {
  CLAIM_TIMEOUT_MS,
  OUTBOX_BATCH_SIZE,
  OUTBOX_MAX_AGE_MS,
  RETRY_BASE_MS,
  claimDue,
  enqueueDeliveries,
  nextAttemptAt,
  purgeExpired,
  settle,
} from './outbox';
import {
  deleteSubscriptionOfUser,
  type PushSubscriptionRow,
} from './subscriptions';

const T0 = new Date('2026-10-11T10:00:00.000Z');
const MINUTE = 60_000;

function subscription(n: number, userId = 'u1'): PushSubscriptionRow {
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${n}`,
    user_id: userId,
    p256dh: `p${n}`,
    auth: `a${n}`,
    created_at: T0.toISOString(),
  };
}

describe('push_outbox (repository)', () => {
  let fake: FakeD1Database;
  let db: D1Database;
  const notification = { type: 'test', title: 'T', body: 'C' };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
    fake = new FakeD1Database();
    db = fake as unknown as D1Database;
    for (let n = 1; n <= 3; n++) fake.pushSubscriptions.push(subscription(n));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('enqueueDeliveries : une ligne par abonnement, payload JSON, due immédiatement', async () => {
    const count = await enqueueDeliveries(
      db,
      [subscription(1), subscription(2)],
      notification,
    );

    expect(count).toBe(2);
    expect(fake.pushOutbox).toHaveLength(2);
    expect(fake.pushOutbox[0]).toMatchObject({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
      user_id: 'u1',
      payload: JSON.stringify(notification),
      attempts: 0,
      claimed_at: null,
      next_attempt_at: T0.toISOString(),
    });
  });

  it('enqueueDeliveries : 60 abonnements = 3 INSERT de 25 max, dans un seul batch', async () => {
    const batch = vi.spyOn(fake, 'batch');
    const many = Array.from({ length: 60 }, (_, i) => subscription(i + 1));

    await enqueueDeliveries(db, many, notification);

    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][0]).toHaveLength(3);
    expect(fake.pushOutbox).toHaveLength(60);
  });

  it('enqueueDeliveries : liste vide = aucune requête', async () => {
    const prepare = vi.spyOn(fake, 'prepare');
    await expect(enqueueDeliveries(db, [], notification)).resolves.toBe(0);
    expect(prepare).not.toHaveBeenCalled();
  });

  it('claimDue : réclame les lignes dues en FIFO, jointes aux clés, bornées au lot', async () => {
    fake.pushSubscriptions.splice(0);
    const many = Array.from({ length: OUTBOX_BATCH_SIZE + 5 }, (_, i) => {
      const s = subscription(i + 1);
      fake.pushSubscriptions.push(s);
      return s;
    });
    await enqueueDeliveries(db, many, notification);

    const claimed = await claimDue(db, T0);

    expect(claimed).toHaveLength(OUTBOX_BATCH_SIZE);
    expect(claimed.map((r) => r.id)).toEqual(
      Array.from({ length: OUTBOX_BATCH_SIZE }, (_, i) => i + 1),
    );
    expect(claimed[0]).toMatchObject({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
      user_id: 'u1',
      current_user_id: 'u1',
      p256dh: 'p1',
      auth: 'a1',
      attempts: 0,
      payload: JSON.stringify(notification),
    });
    expect(fake.pushOutbox[0].claimed_at).toBe(T0.toISOString());
    expect(fake.pushOutbox[OUTBOX_BATCH_SIZE].claimed_at).toBeNull();
  });

  it('claimDue : ignore les lignes non dues et celles réclamées depuis moins de 2 min', async () => {
    await enqueueDeliveries(
      db,
      [subscription(1), subscription(2), subscription(3)],
      notification,
    );
    fake.pushOutbox[0].next_attempt_at = new Date(
      T0.getTime() + MINUTE,
    ).toISOString();
    fake.pushOutbox[1].claimed_at = new Date(
      T0.getTime() - CLAIM_TIMEOUT_MS + 1,
    ).toISOString();

    const claimed = await claimDue(db, T0);

    expect(claimed.map((r) => r.id)).toEqual([3]);
  });

  it('claimDue : reprend une réclamation orpheline de plus de 2 min', async () => {
    await enqueueDeliveries(db, [subscription(1)], notification);
    fake.pushOutbox[0].claimed_at = new Date(
      T0.getTime() - CLAIM_TIMEOUT_MS - 1,
    ).toISOString();

    const claimed = await claimDue(db, T0);

    expect(claimed.map((r) => r.id)).toEqual([1]);
    expect(fake.pushOutbox[0].claimed_at).toBe(T0.toISOString());
  });

  it('claimDue : expose le propriétaire courant de l’endpoint (réassignation)', async () => {
    await enqueueDeliveries(db, [subscription(1)], notification);
    fake.pushSubscriptions[0].user_id = 'u2';

    const [row] = await claimDue(db, T0);

    expect(row.user_id).toBe('u1');
    expect(row.current_user_id).toBe('u2');
  });

  it('claimDue : file vide = une seule requête, aucune jointure', async () => {
    const prepare = vi.spyOn(fake, 'prepare');
    await expect(claimDue(db, T0)).resolves.toEqual([]);
    expect(prepare).toHaveBeenCalledTimes(1);
  });

  it('settle : supprime les lignes soldées, purge les abonnements morts en cascade, replanifie les retries', async () => {
    await enqueueDeliveries(
      db,
      [subscription(1), subscription(2), subscription(3), subscription(3)],
      notification,
    );
    await claimDue(db, T0);
    const later = new Date(T0.getTime() + 4 * MINUTE).toISOString();

    await settle(db, {
      done: [1],
      goneEndpoints: ['https://fcm.googleapis.com/fcm/send/3'],
      retries: [{ id: 2, nextAttemptAt: later }],
    });

    expect(fake.pushOutbox.map((r) => r.id)).toEqual([2]);
    expect(fake.pushOutbox[0]).toMatchObject({
      attempts: 1,
      claimed_at: null,
      next_attempt_at: later,
    });
    expect(fake.pushSubscriptions.map((r) => r.endpoint)).toEqual([
      'https://fcm.googleapis.com/fcm/send/1',
      'https://fcm.googleapis.com/fcm/send/2',
    ]);
  });

  it('settle : regroupe les retries par date (une requête par date), rien à solder = aucune requête', async () => {
    await enqueueDeliveries(
      db,
      [subscription(1), subscription(2), subscription(3)],
      notification,
    );
    const batch = vi.spyOn(fake, 'batch');
    const prepare = vi.spyOn(fake, 'prepare');
    const d1 = new Date(T0.getTime() + MINUTE).toISOString();
    const d4 = new Date(T0.getTime() + 4 * MINUTE).toISOString();

    await settle(db, {
      done: [],
      goneEndpoints: [],
      retries: [
        { id: 1, nextAttemptAt: d1 },
        { id: 2, nextAttemptAt: d4 },
        { id: 3, nextAttemptAt: d1 },
      ],
    });
    expect(batch.mock.calls[0][0]).toHaveLength(2);
    expect(fake.pushOutbox.map((r) => r.next_attempt_at)).toEqual([d1, d4, d1]);

    prepare.mockClear();
    await settle(db, { done: [], goneEndpoints: [], retries: [] });
    expect(prepare).not.toHaveBeenCalled();
  });

  it('purgeExpired : supprime les lignes de plus de 24 h, garde les autres', async () => {
    await enqueueDeliveries(
      db,
      [subscription(1), subscription(2)],
      notification,
    );
    fake.pushOutbox[0].created_at = new Date(
      T0.getTime() - OUTBOX_MAX_AGE_MS - 1,
    ).toISOString();

    await purgeExpired(db, T0);

    expect(fake.pushOutbox.map((r) => r.id)).toEqual([2]);
  });

  it('cascades du fake : suppression d’un compte ou d’un abonnement emporte ses lignes', async () => {
    await enqueueDeliveries(
      db,
      [subscription(1), subscription(2, 'u2')],
      notification,
    );
    fake.pushSubscriptions[1].user_id = 'u2';

    await db
      .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
      .bind('https://fcm.googleapis.com/fcm/send/2')
      .run();
    expect(fake.pushOutbox.map((r) => r.id)).toEqual([1]);

    await db.prepare('DELETE FROM users WHERE id = ?').bind('u1').run();
    expect(fake.pushOutbox).toEqual([]);
  });

  it('cascade conditionnelle : la désinscription par son propriétaire emporte les lignes de l’endpoint', async () => {
    await enqueueDeliveries(
      db,
      [subscription(1), subscription(2)],
      notification,
    );

    await deleteSubscriptionOfUser(
      db,
      'https://fcm.googleapis.com/fcm/send/2',
      'u1',
    );

    expect(fake.pushSubscriptions.map((r) => r.endpoint)).not.toContain(
      'https://fcm.googleapis.com/fcm/send/2',
    );
    expect(fake.pushOutbox.map((r) => r.endpoint)).toEqual([
      'https://fcm.googleapis.com/fcm/send/1',
    ]);
  });

  it('cascade conditionnelle : un user_id différent conserve abonnement et lignes', async () => {
    await enqueueDeliveries(
      db,
      [subscription(1), subscription(2)],
      notification,
    );

    await deleteSubscriptionOfUser(
      db,
      'https://fcm.googleapis.com/fcm/send/2',
      'intrus',
    );

    expect(fake.pushSubscriptions).toHaveLength(3);
    expect(fake.pushOutbox).toHaveLength(2);
  });

  describe('nextAttemptAt (backoff 1 min × 4^n, horizon 24 h après le dépôt)', () => {
    const created_at = T0.toISOString();

    it.each([
      [0, 1],
      [1, 4],
      [2, 16],
      [3, 64],
      [4, 256],
      [5, 1024],
    ])('attempts=%i → +%i min', (attempts, minutes) => {
      expect(nextAttemptAt({ attempts, created_at }, T0)).toBe(
        new Date(T0.getTime() + minutes * MINUTE).toISOString(),
      );
    });

    it('rend null quand la prochaine tentative dépasserait 24 h après le dépôt', () => {
      const now = new Date(T0.getTime() + 1365 * MINUTE);
      expect(nextAttemptAt({ attempts: 6, created_at }, now)).toBeNull();
      expect(
        nextAttemptAt(
          { attempts: 0, created_at },
          new Date(T0.getTime() + OUTBOX_MAX_AGE_MS),
        ),
      ).toBeNull();
    });

    it('horizon : null à l’égalité exacte (>=), non null une milliseconde avant', () => {
      const deadline = T0.getTime() + OUTBOX_MAX_AGE_MS;
      const atBoundary = new Date(deadline - RETRY_BASE_MS);

      expect(nextAttemptAt({ attempts: 0, created_at }, atBoundary)).toBeNull();
      expect(
        nextAttemptAt(
          { attempts: 0, created_at },
          new Date(atBoundary.getTime() - 1),
        ),
      ).toBe(new Date(deadline - 1).toISOString());
    });

    it('enchaînement complet : 7 tentatives, la dernière vers 22 h 45', () => {
      let now = T0;
      let attempts = 0;
      const schedule: number[] = [];
      for (;;) {
        const next = nextAttemptAt({ attempts, created_at }, now);
        if (next === null) break;
        now = new Date(next);
        attempts++;
        schedule.push((now.getTime() - T0.getTime()) / MINUTE);
      }
      expect(schedule).toEqual([1, 5, 21, 85, 341, 1365]);
      expect(attempts + 1).toBe(7);
    });
  });
});
