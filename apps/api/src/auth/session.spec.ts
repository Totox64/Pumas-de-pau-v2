import { EMPTY_CONTACT_DETAILS } from '@pumas/shared-contracts';
import { FakeKVNamespace } from '../testing/fake-bindings';
import { createSession, destroySession, getSession } from './session';
import type { AccessUserRecord } from './users';

const USER: AccessUserRecord = {
  id: 'u1',
  email: 'a@x.fr',
  firstName: 'A',
  lastName: 'B',
  birthDate: '1990-01-01',
  licenceNumber: null,
  roles: ['coach', 'officiel'],
  teamIds: [],
  playedTeamIds: [],
  diplomas: [],
  contactDetails: EMPTY_CONTACT_DETAILS,
  sessionGeneration: 3,
  password: { hash: 'h', salt: 's', iterations: 1 },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('sessions KV (rôles et génération figés au login)', () => {
  it('fige la liste des rôles au login', async () => {
    const kv = new FakeKVNamespace();
    const sid = await createSession(kv as unknown as KVNamespace, USER);
    await expect(
      getSession(kv as unknown as KVNamespace, sid),
    ).resolves.toEqual({
      userId: 'u1',
      email: 'a@x.fr',
      roles: ['coach', 'officiel'],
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

  it('ignore les rôles inconnus du contrat et un champ roles invalide', async () => {
    const kv = new FakeKVNamespace();
    const k = kv as unknown as KVNamespace;
    await kv.put(
      'session:old',
      JSON.stringify({ userId: 'u1', email: 'a@x.fr', roles: ['arbitre'] }),
    );
    await kv.put(
      'session:mixed',
      JSON.stringify({ userId: 'u1', roles: ['arbitre', 'coach'] }),
    );
    await kv.put('session:bad-roles', JSON.stringify({ userId: 'u1' }));
    expect((await getSession(k, 'old'))?.roles).toEqual([]);
    expect((await getSession(k, 'mixed'))?.roles).toEqual(['coach']);
    expect((await getSession(k, 'bad-roles'))?.roles).toEqual([]);
  });

  it('renvoie null pour une valeur KV qui n’est pas un objet avec userId', async () => {
    const kv = new FakeKVNamespace();
    const k = kv as unknown as KVNamespace;
    await kv.put('session:null', 'null');
    await kv.put('session:number', '42');
    await kv.put('session:no-user', JSON.stringify({ email: 'a@x.fr' }));
    await kv.put('session:bad-user', JSON.stringify({ userId: 7 }));
    await kv.put('session:garbage', '{nope');
    for (const sid of ['null', 'number', 'no-user', 'bad-user', 'garbage'])
      expect(await getSession(k, sid)).toBeNull();
  });

  it('détruit la session sans rien écrire d’autre', async () => {
    const kv = new FakeKVNamespace();
    const k = kv as unknown as KVNamespace;
    const s1 = await createSession(k, USER);
    expect(kv.keys()).toEqual([`session:${s1}`]);
    await destroySession(k, s1);
    expect(await getSession(k, s1)).toBeNull();
    expect(kv.size).toBe(0);
  });
});
