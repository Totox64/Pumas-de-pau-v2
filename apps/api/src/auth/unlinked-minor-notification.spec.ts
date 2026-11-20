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
import { sendPush } from '../push/send';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import {
  UNLINKED_MINOR_LAST_SENT_KEY,
  UNLINKED_MINOR_NOTIFICATION,
  UNLINKED_MINOR_MIN_INTERVAL_MS,
  notifyBoardOfUnlinkedMinor,
} from './unlinked-minor-notification';
import { notifyBoardOfNewAccount } from './new-account-notification';
import { NEW_ACCOUNT_LAST_SENT_KEY } from './new-account-notification';
import { UserRepository } from './users';

// The push foundation is mocked (Vitest hoists `vi.mock` above the imports):
// we test recipient resolution and the anti-burst window, not the encryption
// (covered by transport.spec.ts).
vi.mock('../push/send', () => ({ sendPush: vi.fn() }));

const PASSWORD = { hash: 'h', salt: 's', iterations: 100 };

describe('notifyBoardOfUnlinkedMinor (DF-009, mineur inscrit seul)', () => {
  let db: FakeD1Database;
  let cache: FakeKVNamespace;
  let env: Bindings;
  let errorSpy: MockInstance;
  const sendPushMock = vi.mocked(sendPush);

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

  it('pousse la notification fixe à tous les bureau-admin, et à eux seuls', async () => {
    const admin1 = await createAccount('a1@x.fr', ['bureau-admin', 'coach']);
    const admin2 = await createAccount('a2@x.fr', ['bureau-admin']);
    await createAccount('oa@x.fr', ['officiel-admin']);
    await createAccount('nouveau@x.fr');

    await notifyBoardOfUnlinkedMinor(env);

    expect(sendPushMock).toHaveBeenCalledTimes(1);
    const [receivedEnv, ids, notification] = sendPushMock.mock.calls[0];
    expect(receivedEnv).toBe(env);
    expect([...ids].sort()).toEqual([admin1, admin2].sort());
    expect(notification).toBe(UNLINKED_MINOR_NOTIFICATION);
    expect(notification).toEqual({
      type: 'mineur-sans-parent',
      title: 'Mineur inscrit sans parent',
      body: 'Un mineur vient de s’inscrire seul. Reliez-le à un parent depuis la page Comptes.',
      url: '/comptes?filtre=sans-role',
    });
  });

  it('a sa propre fenêtre : un envoi « nouveau compte » récent ne la consomme pas, et inversement', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);

    await notifyBoardOfNewAccount(env);
    await notifyBoardOfUnlinkedMinor(env);
    expect(sendPushMock).toHaveBeenCalledTimes(2);
    expect(sendPushMock.mock.calls[1][2]).toBe(UNLINKED_MINOR_NOTIFICATION);

    await notifyBoardOfNewAccount(env);
    await notifyBoardOfUnlinkedMinor(env);
    expect(sendPushMock).toHaveBeenCalledTimes(2);
    expect(UNLINKED_MINOR_LAST_SENT_KEY).toBe(
      'push-mineur-sans-parent:dernier-envoi',
    );
    expect(UNLINKED_MINOR_LAST_SENT_KEY).not.toBe(NEW_ACCOUNT_LAST_SENT_KEY);
  });

  it('sans aucun bureau-admin : aucun envoi et la fenêtre KV reste vide', async () => {
    await createAccount('nouveau@x.fr');

    await notifyBoardOfUnlinkedMinor(env);

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('un second appel dans la fenêtre de 10 min n’envoie pas ; après, oui', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await createAccount('a1@x.fr', ['bureau-admin']);

    await notifyBoardOfUnlinkedMinor(env);
    vi.advanceTimersByTime(UNLINKED_MINOR_MIN_INTERVAL_MS - 1);
    await notifyBoardOfUnlinkedMinor(env);
    expect(sendPushMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await notifyBoardOfUnlinkedMinor(env);
    expect(sendPushMock).toHaveBeenCalledTimes(2);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('écrit l’horodatage de l’envoi sous la clé dédiée, sans donnée de compte', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_700_000_000_000);
    await createAccount('a1@x.fr', ['bureau-admin']);

    await notifyBoardOfUnlinkedMinor(env);

    expect(cache.keys()).toEqual([UNLINKED_MINOR_LAST_SENT_KEY]);
    await expect(cache.get(UNLINKED_MINOR_LAST_SENT_KEY)).resolves.toBe(
      '1700000000000',
    );
  });

  it.each(['abc', '', '-5', '0'])(
    'valeur KV illisible (%j) : pas d’envoi, loggé',
    async (value) => {
      await createAccount('a1@x.fr', ['bureau-admin']);
      await cache.put(UNLINKED_MINOR_LAST_SENT_KEY, value);

      await notifyBoardOfUnlinkedMinor(env);

      expect(sendPushMock).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
    },
  );

  it('lecture KV en échec : pas d’envoi, loggé, ne rejette pas', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'get').mockRejectedValue(new Error('kv down'));

    await expect(notifyBoardOfUnlinkedMinor(env)).resolves.toBeUndefined();

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('écriture KV en échec : pas d’envoi, loggé, ne rejette pas', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'put').mockRejectedValue(new Error('kv down'));

    await expect(notifyBoardOfUnlinkedMinor(env)).resolves.toBeUndefined();

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('D1 en échec à la résolution des destinataires : pas d’envoi, KV intacte, ne rejette pas', async () => {
    vi.spyOn(db, 'prepare').mockImplementation(() => {
      throw new Error('d1 down');
    });

    await expect(notifyBoardOfUnlinkedMinor(env)).resolves.toBeUndefined();

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('sendPush qui rejette (contre son contrat) : l’émetteur résout quand même', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);
    sendPushMock.mockRejectedValue(new Error('boom'));

    await expect(notifyBoardOfUnlinkedMinor(env)).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('les logs ne contiennent ni email ni id de compte', async () => {
    const id = await createAccount('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'get').mockRejectedValue(new Error('kv down'));

    await notifyBoardOfUnlinkedMinor(env);

    const logText = errorSpy.mock.calls.flat().map(String).join(' ');
    expect(logText).not.toContain('a1@x.fr');
    expect(logText).not.toContain(id);
  });
});
