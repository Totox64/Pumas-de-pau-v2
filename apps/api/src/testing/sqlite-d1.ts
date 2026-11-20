import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/**
 * Helpers for specs that run real statements against a real SQLite database
 * built from the real `migrations/` files (the fake D1 re-implements the
 * statements, so it cannot detect an error in them).
 */
const MIGRATIONS_DIR = new URL('../../../../migrations/', import.meta.url);

/**
 * Applies one migration file in a transaction, like wrangler: a file that
 * fails leaves the database untouched.
 */
export function applyMigration(db: DatabaseSync, file: string): void {
  db.exec('BEGIN');
  try {
    db.exec(readFileSync(new URL(file, MIGRATIONS_DIR), 'utf8'));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * An in-memory database with every migration applied in order, up to and
 * including the `upTo` file when given.
 */
export function migratedDatabase(upTo?: string): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
  for (const file of files) {
    applyMigration(db, file);
    if (file === upTo) break;
  }
  return db;
}

/**
 * The part of the D1 API that the repository uses, over real statements: like
 * D1, `run()` reports `meta.changes` and a batch runs in one transaction and
 * returns one result per statement.
 */
export function asD1(db: DatabaseSync): D1Database {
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
