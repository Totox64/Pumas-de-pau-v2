import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { PartnerRepository } from './partners';

/**
 * Runs the real repository queries against a real SQLite database built from
 * the real `migrations/` files: the fake D1 re-implements them, so it cannot
 * detect a change to migration 0016, to the display order or to the position
 * arithmetic (DT-058).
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

/** Concurrent writes played between the repository's statements. */
interface ConcurrentWrites {
  /** Before the first `all()`: between `move`'s row read and group read. */
  readonly beforeFirstAll?: () => void;
  /** Between the repository's reads and its batch. */
  readonly beforeBatch?: () => void;
}

/**
 * The part of the D1 API that the repository uses, over real statements; a
 * batch runs in one transaction, like D1.
 */
function asD1(db: DatabaseSync, writes: ConcurrentWrites = {}): D1Database {
  let beforeFirstAll = writes.beforeFirstAll;
  const statement = (sql: string, args: SQLInputValue[] = []) => ({
    bind: (...values: SQLInputValue[]) => statement(sql, values),
    all: async () => {
      beforeFirstAll?.();
      beforeFirstAll = undefined;
      return { results: db.prepare(sql).all(...args) };
    },
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => {
      db.prepare(sql).run(...args);
      return { success: true };
    },
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: ReturnType<typeof statement>[]) => {
      writes.beforeBatch?.();
      db.exec('BEGIN');
      try {
        for (const s of statements) await s.run();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return [];
    },
  } as unknown as D1Database;
}

interface Row {
  id: string;
  group_key: string;
  position: number;
}

describe('migration 0016 et PartnerRepository — SQL réel sur les migrations réelles', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = migratedDatabase();
  });

  afterEach(() => {
    db.close();
  });

  it('amorce six partenaires, positions 1 à 3 dans chaque groupe', () => {
    const rows = db
      .prepare(
        'SELECT id, group_key, position FROM partners ORDER BY group_key, position',
      )
      .all() as unknown as Row[];
    expect(rows).toHaveLength(6);
    const positionsOf = (group: string) =>
      rows.filter((r) => r.group_key === group).map((r) => r.position);
    expect(positionsOf('partners')).toEqual([1, 2, 3]);
    expect(positionsOf('special')).toEqual([1, 2, 3]);
  });

  it('refuse un groupe hors partners et special', () => {
    expect(() =>
      db.exec(
        `INSERT INTO partners (id, name, url, group_key, position, logo_file_name)
         VALUES ('x', 'X', 'https://x.org', 'gold', 1, 'x.png')`,
      ),
    ).toThrow(/CHECK constraint failed/);
  });

  it('liste partners avant special, puis par position, quel que soit l’ordre d’insertion', async () => {
    db.exec(`
      INSERT INTO partners (id, name, url, group_key, position, logo_file_name) VALUES
        ('special-0', 'S0', 'https://s0.org', 'special', 0, 's0.png'),
        ('partners-4', 'P4', 'https://p4.org', 'partners', 4, 'p4.png');
    `);
    const list = await new PartnerRepository(asD1(db)).list();
    expect(list.map((p) => p.id)).toEqual([
      'seed-ville-de-pau',
      'seed-departement-64',
      'seed-oms-pau',
      'partners-4',
      'special-0',
      'seed-pharmacie-lafayette',
      'seed-totem',
      'seed-lisa-richard-osteopathe',
    ]);
    expect(list[0]).toEqual({
      id: 'seed-ville-de-pau',
      name: 'Ville de Pau',
      url: 'https://www.pau.fr/accueil',
      group: 'partners',
      logoFileName: 'ville-de-pau.png',
    });
  });

  const positions = (group: string) =>
    (
      db
        .prepare(
          'SELECT id, position FROM partners WHERE group_key = ? ORDER BY position, id',
        )
        .all(group) as unknown as Pick<Row, 'id' | 'position'>[]
    ).map((r) => [r.id, r.position]);

  it('ajoute un partenaire après le dernier de son groupe', async () => {
    const created = await new PartnerRepository(asD1(db)).create({
      name: 'Nouveau',
      url: 'https://nouveau.org',
      group: 'partners',
      logoFileName: 'nouveau.png',
    });
    expect(positions('partners').at(-1)).toEqual([created.id, 4]);
  });

  it('commence à 1 dans un groupe vide', async () => {
    db.exec(`DELETE FROM partners WHERE group_key = 'special'`);
    const created = await new PartnerRepository(asD1(db)).create({
      name: 'Nouveau',
      url: 'https://nouveau.org',
      group: 'special',
      logoFileName: 'nouveau.png',
    });
    expect(positions('special')).toEqual([[created.id, 1]]);
  });

  it('place en dernier du nouveau groupe après un changement de groupe, garde la position sinon', async () => {
    const partners = new PartnerRepository(asD1(db));
    await partners.update('seed-ville-de-pau', {
      name: 'Ville de Pau',
      url: 'https://www.pau.fr/accueil',
      group: 'special',
    });
    expect(positions('special').at(-1)).toEqual(['seed-ville-de-pau', 4]);
    await partners.update('seed-ville-de-pau', {
      name: 'Pau',
      url: 'https://www.pau.fr',
      group: 'special',
    });
    expect(positions('special').at(-1)).toEqual(['seed-ville-de-pau', 4]);
  });

  it('renumérote le groupe en déplaçant, ce qui répare des positions en double', async () => {
    db.exec(`UPDATE partners SET position = 2 WHERE id = 'seed-oms-pau'`);
    const list = await new PartnerRepository(asD1(db)).move(
      'seed-oms-pau',
      'up',
    );
    expect(positions('partners')).toEqual([
      ['seed-ville-de-pau', 1],
      ['seed-oms-pau', 2],
      ['seed-departement-64', 3],
    ]);
    expect(list?.slice(0, 3).map((p) => p.id)).toEqual([
      'seed-ville-de-pau',
      'seed-oms-pau',
      'seed-departement-64',
    ]);
  });

  it('déplacement : une ligne passée dans l’autre groupe entre-temps garde sa nouvelle position', async () => {
    const partners = new PartnerRepository(
      asD1(db, {
        beforeBatch: () =>
          db.exec(
            `UPDATE partners SET group_key = 'special', position = 4 WHERE id = 'seed-departement-64'`,
          ),
      }),
    );
    await partners.move('seed-ville-de-pau', 'down');
    expect(positions('special').at(-1)).toEqual(['seed-departement-64', 4]);
    expect(positions('partners')).toEqual([
      ['seed-ville-de-pau', 2],
      ['seed-oms-pau', 3],
    ]);
  });

  for (const [what, write] of [
    ['supprimée', `DELETE FROM partners WHERE id = 'seed-oms-pau'`],
    [
      'passée dans l’autre groupe',
      `UPDATE partners SET group_key = 'special', position = 4 WHERE id = 'seed-oms-pau'`,
    ],
  ] as const) {
    it(`déplacement d’une ligne ${what} entre ses deux lectures : null, rien n’est écrit`, async () => {
      let afterWrite: unknown;
      const snapshot = () => [positions('partners'), positions('special')];
      const partners = new PartnerRepository(
        asD1(db, {
          beforeFirstAll: () => {
            db.exec(write);
            afterWrite = snapshot();
          },
        }),
      );
      expect(await partners.move('seed-oms-pau', 'down')).toBeNull();
      expect(snapshot()).toEqual(afterWrite);
    });
  }
});
