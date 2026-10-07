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
import {
  NEW_ACCOUNT_LAST_SENT_KEY,
  NEW_ACCOUNT_NOTIFICATION,
  NEW_ACCOUNT_MIN_INTERVAL_MS,
  notifyBoardOfNewAccount,
} from './new-account-notification';
import { UserRepository } from './users';

// The push foundation is mocked (Vitest hoists `vi.mock` above the imports):
// we test recipient resolution and the anti-burst window, not the encryption
// (covered by envoyer.spec.ts).
vi.mock('../push/envoyer', () => ({ envoyerPush: vi.fn() }));

const PASSWORD = { hash: 'h', salt: 's', iterations: 100 };

describe('notifyBoardOfNewAccount (DF-009)', () => {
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

  it('pousse la notification fixe à tous les bureau-admin, et à eux seuls', async () => {
    const admin1 = await createAccount('a1@x.fr', ['bureau-admin', 'coach']);
    const admin2 = await createAccount('a2@x.fr', ['bureau-admin']);
    await createAccount('oa@x.fr', ['officiel-admin']);
    await createAccount('nouveau@x.fr');

    await notifyBoardOfNewAccount(env);

    expect(sendPushMock).toHaveBeenCalledTimes(1);
    const [receivedEnv, ids, notification] = sendPushMock.mock.calls[0];
    expect(receivedEnv).toBe(env);
    expect([...ids].sort()).toEqual([admin1, admin2].sort());
    expect(notification).toBe(NEW_ACCOUNT_NOTIFICATION);
    expect(notification).toEqual({
      type: 'nouveau-compte',
      titre: 'Nouveau compte à activer',
      corps:
        'Un nouveau compte attend ses rôles. Attribuez-lui ses accès depuis la page Comptes.',
      url: '/comptes?filtre=sans-role',
    });
  });

  it('sans aucun bureau-admin : aucun envoi et la fenêtre KV reste vide', async () => {
    await createAccount('nouveau@x.fr');

    await notifyBoardOfNewAccount(env);

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('un second appel dans la fenêtre de 10 min n’envoie pas ; après, oui', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await createAccount('a1@x.fr', ['bureau-admin']);

    await notifyBoardOfNewAccount(env);
    vi.advanceTimersByTime(NEW_ACCOUNT_MIN_INTERVAL_MS - 1);
    await notifyBoardOfNewAccount(env);
    expect(sendPushMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await notifyBoardOfNewAccount(env);
    expect(sendPushMock).toHaveBeenCalledTimes(2);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('écrit l’horodatage de l’envoi sous la clé dédiée, sans donnée de compte', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_700_000_000_000);
    await createAccount('a1@x.fr', ['bureau-admin']);

    await notifyBoardOfNewAccount(env);

    expect(cache.keys()).toEqual([NEW_ACCOUNT_LAST_SENT_KEY]);
    await expect(cache.get(NEW_ACCOUNT_LAST_SENT_KEY)).resolves.toBe(
      '1700000000000',
    );
  });

  it.each(['abc', '', '-5', '0'])(
    'valeur KV illisible (%j) : pas d’envoi, loggé',
    async (value) => {
      await createAccount('a1@x.fr', ['bureau-admin']);
      await cache.put(NEW_ACCOUNT_LAST_SENT_KEY, value);

      await notifyBoardOfNewAccount(env);

      expect(sendPushMock).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
    },
  );

  it('lecture KV en échec : pas d’envoi, loggé, ne rejette pas', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'get').mockRejectedValue(new Error('kv down'));

    await expect(notifyBoardOfNewAccount(env)).resolves.toBeUndefined();

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('écriture KV en échec : pas d’envoi, loggé, ne rejette pas', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'put').mockRejectedValue(new Error('kv down'));

    await expect(notifyBoardOfNewAccount(env)).resolves.toBeUndefined();

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('D1 en échec à la résolution des destinataires : pas d’envoi, KV intacte, ne rejette pas', async () => {
    vi.spyOn(db, 'prepare').mockImplementation(() => {
      throw new Error('d1 down');
    });

    await expect(notifyBoardOfNewAccount(env)).resolves.toBeUndefined();

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('envoyerPush qui rejette (contre son contrat) : l’émetteur résout quand même', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);
    sendPushMock.mockRejectedValue(new Error('boom'));

    await expect(notifyBoardOfNewAccount(env)).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('les logs ne contiennent ni email ni id de compte', async () => {
    const id = await createAccount('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'get').mockRejectedValue(new Error('kv down'));

    await notifyBoardOfNewAccount(env);

    const logText = errorSpy.mock.calls.flat().map(String).join(' ');
    expect(logText).not.toContain('a1@x.fr');
    expect(logText).not.toContain(id);
  });
});
