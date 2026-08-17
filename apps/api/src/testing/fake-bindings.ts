/**
 * Doubles de test **en mémoire** des bindings Cloudflare (D1 / KV), pour les
 * tests du Worker en environnement Vitest `node` (DT-016 : bindings mockés,
 * pas de workerd réel).
 *
 * Portée volontairement **minimale** : ces fakes ne couvrent que le sous-ensemble
 * de l'API D1/KV réellement utilisé par US001-BACK (une poignée de requêtes SQL
 * ciblées + get/put/delete KV). Ce n'est **pas** un moteur SQL générique : la
 * fidélité d'intégration D1/KV réelle reste déléguée aux tests locaux `wrangler`
 * (et, si un besoin apparaît, à `@cloudflare/vitest-pool-workers` — cf. DT-016).
 *
 * Fichier **utilitaire de test** (pas de `.spec`) : consommé par les specs.
 */

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  role: string;
  created_at: string;
  updated_at: string;
}

/**
 * Fake D1 reconnaissant les requêtes de la table `users` par motif. Applique la
 * contrainte `UNIQUE(email)` en levant l'erreur au format D1 réel, afin que le
 * repository puisse la traiter comme le ferait la vraie base.
 */
export class FakeD1Database {
  private readonly rows: UserRow[] = [];

  /** Accès direct aux lignes (assertions de test uniquement). */
  get users(): readonly UserRow[] {
    return this.rows;
  }

  prepare(sql: string): FakeD1PreparedStatement {
    return new FakeD1PreparedStatement(this.rows, sql);
  }
}

class FakeD1PreparedStatement {
  private args: unknown[] = [];

  constructor(private readonly rows: UserRow[], private readonly sql: string) {}

  bind(...args: unknown[]): this {
    this.args = args;
    return this;
  }

  async first<T = unknown>(): Promise<T | null> {
    const normalized = this.sql.replace(/\s+/g, ' ').trim();

    if (normalized.includes('WHERE email = ?')) {
      const [email] = this.args as [string];
      return (this.rows.find((r) => r.email === email) ?? null) as T | null;
    }
    if (normalized.includes('WHERE id = ?')) {
      const [id] = this.args as [string];
      return (this.rows.find((r) => r.id === id) ?? null) as T | null;
    }
    return null;
  }

  async run(): Promise<{ success: true }> {
    const normalized = this.sql.replace(/\s+/g, ' ').trim();

    if (normalized.startsWith('INSERT INTO users')) {
      const [id, email, hash, salt, iterations, role] = this.args as [
        string,
        string,
        string,
        string,
        number,
        string
      ];
      if (this.rows.some((r) => r.email === email)) {
        throw new Error('D1_ERROR: UNIQUE constraint failed: users.email');
      }
      const now = new Date().toISOString();
      this.rows.push({
        id,
        email,
        password_hash: hash,
        password_salt: salt,
        password_iterations: iterations,
        role,
        created_at: now,
        updated_at: now,
      });
      return { success: true };
    }

    if (normalized.startsWith('UPDATE users SET role')) {
      const [role, id] = this.args as [string, string];
      const row = this.rows.find((r) => r.id === id);
      if (row) {
        row.role = role;
        row.updated_at = new Date().toISOString();
      }
      return { success: true };
    }

    throw new Error(`FakeD1: requête non gérée: ${normalized}`);
  }
}

interface KvEntry {
  value: string;
  expiresAt: number | null;
}

/**
 * Fake KV supportant `get`/`put` (avec `expirationTtl`)/`delete`. L'expiration
 * est évaluée à la lecture (suffisant pour les tests de session).
 */
export class FakeKVNamespace {
  private readonly store = new Map<string, KvEntry>();

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void> {
    const expiresAt =
      options?.expirationTtl != null
        ? Date.now() + options.expirationTtl * 1000
        : null;
    this.store.set(key, { value, expiresAt });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  /** Nombre d'entrées vivantes (assertions de test). */
  get size(): number {
    return this.store.size;
  }
}
