import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeD1Database } from '../testing/fake-bindings';
import {
  CLAIM_TIMEOUT_MS,
  OUTBOX_BATCH_SIZE,
  OUTBOX_MAX_AGE_MS,
  OUTBOX_MAX_ATTEMPTS,
  RETRY_BASE_MS,
  claimDue,
  enqueueDeliveries,
  nextAttemptAt,
  purgeExpired,
  settle,
} from './outbox';
import {
  D1_MAX_BOUND_PARAMETERS,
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

  /** Enqueues the devices of `userIds` (default: u1's three devices). */
  const enqueue = (
    userIds: string[] = ['u1'],
    at: Date = T0,
  ): Promise<number> => enqueueDeliveries(db, userIds, notification, at);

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

  it('enqueueDeliveries : une ligne par abonnement des comptes visés, payload JSON, due à l’heure fournie', async () => {
    fake.pushSubscriptions[1].user_id = 'u2';
    const at = new Date(T0.getTime() + 5 * MINUTE);

    const count = await enqueue(['u1', 'u2', 'inconnu'], at);

    expect(count).toBe(3);
    expect(fake.pushOutbox).toHaveLength(3);
    expect(fake.pushOutbox.map((r) => r.endpoint)).toEqual([
      'https://fcm.googleapis.com/fcm/send/1',
      'https://fcm.googleapis.com/fcm/send/2',
      'https://fcm.googleapis.com/fcm/send/3',
    ]);
    expect(fake.pushOutbox[0]).toMatchObject({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
      user_id: 'u1',
      payload: JSON.stringify(notification),
      attempts: 0,
      claimed_at: null,
      next_attempt_at: at.toISOString(),
      created_at: at.toISOString(),
    });
    expect(fake.pushOutbox[1].user_id).toBe('u2');
  });

  it('enqueueDeliveries : un compte sans abonnement est ignoré (0 ligne)', async () => {
    await expect(enqueue(['inconnu'])).resolves.toBe(0);
    expect(fake.pushOutbox).toEqual([]);
  });

  it('enqueueDeliveries : plus de 97 comptes = 2 INSERT dans un seul batch, compte exact', async () => {
    fake.pushSubscriptions.splice(0);
    const userIds = Array.from({ length: 150 }, (_, i) => `x${i}`);
    userIds.forEach((userId, i) =>
      fake.pushSubscriptions.push(subscription(i + 1, userId)),
    );
    const batch = vi.spyOn(fake, 'batch');

    const count = await enqueue(userIds);

    expect(D1_MAX_BOUND_PARAMETERS - 3).toBe(97);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][0]).toHaveLength(2);
    expect(count).toBe(150);
    expect(fake.pushOutbox).toHaveLength(150);
  });

  it('enqueueDeliveries : un compte listé deux fois (au-delà de 97 ids) = une ligne par abonnement, pas deux', async () => {
    const others = Array.from({ length: 100 }, (_, i) => `x${i}`);

    const count = await enqueue(['u1', ...others, 'u1']);

    expect(count).toBe(3);
    expect(fake.pushOutbox).toHaveLength(3);
  });

  it('enqueueDeliveries : liste vide = aucune requête', async () => {
    const prepare = vi.spyOn(fake, 'prepare');
    await expect(enqueue([])).resolves.toBe(0);
    expect(prepare).not.toHaveBeenCalled();
  });

  it('claimDue : réclame les lignes dues par échéance puis id, jointes aux clés, bornées au lot', async () => {
    fake.pushSubscriptions.splice(0);
    for (let n = 1; n <= OUTBOX_BATCH_SIZE + 5; n++) {
      fake.pushSubscriptions.push(subscription(n));
    }
    await enqueue();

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
      attempts: 1,
      payload: JSON.stringify(notification),
    });
    expect(fake.pushOutbox[0].claimed_at).toBe(T0.toISOString());
    expect(fake.pushOutbox[OUTBOX_BATCH_SIZE].claimed_at).toBeNull();
  });

  it('claimDue : ignore les lignes non dues et celles réclamées depuis moins de 2 min', async () => {
    await enqueue();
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
    await enqueue();
    fake.pushOutbox[0].claimed_at = new Date(
      T0.getTime() - CLAIM_TIMEOUT_MS - 1,
    ).toISOString();

    const claimed = await claimDue(db, T0);

    expect(claimed.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(fake.pushOutbox[0].claimed_at).toBe(T0.toISOString());
  });

  it('claimDue : chaque réclamation compte comme une tentative (0 → 1, puis +1 à la reprise)', async () => {
    await enqueue();
    expect(fake.pushOutbox[0].attempts).toBe(0);

    const [first] = await claimDue(db, T0);
    expect(first.attempts).toBe(1);
    expect(fake.pushOutbox[0].attempts).toBe(1);

    const later = new Date(T0.getTime() + CLAIM_TIMEOUT_MS + 1);
    const [second] = await claimDue(db, later);
    expect(second.attempts).toBe(2);
    expect(fake.pushOutbox[0].attempts).toBe(2);
  });

  it('claimDue : réclame dans l’ordre d’échéance, puis par id', async () => {
    await enqueue();
    fake.pushOutbox[0].next_attempt_at = T0.toISOString();
    fake.pushOutbox[1].next_attempt_at = new Date(
      T0.getTime() - 2 * MINUTE,
    ).toISOString();
    fake.pushOutbox[2].next_attempt_at = new Date(
      T0.getTime() - MINUTE,
    ).toISOString();

    const claimed = await claimDue(db, T0, 2);

    expect(claimed.map((r) => r.id)).toEqual([2, 3]);
    expect(fake.pushOutbox[0].claimed_at).toBeNull();
  });

  it('claimDue : expose le propriétaire courant de l’endpoint (réassignation)', async () => {
    await enqueue();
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

  it('settle : supprime les lignes soldées, purge les abonnements morts en cascade, replanifie les retries sans toucher aux tentatives', async () => {
    await enqueue();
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
    await enqueue();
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
    await enqueue();
    fake.pushOutbox[0].created_at = new Date(
      T0.getTime() - OUTBOX_MAX_AGE_MS - 1,
    ).toISOString();

    await purgeExpired(db, T0);

    expect(fake.pushOutbox.map((r) => r.id)).toEqual([2, 3]);
  });

  it('cascades du fake : suppression d’un compte ou d’un abonnement emporte ses lignes', async () => {
    fake.pushSubscriptions[1].user_id = 'u2';
    await enqueue(['u1', 'u2']);

    await db
      .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
      .bind('https://fcm.googleapis.com/fcm/send/2')
      .run();
    expect(fake.pushOutbox.map((r) => r.id)).toEqual([1, 3]);

    await db.prepare('DELETE FROM users WHERE id = ?').bind('u1').run();
    expect(fake.pushOutbox).toEqual([]);
  });

  it('cascade du fake : la suppression d’un compte emporte aussi les lignes déposées pour un autre sur ses appareils', async () => {
    await enqueue();
    // Shared browser: device 2 reassigned to u2 after the enqueue for u1.
    fake.pushSubscriptions[1].user_id = 'u2';

    await db.prepare('DELETE FROM users WHERE id = ?').bind('u2').run();

    // D1: users → push_subscriptions (u2's device) → push_outbox (by endpoint).
    expect(fake.pushOutbox.map((r) => r.endpoint)).toEqual([
      'https://fcm.googleapis.com/fcm/send/1',
      'https://fcm.googleapis.com/fcm/send/3',
    ]);
  });

  it('cascade conditionnelle : la désinscription par son propriétaire emporte les lignes de l’endpoint', async () => {
    await enqueue();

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
      'https://fcm.googleapis.com/fcm/send/3',
    ]);
  });

  it('cascade conditionnelle : un user_id différent conserve abonnement et lignes', async () => {
    await enqueue();

    await deleteSubscriptionOfUser(
      db,
      'https://fcm.googleapis.com/fcm/send/2',
      'intrus',
    );

    expect(fake.pushSubscriptions).toHaveLength(3);
    expect(fake.pushOutbox).toHaveLength(3);
  });

  describe('nextAttemptAt (backoff 1 min × 4^(n-1), n = tentatives faites, horizon 24 h après le dépôt)', () => {
    const created_at = T0.toISOString();

    it.each([
      [1, 1],
      [2, 4],
      [3, 16],
      [4, 64],
      [5, 256],
      [6, 1024],
    ])('attempts=%i → +%i min', (attempts, minutes) => {
      expect(nextAttemptAt({ attempts, created_at }, T0)).toBe(
        new Date(T0.getTime() + minutes * MINUTE).toISOString(),
      );
    });

    it('rend null après la 7e tentative (1365 min) : la suivante dépasserait 24 h après le dépôt', () => {
      const now = new Date(T0.getTime() + 1365 * MINUTE);
      expect(nextAttemptAt({ attempts: 7, created_at }, now)).toBeNull();
      expect(
        nextAttemptAt(
          { attempts: 1, created_at },
          new Date(T0.getTime() + OUTBOX_MAX_AGE_MS),
        ),
      ).toBeNull();
    });

    it('horizon : null à l’égalité exacte (>=), non null une milliseconde avant', () => {
      const deadline = T0.getTime() + OUTBOX_MAX_AGE_MS;
      const atBoundary = new Date(deadline - RETRY_BASE_MS);

      expect(nextAttemptAt({ attempts: 1, created_at }, atBoundary)).toBeNull();
      expect(
        nextAttemptAt(
          { attempts: 1, created_at },
          new Date(atBoundary.getTime() - 1),
        ),
      ).toBe(new Date(deadline - 1).toISOString());
    });

    it('enchaînement complet : OUTBOX_MAX_ATTEMPTS tentatives, la dernière vers 22 h 45', () => {
      let now = T0;
      let attempts = 1;
      const schedule: number[] = [];
      for (;;) {
        const next = nextAttemptAt({ attempts, created_at }, now);
        if (next === null) break;
        now = new Date(next);
        attempts++;
        schedule.push((now.getTime() - T0.getTime()) / MINUTE);
      }
      expect(schedule).toEqual([1, 5, 21, 85, 341, 1365]);
      expect(attempts).toBe(OUTBOX_MAX_ATTEMPTS);
      expect(OUTBOX_MAX_ATTEMPTS).toBe(7);
    });
  });
});
