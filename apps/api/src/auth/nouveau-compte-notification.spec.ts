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
  CLE_DERNIER_ENVOI_NOUVEAU_COMPTE,
  NOTIFICATION_NOUVEAU_COMPTE,
  NOUVEAU_COMPTE_MIN_INTERVAL_MS,
  notifierBureauNouveauCompte,
} from './nouveau-compte-notification';
import { UserRepository } from './users';

// Le socle est mocké (Vitest hisse `vi.mock` au-dessus des imports) : on
// teste la résolution des destinataires et la fenêtre anti-rafale, pas le
// chiffrement (couvert par envoyer.spec.ts).
vi.mock('../push/envoyer', () => ({ envoyerPush: vi.fn() }));

const PASSWORD = { hash: 'h', salt: 's', iterations: 100 };

describe('notifierBureauNouveauCompte (DF-009)', () => {
  let db: FakeD1Database;
  let cache: FakeKVNamespace;
  let env: Bindings;
  let erreurs: MockInstance;
  const envoyerPushMock = vi.mocked(envoyerPush);

  beforeEach(() => {
    db = new FakeD1Database();
    cache = new FakeKVNamespace();
    env = {
      DB: db as unknown as D1Database,
      CACHE: cache as unknown as KVNamespace,
    } as unknown as Bindings;
    envoyerPushMock.mockReset().mockResolvedValue(undefined);
    erreurs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function compte(email: string, roles: string[] = []): Promise<string> {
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
    const a1 = await compte('a1@x.fr', ['bureau-admin', 'coach']);
    const a2 = await compte('a2@x.fr', ['bureau-admin']);
    await compte('oa@x.fr', ['officiel-admin']);
    await compte('nouveau@x.fr');

    await notifierBureauNouveauCompte(env);

    expect(envoyerPushMock).toHaveBeenCalledTimes(1);
    const [envRecu, ids, notif] = envoyerPushMock.mock.calls[0];
    expect(envRecu).toBe(env);
    expect([...ids].sort()).toEqual([a1, a2].sort());
    expect(notif).toBe(NOTIFICATION_NOUVEAU_COMPTE);
    expect(notif).toEqual({
      type: 'nouveau-compte',
      titre: 'Nouveau compte à activer',
      corps:
        'Un nouveau compte attend ses rôles. Attribuez-lui ses accès depuis la page Comptes.',
      url: '/comptes?filtre=sans-role',
    });
  });

  it('sans aucun bureau-admin : aucun envoi et la fenêtre KV reste vide', async () => {
    await compte('nouveau@x.fr');

    await notifierBureauNouveauCompte(env);

    expect(envoyerPushMock).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
    expect(erreurs).not.toHaveBeenCalled();
  });

  it('un second appel dans la fenêtre de 10 min n’envoie pas ; après, oui', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await compte('a1@x.fr', ['bureau-admin']);

    await notifierBureauNouveauCompte(env);
    vi.advanceTimersByTime(NOUVEAU_COMPTE_MIN_INTERVAL_MS - 1);
    await notifierBureauNouveauCompte(env);
    expect(envoyerPushMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await notifierBureauNouveauCompte(env);
    expect(envoyerPushMock).toHaveBeenCalledTimes(2);
    expect(erreurs).not.toHaveBeenCalled();
  });

  it('écrit l’horodatage de l’envoi sous la clé dédiée, sans donnée de compte', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_700_000_000_000);
    await compte('a1@x.fr', ['bureau-admin']);

    await notifierBureauNouveauCompte(env);

    expect(cache.keys()).toEqual([CLE_DERNIER_ENVOI_NOUVEAU_COMPTE]);
    await expect(cache.get(CLE_DERNIER_ENVOI_NOUVEAU_COMPTE)).resolves.toBe(
      '1700000000000',
    );
  });

  it.each(['abc', '', '-5', '0'])(
    'valeur KV illisible (%j) : pas d’envoi, loggé',
    async (valeur) => {
      await compte('a1@x.fr', ['bureau-admin']);
      await cache.put(CLE_DERNIER_ENVOI_NOUVEAU_COMPTE, valeur);

      await notifierBureauNouveauCompte(env);

      expect(envoyerPushMock).not.toHaveBeenCalled();
      expect(erreurs).toHaveBeenCalledTimes(1);
    },
  );

  it('lecture KV en échec : pas d’envoi, loggé, ne rejette pas', async () => {
    await compte('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'get').mockRejectedValue(new Error('kv down'));

    await expect(notifierBureauNouveauCompte(env)).resolves.toBeUndefined();

    expect(envoyerPushMock).not.toHaveBeenCalled();
    expect(erreurs).toHaveBeenCalledTimes(1);
  });

  it('écriture KV en échec : pas d’envoi, loggé, ne rejette pas', async () => {
    await compte('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'put').mockRejectedValue(new Error('kv down'));

    await expect(notifierBureauNouveauCompte(env)).resolves.toBeUndefined();

    expect(envoyerPushMock).not.toHaveBeenCalled();
    expect(erreurs).toHaveBeenCalledTimes(1);
  });

  it('D1 en échec à la résolution des destinataires : pas d’envoi, KV intacte, ne rejette pas', async () => {
    vi.spyOn(db, 'prepare').mockImplementation(() => {
      throw new Error('d1 down');
    });

    await expect(notifierBureauNouveauCompte(env)).resolves.toBeUndefined();

    expect(envoyerPushMock).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
    expect(erreurs).toHaveBeenCalledTimes(1);
  });

  it('envoyerPush qui rejette (contre son contrat) : l’émetteur résout quand même', async () => {
    await compte('a1@x.fr', ['bureau-admin']);
    envoyerPushMock.mockRejectedValue(new Error('boom'));

    await expect(notifierBureauNouveauCompte(env)).resolves.toBeUndefined();
    expect(erreurs).toHaveBeenCalledTimes(1);
  });

  it('les logs ne contiennent ni email ni id de compte', async () => {
    const id = await compte('a1@x.fr', ['bureau-admin']);
    vi.spyOn(cache, 'get').mockRejectedValue(new Error('kv down'));

    await notifierBureauNouveauCompte(env);

    const texte = erreurs.mock.calls.flat().map(String).join(' ');
    expect(texte).not.toContain('a1@x.fr');
    expect(texte).not.toContain(id);
  });
});
