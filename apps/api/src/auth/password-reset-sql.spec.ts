import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { PasswordResetRepository } from './password-reset-repository';

/**
 * Runs the real repository statements against a real SQLite database built
 * from the real `migrations/` files (same approach as
 * `partners/partners-sql.spec.ts`): the fake D1 re-implements them, so it
 * cannot detect a change to migration 0017, to an upsert, to the strict
 * expiry boundary or to the cascades (DT-059).
 */
const MIGRATIONS_DIR = new URL('../../../../migrations/', import.meta.url);

function migratedDatabase(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
  for (const file of files) {
    db.exec(readFileSync(new URL(file, MIGRATIONS_DIR), 'utf8'));
  }
  return db;
}

/**
 * The part of the D1 API that the repository uses, over real statements: like
 * D1, `run()` reports `meta.changes` and a batch runs in one transaction and
 * returns one result per statement.
 */
function asD1(db: DatabaseSync): D1Database {
  const statement = (sql: string, args: SQLInputValue[] = []) => ({
    bind: (...values: SQLInputValue[]) => statement(sql, values),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => {
      const { changes } = db.prepare(sql).run(...args);
      return { success: true, meta: { changes: Number(changes) } };
    },
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: ReturnType<typeof statement>[]) => {
      db.exec('BEGIN');
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
}

const T0 = '2026-11-14T09:00:00.000Z';
const T24 = '2026-11-15T09:00:00.000Z';
const NEW_PASSWORD = { hash: 'h2', salt: 's2', iterations: 200 };

interface UserState {
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  session_generation: number;
}

describe('migration 0017 et PasswordResetRepository — SQL réel sur les migrations réelles', () => {
  let db: DatabaseSync;
  let repo: PasswordResetRepository;

  beforeEach(() => {
    db = migratedDatabase();
    db.exec(`
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02'),
        ('b', 'b@x.fr', 'h', 's', 100, 'Paul', 'Sallaberry', '1990-01-01');
    `);
    repo = new PasswordResetRepository(asD1(db));
  });

  afterEach(() => {
    db.close();
  });

  const requests = () =>
    db
      .prepare(
        'SELECT user_id, requested_at FROM password_reset_requests ORDER BY user_id',
      )
      .all();
  const links = () =>
    db
      .prepare(
        'SELECT user_id, token_hash, expires_at, created_at FROM password_reset_links ORDER BY user_id',
      )
      .all();
  const user = (id: string) =>
    db
      .prepare(
        'SELECT password_hash, password_salt, password_iterations, session_generation FROM users WHERE id = ?',
      )
      .get(id) as unknown as UserState;
  const link = (userId: string, tokenHash: string, expiresAt = T24) => ({
    userId,
    tokenHash,
    now: T0,
    expiresAt,
  });

  it('la table des liens ne garde que compte, empreinte, échéance et date de création', () => {
    const columns = db
      .prepare('SELECT name FROM pragma_table_info(?) ORDER BY cid')
      .all('password_reset_links')
      .map((c) => c['name']);
    expect(columns).toEqual([
      'user_id',
      'token_hash',
      'expires_at',
      'created_at',
    ]);
  });

  describe('recordRequest', () => {
    it('enregistre la demande d’un e-mail connu', async () => {
      expect(await repo.recordRequest('a@x.fr', T0)).toBe(true);
      expect(requests()).toEqual([{ user_id: 'a', requested_at: T0 }]);
    });

    it('ignore un e-mail inconnu sans rien écrire', async () => {
      expect(await repo.recordRequest('zz@x.fr', T0)).toBe(false);
      expect(requests()).toEqual([]);
    });

    it('une seconde demande met la date à jour sur la même ligne', async () => {
      await repo.recordRequest('a@x.fr', T0);
      expect(await repo.recordRequest('a@x.fr', T24)).toBe(true);
      expect(requests()).toEqual([{ user_id: 'a', requested_at: T24 }]);
    });
  });

  describe('createLink', () => {
    it('crée le lien et efface la demande du compte, pas celle de l’autre', async () => {
      await repo.recordRequest('a@x.fr', T0);
      await repo.recordRequest('b@x.fr', T0);
      expect(await repo.createLink(link('a', 'hash-1'))).toBe(true);
      expect(links()).toEqual([
        { user_id: 'a', token_hash: 'hash-1', expires_at: T24, created_at: T0 },
      ]);
      expect(requests()).toEqual([{ user_id: 'b', requested_at: T0 }]);
    });

    it('remplace le lien précédent du compte sur la même ligne', async () => {
      await repo.createLink(link('a', 'hash-1'));
      const later = '2026-11-14T10:00:00.000Z';
      const laterExpiry = '2026-11-15T10:00:00.000Z';
      expect(
        await repo.createLink({
          userId: 'a',
          tokenHash: 'hash-2',
          now: later,
          expiresAt: laterExpiry,
        }),
      ).toBe(true);
      expect(links()).toEqual([
        {
          user_id: 'a',
          token_hash: 'hash-2',
          expires_at: laterExpiry,
          created_at: later,
        },
      ]);
    });

    it('purge les liens expirés, échéance égale à maintenant comprise', async () => {
      await repo.createLink(link('b', 'old', T0));
      await repo.createLink(link('a', 'hash-1'));
      expect(links().map((l) => l['user_id'])).toEqual(['a']);
    });

    it('compte inconnu : false, aucune ligne écrite', async () => {
      expect(await repo.createLink(link('nope', 'hash-1'))).toBe(false);
      expect(links()).toEqual([]);
    });
  });

  describe('findValidLink', () => {
    beforeEach(async () => {
      await repo.createLink(link('a', 'hash-1'));
    });

    it('trouve le compte et son e-mail une milliseconde avant l’échéance', async () => {
      expect(
        await repo.findValidLink('hash-1', '2026-11-15T08:59:59.999Z'),
      ).toEqual({ userId: 'a', email: 'a@x.fr' });
    });

    it('refuse un lien dont l’échéance est exactement maintenant', async () => {
      expect(await repo.findValidLink('hash-1', T24)).toBeNull();
    });

    it('ne trouve pas une empreinte inconnue', async () => {
      expect(await repo.findValidLink('unknown', T0)).toBeNull();
    });
  });

  describe('consumeLink', () => {
    beforeEach(async () => {
      await repo.createLink(link('a', 'hash-1'));
      await repo.recordRequest('a@x.fr', T0);
    });

    it('change le mot de passe, incrémente la génération de session, supprime lien et demande', async () => {
      expect(await repo.consumeLink('hash-1', T0, NEW_PASSWORD)).toBe(true);
      expect(user('a')).toEqual({
        password_hash: 'h2',
        password_salt: 's2',
        password_iterations: 200,
        session_generation: 1,
      });
      expect(links()).toEqual([]);
      expect(requests()).toEqual([]);
      expect(user('b').session_generation).toBe(0);
    });

    it('usage unique : un second usage ne change rien', async () => {
      await repo.consumeLink('hash-1', T0, NEW_PASSWORD);
      expect(
        await repo.consumeLink('hash-1', T0, {
          hash: 'h3',
          salt: 's3',
          iterations: 300,
        }),
      ).toBe(false);
      expect(user('a').password_hash).toBe('h2');
      expect(user('a').session_generation).toBe(1);
    });

    it('lien expiré : false, mot de passe, génération et demande inchangés', async () => {
      expect(await repo.consumeLink('hash-1', T24, NEW_PASSWORD)).toBe(false);
      expect(user('a')).toEqual({
        password_hash: 'h',
        password_salt: 's',
        password_iterations: 100,
        session_generation: 0,
      });
      expect(requests()).toEqual([{ user_id: 'a', requested_at: T0 }]);
    });
  });

  it('clearForUser supprime demande et lien du compte, pas ceux de l’autre', async () => {
    await repo.createLink(link('a', 'hash-a'));
    await repo.recordRequest('a@x.fr', T0);
    await repo.createLink(link('b', 'hash-b'));
    await repo.recordRequest('b@x.fr', T0);
    await repo.clearForUser('a');
    expect(links().map((l) => l['user_id'])).toEqual(['b']);
    expect(requests().map((r) => r['user_id'])).toEqual(['b']);
  });

  describe('clearRequest', () => {
    it('supprime la seule demande du compte et laisse son lien', async () => {
      await repo.createLink(link('a', 'hash-a'));
      await repo.recordRequest('a@x.fr', T0);
      await repo.recordRequest('b@x.fr', T0);
      expect(await repo.clearRequest('a')).toBe(true);
      expect(requests().map((r) => r['user_id'])).toEqual(['b']);
      expect(links().map((l) => l['user_id'])).toEqual(['a']);
    });

    it('rend false sans demande en attente', async () => {
      expect(await repo.clearRequest('a')).toBe(false);
    });
  });

  describe('stateFor et states', () => {
    beforeEach(async () => {
      await repo.createLink(link('a', 'hash-a'));
      await repo.recordRequest('a@x.fr', T0);
      await repo.recordRequest('b@x.fr', T24);
    });

    it('stateFor rend la demande et le lien valable du seul compte visé', async () => {
      expect(await repo.stateFor('a', T0)).toEqual({
        requestedAt: T0,
        linkExpiresAt: T24,
      });
      expect(await repo.stateFor('b', T0)).toEqual({
        requestedAt: T24,
        linkExpiresAt: null,
      });
    });

    it('stateFor et states excluent un lien dont l’échéance est exactement maintenant', async () => {
      expect(await repo.stateFor('a', T24)).toEqual({
        requestedAt: T0,
        linkExpiresAt: null,
      });
      expect((await repo.states(T24)).get('a')).toEqual({
        requestedAt: T0,
        linkExpiresAt: null,
      });
    });

    it('states rend l’état de chaque compte concerné', async () => {
      const states = await repo.states(T0);
      expect(states.get('a')).toEqual({ requestedAt: T0, linkExpiresAt: T24 });
      expect(states.get('b')).toEqual({
        requestedAt: T24,
        linkExpiresAt: null,
      });
      expect(states.size).toBe(2);
    });
  });

  it('la suppression d’un compte supprime sa demande et son lien (cascade)', async () => {
    await repo.createLink(link('a', 'hash-a'));
    await repo.recordRequest('a@x.fr', T0);
    await repo.recordRequest('b@x.fr', T0);
    db.exec(`DELETE FROM users WHERE id = 'a'`);
    expect(links()).toEqual([]);
    expect(requests().map((r) => r['user_id'])).toEqual(['b']);
  });
});
