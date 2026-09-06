/**
 * Fake D1 **en mémoire** pour les tests du référentiel (US002-BACK), dans le
 * périmètre de la tâche. Volontairement distinct du fake du socle
 * (`testing/fake-bindings.ts`, propriété partagée) pour **éviter tout conflit**
 * avec les developers parallèles : il n'étend pas le fake commun, il fournit un
 * double dédié couvrant `users` (pour amorcer une session via le login réel) +
 * `categories` / `teams` / `players`.
 *
 * Comme le fake du socle (DT-016), ce n'est **pas** un moteur SQL générique :
 * il reconnaît par motif le sous-ensemble exact de requêtes émises par les
 * repositories du référentiel et le flux d'auth. La fidélité D1 réelle reste
 * déléguée aux tests locaux `wrangler`.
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

interface CategoryRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

interface TeamRow {
  id: string;
  category_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

interface PlayerRow {
  id: string;
  first_name: string;
  last_name: string;
  birth_date: string;
  team_id: string | null;
  created_at: string;
  updated_at: string;
}

function now(): string {
  return new Date().toISOString();
}

export class FakeReferentielD1 {
  readonly users: UserRow[] = [];
  readonly categories: CategoryRow[] = [];
  readonly teams: TeamRow[] = [];
  readonly players: PlayerRow[] = [];

  prepare(sql: string): FakeStatement {
    return new FakeStatement(this, sql.replace(/\s+/g, ' ').trim());
  }
}

class FakeStatement {
  private args: unknown[] = [];

  constructor(private readonly db: FakeReferentielD1, private readonly sql: string) {}

  bind(...args: unknown[]): this {
    this.args = args;
    return this;
  }

  async first<T = unknown>(): Promise<T | null> {
    const sql = this.sql;

    if (sql.includes('COUNT(*) AS n FROM teams WHERE category_id = ?')) {
      const [categoryId] = this.args as [string];
      const n = this.db.teams.filter((t) => t.category_id === categoryId).length;
      return { n } as T;
    }
    if (sql.includes('COUNT(*) AS n FROM players WHERE team_id = ?')) {
      const [teamId] = this.args as [string];
      const n = this.db.players.filter((p) => p.team_id === teamId).length;
      return { n } as T;
    }

    if (sql.startsWith('SELECT * FROM users WHERE email = ?')) {
      const [email] = this.args as [string];
      return (this.db.users.find((r) => r.email === email) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM users WHERE id = ?')) {
      const [id] = this.args as [string];
      return (this.db.users.find((r) => r.id === id) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM categories WHERE id = ?')) {
      const [id] = this.args as [string];
      return (this.db.categories.find((r) => r.id === id) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM teams WHERE id = ?')) {
      const [id] = this.args as [string];
      return (this.db.teams.find((r) => r.id === id) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM players WHERE id = ?')) {
      const [id] = this.args as [string];
      return (this.db.players.find((r) => r.id === id) ?? null) as T | null;
    }

    throw new Error(`FakeReferentielD1.first: requête non gérée: ${sql}`);
  }

  async all<T = unknown>(): Promise<{ results: T[] }> {
    const sql = this.sql;

    if (sql.startsWith('SELECT * FROM categories ORDER BY name')) {
      const rows = [...this.db.categories].sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT * FROM teams ORDER BY name')) {
      const rows = [...this.db.teams].sort((a, b) => a.name.localeCompare(b.name));
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT * FROM players WHERE team_id = ?')) {
      const [teamId] = this.args as [string];
      const rows = this.db.players
        .filter((p) => p.team_id === teamId)
        .sort(byLastThenFirst);
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT * FROM players ORDER BY last_name, first_name')) {
      const rows = [...this.db.players].sort(byLastThenFirst);
      return { results: rows as T[] };
    }

    throw new Error(`FakeReferentielD1.all: requête non gérée: ${sql}`);
  }

  async run(): Promise<{ success: true }> {
    const sql = this.sql;
    const ts = now();

    // ── users (amorçage de session via le login réel) ────────────────────────
    if (sql.startsWith('INSERT INTO users')) {
      const [id, email, hash, salt, iterations, role] = this.args as [
        string,
        string,
        string,
        string,
        number,
        string
      ];
      if (this.db.users.some((r) => r.email === email)) {
        throw new Error('D1_ERROR: UNIQUE constraint failed: users.email');
      }
      this.db.users.push({
        id,
        email,
        password_hash: hash,
        password_salt: salt,
        password_iterations: iterations,
        role,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true };
    }
    if (sql.startsWith('UPDATE users SET role')) {
      const [role, id] = this.args as [string, string];
      const row = this.db.users.find((r) => r.id === id);
      if (row) {
        row.role = role;
        row.updated_at = ts;
      }
      return { success: true };
    }

    // ── categories ───────────────────────────────────────────────────────────
    if (sql.startsWith('INSERT INTO categories')) {
      const [id, name] = this.args as [string, string];
      this.db.categories.push({ id, name, created_at: ts, updated_at: ts });
      return { success: true };
    }
    if (sql.startsWith('UPDATE categories SET name')) {
      const [name, id] = this.args as [string, string];
      const row = this.db.categories.find((r) => r.id === id);
      if (row) {
        row.name = name;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM categories WHERE id = ?')) {
      const [id] = this.args as [string];
      remove(this.db.categories, (r) => r.id === id);
      return { success: true };
    }

    // ── teams ────────────────────────────────────────────────────────────────
    if (sql.startsWith('INSERT INTO teams')) {
      const [id, categoryId, name] = this.args as [string, string, string];
      this.db.teams.push({
        id,
        category_id: categoryId,
        name,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true };
    }
    if (sql.startsWith('UPDATE teams SET category_id')) {
      const [categoryId, name, id] = this.args as [string, string, string];
      const row = this.db.teams.find((r) => r.id === id);
      if (row) {
        row.category_id = categoryId;
        row.name = name;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM teams WHERE id = ?')) {
      const [id] = this.args as [string];
      remove(this.db.teams, (r) => r.id === id);
      return { success: true };
    }

    // ── players ──────────────────────────────────────────────────────────────
    if (sql.startsWith('INSERT INTO players')) {
      const [id, firstName, lastName, birthDate, teamId] = this.args as [
        string,
        string,
        string,
        string,
        string | null
      ];
      this.db.players.push({
        id,
        first_name: firstName,
        last_name: lastName,
        birth_date: birthDate,
        team_id: teamId,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true };
    }
    if (sql.startsWith('UPDATE players SET first_name')) {
      const [firstName, lastName, birthDate, teamId, id] = this.args as [
        string,
        string,
        string,
        string | null,
        string
      ];
      const row = this.db.players.find((r) => r.id === id);
      if (row) {
        row.first_name = firstName;
        row.last_name = lastName;
        row.birth_date = birthDate;
        row.team_id = teamId;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('UPDATE players SET team_id')) {
      const [teamId, id] = this.args as [string | null, string];
      const row = this.db.players.find((r) => r.id === id);
      if (row) {
        row.team_id = teamId;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM players WHERE id = ?')) {
      const [id] = this.args as [string];
      remove(this.db.players, (r) => r.id === id);
      return { success: true };
    }

    throw new Error(`FakeReferentielD1.run: requête non gérée: ${sql}`);
  }
}

function byLastThenFirst(
  a: { last_name: string; first_name: string },
  b: { last_name: string; first_name: string }
): number {
  return (
    a.last_name.localeCompare(b.last_name) ||
    a.first_name.localeCompare(b.first_name)
  );
}

function remove<T>(rows: T[], predicate: (row: T) => boolean): void {
  const index = rows.findIndex(predicate);
  if (index >= 0) rows.splice(index, 1);
}
