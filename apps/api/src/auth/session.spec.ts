import {
  createSession,
  getSession,
  destroySession,
  SESSION_TTL_SECONDS,
} from './session';
import { FakeKVNamespace } from '../testing/fake-bindings';
import type { UserRecord } from './users';

const user: UserRecord = {
  id: 'user-1',
  email: 'alice@example.com',
  role: 'coach-staff',
  createdAt: '2026-01-01T00:00:00.000Z',
  password: { hash: 'h', salt: 's', iterations: 100 },
};

describe('sessions (KV — DT-004/DT-005)', () => {
  it('crée une session qui fige le rôle de l’utilisateur au login', async () => {
    const kv = new FakeKVNamespace();

    const sessionId = await createSession(kv as unknown as KVNamespace, user);

    expect(sessionId).toEqual(expect.any(String));
    const session = await getSession(kv as unknown as KVNamespace, sessionId);
    expect(session).toEqual({
      userId: 'user-1',
      email: 'alice@example.com',
      role: 'coach-staff',
    });
  });

  it('génère un identifiant de session imprévisible et distinct', async () => {
    const kv = new FakeKVNamespace();

    const a = await createSession(kv as unknown as KVNamespace, user);
    const b = await createSession(kv as unknown as KVNamespace, user);

    expect(a).not.toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(32);
  });

  it('renvoie null pour une session inconnue', async () => {
    const kv = new FakeKVNamespace();

    expect(await getSession(kv as unknown as KVNamespace, 'nope')).toBeNull();
  });

  it('détruit une session (logout)', async () => {
    const kv = new FakeKVNamespace();
    const sessionId = await createSession(kv as unknown as KVNamespace, user);

    await destroySession(kv as unknown as KVNamespace, sessionId);

    expect(await getSession(kv as unknown as KVNamespace, sessionId)).toBeNull();
  });

  it('applique une durée de vie de 7 jours', () => {
    expect(SESSION_TTL_SECONDS).toBe(7 * 24 * 60 * 60);
  });
});
