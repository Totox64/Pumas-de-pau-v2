import { FakeKVNamespace } from '../testing/fake-bindings';
import {
  createSession,
  destroySession,
  getSession,
  revokeOtherSessions,
  revokeUserSessions,
} from './session';
import type { UserRecord } from './users';

const USER: UserRecord = {
  id: 'u1',
  email: 'a@x.fr',
  firstName: 'A',
  lastName: 'B',
  birthDate: '1990-01-01',
  licenceNumber: null,
  categoryId: null,
  roles: ['coach', 'joueur'],
  teamIds: [],
  diplomas: [],
  sessionGeneration: 3,
  password: { hash: 'h', salt: 's', iterations: 1 },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('sessions KV (rôles figés au login, révocation par utilisateur)', () => {
  it('fige la liste des rôles au login', async () => {
    const kv = new FakeKVNamespace();
    const sid = await createSession(kv as unknown as KVNamespace, USER);
    await expect(
      getSession(kv as unknown as KVNamespace, sid),
    ).resolves.toEqual({
      userId: 'u1',
      email: 'a@x.fr',
      roles: ['coach', 'joueur'],
      generation: 3,
    });
  });

  it('compte une session KV sans génération comme génération 0', async () => {
    const kv = new FakeKVNamespace();
    await kv.put(
      'session:legacy',
      JSON.stringify({ userId: 'u1', email: 'a@x.fr', roles: [] }),
    );
    await expect(
      getSession(kv as unknown as KVNamespace, 'legacy'),
    ).resolves.toEqual({
      userId: 'u1',
      email: 'a@x.fr',
      roles: [],
      generation: 0,
    });
  });

  it('indexe les sessions par utilisateur et les révoque toutes', async () => {
    const kv = new FakeKVNamespace();
    const k = kv as unknown as KVNamespace;
    const s1 = await createSession(k, USER);
    const s2 = await createSession(k, USER);
    await revokeUserSessions(k, 'u1');
    expect(await getSession(k, s1)).toBeNull();
    expect(await getSession(k, s2)).toBeNull();
    expect(kv.keys()).toEqual([]);
  });

  it('retire la session de l’index au logout', async () => {
    const kv = new FakeKVNamespace();
    const k = kv as unknown as KVNamespace;
    const s1 = await createSession(k, USER);
    await destroySession(k, s1);
    expect(await kv.get('user-sessions:u1')).toBe('[]');
  });

  it('révoque toutes les sessions sauf la courante et garde l’index cohérent', async () => {
    const kv = new FakeKVNamespace();
    const k = kv as unknown as KVNamespace;
    const s1 = await createSession(k, USER);
    const s2 = await createSession(k, USER);
    const s3 = await createSession(k, USER);
    await revokeOtherSessions(k, 'u1', s2);
    expect(await getSession(k, s1)).toBeNull();
    expect(await getSession(k, s3)).toBeNull();
    expect(await getSession(k, s2)).not.toBeNull();
    expect(await kv.get('user-sessions:u1')).toBe(JSON.stringify([s2]));
    await revokeUserSessions(k, 'u1');
    expect(await getSession(k, s2)).toBeNull();
    expect(kv.keys()).toEqual([]);
  });

  it('réécrit l’index à la seule session à garder même si elle n’y figurait pas', async () => {
    const kv = new FakeKVNamespace();
    const k = kv as unknown as KVNamespace;
    const s1 = await createSession(k, USER);
    await revokeOtherSessions(k, 'u1', 'unknown');
    expect(await getSession(k, s1)).toBeNull();
    expect(await kv.get('user-sessions:u1')).toBe(JSON.stringify(['unknown']));
  });
});
