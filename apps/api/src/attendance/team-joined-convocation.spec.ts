import { afterEach, vi } from 'vitest';
import type { Bindings } from '../bindings';
import { sqliteHarness } from '../testing/sqlite-harness';
import {
  convenePlayerOfGainedTeams,
  otherEventsInviting,
} from './team-joined-convocation';

describe('convocation d’arrivée dans une équipe', () => {
  it('ne rejette jamais et ne journalise que la classe d’erreur', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = {
      DB: {
        prepare: () => {
          throw new Error('D1 down: user p1, team t1');
        },
      },
    } as unknown as Bindings;

    await expect(
      convenePlayerOfGainedTeams(env, 'p1', ['t1'], 'admin'),
    ).resolves.toBeUndefined();

    expect(err.mock.calls).toEqual([
      ['push-presences: convocation d’arrivée en échec', 'Error'],
    ]);
    err.mockRestore();
  });
});

describe('convocation d’un compte qui gagne le rôle « Parent »', () => {
  async function launchedForParents() {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-12T10:00:00Z'));
    const h = await sqliteHarness();
    h.seed.account({ id: 'p1' });
    h.seed.subscription('p1');
    h.seed.event({
      id: 'ag',
      roles: ['parent'],
      startsAt: '2027-01-30T10:00',
      leadDays: 30,
      launchedAt: '2027-01-01T10:00',
    });
    const grant = () =>
      h.db.exec(
        "INSERT INTO user_roles (user_id, role) VALUES ('p1', 'parent')",
      );
    // The queue is drained on send: a trigger keeps what was queued.
    h.db.exec(`
      CREATE TABLE sent (user_id TEXT);
      CREATE TRIGGER keep_sent AFTER INSERT ON push_outbox BEGIN
        INSERT INTO sent VALUES (NEW.user_id);
      END;`);
    const recipients = () =>
      h.db
        .prepare('SELECT user_id FROM sent')
        .all()
        .map((r) => r['user_id']);
    return { h, grant, recipients };
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('envoie la convocation au parent, sans acteur à exclure', async () => {
    const { h, grant, recipients } = await launchedForParents();
    const before = await otherEventsInviting(h.env.DB, 'p1');
    grant();

    await convenePlayerOfGainedTeams(h.env, 'p1', [], undefined, before);

    expect(recipients()).toEqual(['p1']);
    h.db.close();
  });

  it('n’envoie rien quand l’« Autre » l’invitait déjà', async () => {
    const { h, grant, recipients } = await launchedForParents();
    grant();
    const before = await otherEventsInviting(h.env.DB, 'p1');

    await convenePlayerOfGainedTeams(h.env, 'p1', [], undefined, before);

    expect(recipients()).toEqual([]);
    h.db.close();
  });
});
