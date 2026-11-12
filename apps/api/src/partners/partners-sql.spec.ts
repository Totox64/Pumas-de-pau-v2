import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { PartnerRepository } from './partners';

/**
 * Runs the real listing query against a real SQLite database built from the
 * real `migrations/` files: the fake D1 re-implements that query, so it cannot
 * detect a change to migration 0016 or to the display order (DT-058).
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

/** The only part of the D1 API that `list` uses, over a real statement. */
function asD1(db: DatabaseSync): D1Database {
  return {
    prepare: (sql: string) => ({
      all: async () => ({ results: db.prepare(sql).all() }),
    }),
  } as unknown as D1Database;
}

interface Row {
  id: string;
  group_key: string;
  position: number;
}

describe('migration 0016 et PartnerRepository.list — SQL réel sur les migrations réelles', () => {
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
});
