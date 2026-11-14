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
  NEW_ACCOUNT_LAST_SENT_KEY,
  notifyBoardOfNewAccount,
} from './new-account-notification';
import {
  PASSWORD_RESET_LAST_SENT_KEY,
  PASSWORD_RESET_MIN_INTERVAL_MS,
  PASSWORD_RESET_NOTIFICATION,
  notifyBoardOfPasswordResetRequest,
} from './password-reset-notification';
import { UserRepository } from './users';

vi.mock('../push/send', () => ({ sendPush: vi.fn() }));

const PASSWORD = { hash: 'h', salt: 's', iterations: 100 };

describe('notifyBoardOfPasswordResetRequest (DF-020)', () => {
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

  it('porte un contenu fixe et anonyme', () => {
    expect(PASSWORD_RESET_NOTIFICATION).toEqual({
      type: 'mot-de-passe-oublie',
      title: 'Mot de passe oublié',
      body: 'Un membre demande à réinitialiser son mot de passe. Créez-lui un lien depuis la page Comptes.',
      url: '/comptes?filtre=mot-de-passe-oublie',
    });
  });

  it('pousse à tous les bureau-admin, et à eux seuls', async () => {
    const admin1 = await createAccount('a1@x.fr', ['bureau-admin', 'coach']);
    const admin2 = await createAccount('a2@x.fr', ['bureau-admin']);
    await createAccount('oa@x.fr', ['officiel-admin']);
    await createAccount('membre@x.fr');

    await notifyBoardOfPasswordResetRequest(env);

    expect(sendPushMock).toHaveBeenCalledTimes(1);
    const [receivedEnv, ids, notification] = sendPushMock.mock.calls[0];
    expect(receivedEnv).toBe(env);
    expect([...ids].sort()).toEqual([admin1, admin2].sort());
    expect(notification).toBe(PASSWORD_RESET_NOTIFICATION);
  });

  it('une seule notification pour deux appels dans la fenêtre de 10 min', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await createAccount('a1@x.fr', ['bureau-admin']);

    await notifyBoardOfPasswordResetRequest(env);
    vi.advanceTimersByTime(PASSWORD_RESET_MIN_INTERVAL_MS - 1);
    await notifyBoardOfPasswordResetRequest(env);
    expect(sendPushMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await notifyBoardOfPasswordResetRequest(env);
    expect(sendPushMock).toHaveBeenCalledTimes(2);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('sans aucun bureau-admin : aucun envoi et la clé KV n’est pas écrite', async () => {
    await createAccount('membre@x.fr');

    await notifyBoardOfPasswordResetRequest(env);

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('écrit l’horodatage sous sa clé dédiée', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_700_000_000_000);
    await createAccount('a1@x.fr', ['bureau-admin']);

    await notifyBoardOfPasswordResetRequest(env);

    expect(cache.keys()).toEqual([PASSWORD_RESET_LAST_SENT_KEY]);
    await expect(cache.get(PASSWORD_RESET_LAST_SENT_KEY)).resolves.toBe(
      '1700000000000',
    );
  });

  it('un envoi « nouveau compte » juste avant n’empêche pas celui-ci', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);

    await notifyBoardOfNewAccount(env);
    await notifyBoardOfPasswordResetRequest(env);

    expect(sendPushMock).toHaveBeenCalledTimes(2);
    expect([...cache.keys()].sort()).toEqual(
      [NEW_ACCOUNT_LAST_SENT_KEY, PASSWORD_RESET_LAST_SENT_KEY].sort(),
    );
  });

  it('un envoi de réinitialisation n’empêche pas « nouveau compte »', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);

    await notifyBoardOfPasswordResetRequest(env);
    await notifyBoardOfNewAccount(env);

    expect(sendPushMock).toHaveBeenCalledTimes(2);
  });

  it('D1 en échec : ne rejette pas, pas d’envoi, KV intacte', async () => {
    vi.spyOn(db, 'prepare').mockImplementation(() => {
      throw new Error('d1 down');
    });

    await expect(
      notifyBoardOfPasswordResetRequest(env),
    ).resolves.toBeUndefined();

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('KV en échec : ne rejette pas, pas d’envoi', async () => {
    await createAccount('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'get').mockRejectedValue(new Error('kv down'));

    await expect(
      notifyBoardOfPasswordResetRequest(env),
    ).resolves.toBeUndefined();

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('les logs ne contiennent ni email ni id de compte', async () => {
    const id = await createAccount('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'get').mockRejectedValue(new Error('kv down'));

    await notifyBoardOfPasswordResetRequest(env);

    const logText = errorSpy.mock.calls.flat().map(String).join(' ');
    expect(logText).not.toContain('a1@x.fr');
    expect(logText).not.toContain(id);
  });
});
