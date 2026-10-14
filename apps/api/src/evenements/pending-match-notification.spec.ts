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
import { envoyerPush } from '../push/envoyer';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import { UserRepository } from '../auth/users';
import {
  PENDING_MATCH_LAST_SENT_KEY,
  PENDING_MATCH_MIN_INTERVAL_MS,
  PENDING_MATCH_NOTIFICATION,
  notifyOfficialsAdminsOfPendingMatch,
} from './pending-match-notification';

vi.mock('../push/envoyer', () => ({ envoyerPush: vi.fn() }));

const PASSWORD = { hash: 'h', salt: 's', iterations: 100 };

describe('notifyOfficialsAdminsOfPendingMatch (DF-010)', () => {
  let db: FakeD1Database;
  let cache: FakeKVNamespace;
  let env: Bindings;
  let errorSpy: MockInstance;
  const sendPushMock = vi.mocked(envoyerPush);

  beforeEach(() => {
    db = new FakeD1Database();
    cache = new FakeKVNamespace();
    env = {
      DB: db as unknown as D1Database,
      CACHE: cache as unknown as KVNamespace,
    } as unknown as Bindings;
    sendPushMock.mockReset().mockResolvedValue(undefined);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function createAccount(
    email: string,
    roles: string[] = [],
  ): Promise<string> {
    const user = await new UserRepository(db as unknown as D1Database).create({
      email,
      password: PASSWORD,
      firstName: 'Marie',
      lastName: 'Laborde',
      birthDate: '1979-05-19',
    });
    for (const role of roles) db.userRoles.push({ user_id: user.id, role });
    return user.id;
  }

  it('pousse la notification fixe à tous les officiel-admin sauf l’appelant', async () => {
    const oa1 = await createAccount('oa1@x.fr', ['officiel-admin']);
    const oa2 = await createAccount('oa2@x.fr', ['officiel-admin', 'coach']);
    await createAccount('b@x.fr', ['bureau-admin']);
    await createAccount('o@x.fr', ['officiel']);

    await notifyOfficialsAdminsOfPendingMatch(env, oa2);

    expect(sendPushMock).toHaveBeenCalledTimes(1);
    const [, ids, notification] = sendPushMock.mock.calls[0];
    expect([...ids]).toEqual([oa1]);
    expect(notification).toBe(PENDING_MATCH_NOTIFICATION);
    expect(notification).toEqual({
      type: 'match-a-valider',
      titre: 'Officiels à valider',
      corps: 'Des matchs attendent la validation de leur besoin en officiels.',
      url: '/evenements?effectif=a-valider',
    });
  });

  it('sans destinataire (aucun admin, ou seul l’appelant) : aucun envoi, fenêtre KV vide', async () => {
    const only = await createAccount('oa@x.fr', ['officiel-admin']);
    await notifyOfficialsAdminsOfPendingMatch(env, only);
    expect(sendPushMock).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('un second appel dans la fenêtre de 10 min n’envoie pas ; après, oui', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await createAccount('oa@x.fr', ['officiel-admin']);
    await notifyOfficialsAdminsOfPendingMatch(env, 'coach-1');
    vi.advanceTimersByTime(PENDING_MATCH_MIN_INTERVAL_MS - 1);
    await notifyOfficialsAdminsOfPendingMatch(env, 'coach-1');
    expect(sendPushMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await notifyOfficialsAdminsOfPendingMatch(env, 'coach-1');
    expect(sendPushMock).toHaveBeenCalledTimes(2);
    expect(cache.keys()).toEqual([PENDING_MATCH_LAST_SENT_KEY]);
  });

  it('ne rejette jamais : destinataires illisibles → loggé sans envoi ; envoi en échec → loggé', async () => {
    await createAccount('oa@x.fr', ['officiel-admin']);
    sendPushMock.mockRejectedValueOnce(new Error('boom'));
    await expect(
      notifyOfficialsAdminsOfPendingMatch(env, 'coach-1'),
    ).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
    const broken = {
      ...env,
      DB: {
        prepare: () => {
          throw new Error('db down');
        },
      },
    } as unknown as Bindings;
    await expect(
      notifyOfficialsAdminsOfPendingMatch(broken, 'coach-1'),
    ).resolves.toBeUndefined();
  });
});
