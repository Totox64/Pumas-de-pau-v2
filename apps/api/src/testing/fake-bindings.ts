/**
 * Doubles de test **en mémoire** des bindings Cloudflare (D1 / KV) — DT-016.
 * Fake D1 **unique** du Worker (dette DT-028 résorbée) : `users` +
 * `user_roles` + `user_teams` + `categories` / `teams` / `players` /
 * `events`. Pas un moteur SQL : reconnaissance par motif des requêtes émises
 * par les repositories. Contraintes simulées : UNIQUE(email),
 * UNIQUE(licence_number) partiel, cascade users → user_roles / user_teams.
 */

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  first_name: string;
  last_name: string;
  birth_date: string;
  licence_number: number | null;
  category_id: string | null;
  player_id: string | null;
  created_at: string;
  updated_at: string;
}
interface UserRoleRow {
  user_id: string;
  role: string;
}
interface UserTeamRow {
  user_id: string;
  team_id: string;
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
export interface EventRow {
  id: string;
  team_id: string;
  type: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  meeting_at: string | null;
  location: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function now(): string {
  return new Date().toISOString();
}

export class FakeD1Database {
  readonly users: UserRow[] = [];
  readonly userRoles: UserRoleRow[] = [];
  readonly userTeams: UserTeamRow[] = [];
  readonly categories: CategoryRow[] = [];
  readonly teams: TeamRow[] = [];
  readonly players: PlayerRow[] = [];
  readonly events: EventRow[] = [];

  prepare(sql: string): FakeStatement {
    return new FakeStatement(this, sql.replace(/\s+/g, ' ').trim());
  }

  /** Comme D1 : exécute séquentiellement (atomicité non simulée). */
  async batch(statements: FakeStatement[]): Promise<{ success: true }[]> {
    const out: { success: true }[] = [];
    for (const s of statements) out.push(await s.run());
    return out;
  }
}

export class FakeStatement {
  private args: unknown[] = [];

  constructor(
    private readonly db: FakeD1Database,
    private readonly sql: string,
  ) {}

  bind(...args: unknown[]): this {
    this.args = args;
    return this;
  }

  async first<T = unknown>(): Promise<T | null> {
    const { sql, db } = this;
    const a = this.args;

    if (sql.startsWith('SELECT * FROM users WHERE email = ?')) {
      return (db.users.find((r) => r.email === a[0]) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM users WHERE id = ?')) {
      return (db.users.find((r) => r.id === a[0]) ?? null) as T | null;
    }
    if (
      sql.startsWith(
        'SELECT id FROM users WHERE licence_number = ? AND id != ?',
      )
    ) {
      const row = db.users.find(
        (r) => r.licence_number === a[0] && r.id !== a[1],
      );
      return (row ? { id: row.id } : null) as T | null;
    }
    if (sql.startsWith('SELECT COUNT(*) AS n FROM user_roles WHERE role = ?')) {
      return { n: db.userRoles.filter((r) => r.role === a[0]).length } as T;
    }
    if (
      sql.startsWith('SELECT COUNT(*) AS n FROM user_teams WHERE team_id = ?')
    ) {
      return { n: db.userTeams.filter((r) => r.team_id === a[0]).length } as T;
    }
    if (
      sql.startsWith('SELECT COUNT(*) AS n FROM users WHERE category_id = ?')
    ) {
      return { n: db.users.filter((r) => r.category_id === a[0]).length } as T;
    }
    if (sql.includes('COUNT(*) AS n FROM teams WHERE category_id = ?')) {
      return { n: db.teams.filter((t) => t.category_id === a[0]).length } as T;
    }
    if (sql.includes('COUNT(*) AS n FROM players WHERE team_id = ?')) {
      return { n: db.players.filter((p) => p.team_id === a[0]).length } as T;
    }
    if (sql.startsWith('SELECT * FROM categories WHERE id = ?')) {
      return (db.categories.find((r) => r.id === a[0]) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM teams WHERE id = ?')) {
      return (db.teams.find((r) => r.id === a[0]) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM players WHERE id = ?')) {
      return (db.players.find((r) => r.id === a[0]) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM events WHERE id = ?')) {
      return (db.events.find((r) => r.id === a[0]) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT COUNT(*) AS n FROM events WHERE team_id = ?')) {
      return { n: db.events.filter((r) => r.team_id === a[0]).length } as T;
    }
    throw new Error(`FakeD1.first: requête non gérée: ${sql}`);
  }

  async all<T = unknown>(): Promise<{ results: T[] }> {
    const { sql, db } = this;
    const a = this.args;

    if (sql.startsWith('SELECT * FROM users ORDER BY last_name, first_name')) {
      const rows = [...db.users].sort(
        (x, y) => byLastThenFirst(x, y) || x.email.localeCompare(y.email),
      );
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT role FROM user_roles WHERE user_id = ? ORDER BY role',
      )
    ) {
      const rows = db.userRoles
        .filter((r) => r.user_id === a[0])
        .map((r) => ({ role: r.role }))
        .sort((x, y) => x.role.localeCompare(y.role));
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT user_id, role FROM user_roles ORDER BY role')) {
      const rows = [...db.userRoles].sort((x, y) =>
        x.role.localeCompare(y.role),
      );
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT team_id FROM user_teams WHERE user_id = ?')) {
      const rows = db.userTeams
        .filter((r) => r.user_id === a[0])
        .map((r) => ({ team_id: r.team_id }));
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT user_id, team_id FROM user_teams')) {
      return { results: [...db.userTeams] as T[] };
    }
    if (sql.startsWith('SELECT * FROM categories ORDER BY name')) {
      return {
        results: [...db.categories].sort((x, y) =>
          x.name.localeCompare(y.name),
        ) as T[],
      };
    }
    if (sql.startsWith('SELECT * FROM teams ORDER BY name')) {
      return {
        results: [...db.teams].sort((x, y) =>
          x.name.localeCompare(y.name),
        ) as T[],
      };
    }
    if (sql.startsWith('SELECT * FROM players WHERE team_id = ?')) {
      return {
        results: db.players
          .filter((p) => p.team_id === a[0])
          .sort(byLastThenFirst) as T[],
      };
    }
    if (
      sql.startsWith('SELECT * FROM players ORDER BY last_name, first_name')
    ) {
      return { results: [...db.players].sort(byLastThenFirst) as T[] };
    }
    if (
      sql.startsWith(
        'SELECT * FROM events WHERE starts_at >= ? AND starts_at <= ? ORDER BY starts_at, id',
      )
    ) {
      const [from, to] = a as [string, string];
      const rows = db.events
        .filter((r) => r.starts_at >= from && r.starts_at <= to)
        .sort(
          (x, y) =>
            x.starts_at.localeCompare(y.starts_at) || x.id.localeCompare(y.id),
        );
      return { results: rows as T[] };
    }
    throw new Error(`FakeD1.all: requête non gérée: ${sql}`);
  }

  async run(): Promise<{ success: true }> {
    const { sql, db } = this;
    const a = this.args;
    const ts = now();

    // ── users ──────────────────────────────────────────────────────────────
    if (sql.startsWith('INSERT INTO users')) {
      const [
        id,
        email,
        hash,
        salt,
        iterations,
        firstName,
        lastName,
        birthDate,
      ] = a as [string, string, string, string, number, string, string, string];
      if (db.users.some((r) => r.email === email)) {
        throw new Error('D1_ERROR: UNIQUE constraint failed: users.email');
      }
      db.users.push({
        id,
        email,
        password_hash: hash,
        password_salt: salt,
        password_iterations: iterations,
        first_name: firstName,
        last_name: lastName,
        birth_date: birthDate,
        licence_number: null,
        category_id: null,
        player_id: null,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true };
    }
    if (sql.startsWith('UPDATE users SET first_name = ?')) {
      const [firstName, lastName, birthDate, licence, categoryId, id] = a as [
        string,
        string,
        string,
        number | null,
        string | null,
        string,
      ];
      if (
        licence !== null &&
        db.users.some((r) => r.id !== id && r.licence_number === licence)
      ) {
        throw new Error(
          'D1_ERROR: UNIQUE constraint failed: users.licence_number',
        );
      }
      const row = db.users.find((r) => r.id === id);
      if (row) {
        row.first_name = firstName;
        row.last_name = lastName;
        row.birth_date = birthDate;
        row.licence_number = licence;
        row.category_id = categoryId;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM users WHERE id = ?')) {
      const [id] = a as [string];
      removeAll(db.users, (r) => r.id === id);
      removeAll(db.userRoles, (r) => r.user_id === id);
      removeAll(db.userTeams, (r) => r.user_id === id);
      return { success: true };
    }
    // ── user_roles / user_teams ─────────────────────────────────────────────
    if (sql.startsWith('DELETE FROM user_roles WHERE user_id = ?')) {
      removeAll(db.userRoles, (r) => r.user_id === a[0]);
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO user_roles')) {
      const [userId, role] = a as [string, string];
      if (!db.userRoles.some((r) => r.user_id === userId && r.role === role)) {
        db.userRoles.push({ user_id: userId, role });
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM user_teams WHERE user_id = ?')) {
      removeAll(db.userTeams, (r) => r.user_id === a[0]);
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO user_teams')) {
      const [userId, teamId] = a as [string, string];
      if (
        !db.userTeams.some((r) => r.user_id === userId && r.team_id === teamId)
      ) {
        db.userTeams.push({ user_id: userId, team_id: teamId });
      }
      return { success: true };
    }
    // ── categories / teams / players : INSERT/UPDATE/DELETE du référentiel ──
    if (sql.startsWith('INSERT INTO categories')) {
      const [id, name] = a as [string, string];
      db.categories.push({ id, name, created_at: ts, updated_at: ts });
      return { success: true };
    }
    if (sql.startsWith('UPDATE categories SET name')) {
      const [name, id] = a as [string, string];
      const row = db.categories.find((r) => r.id === id);
      if (row) {
        row.name = name;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM categories WHERE id = ?')) {
      removeAll(db.categories, (r) => r.id === a[0]);
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO teams')) {
      const [id, categoryId, name] = a as [string, string, string];
      db.teams.push({
        id,
        category_id: categoryId,
        name,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true };
    }
    if (sql.startsWith('UPDATE teams SET category_id')) {
      const [categoryId, name, id] = a as [string, string, string];
      const row = db.teams.find((r) => r.id === id);
      if (row) {
        row.category_id = categoryId;
        row.name = name;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM teams WHERE id = ?')) {
      removeAll(db.teams, (r) => r.id === a[0]);
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO players')) {
      const [id, firstName, lastName, birthDate, teamId] = a as [
        string,
        string,
        string,
        string,
        string | null,
      ];
      db.players.push({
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
      const [firstName, lastName, birthDate, teamId, id] = a as [
        string,
        string,
        string,
        string | null,
        string,
      ];
      const row = db.players.find((r) => r.id === id);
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
      const [teamId, id] = a as [string | null, string];
      const row = db.players.find((r) => r.id === id);
      if (row) {
        row.team_id = teamId;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM players WHERE id = ?')) {
      removeAll(db.players, (r) => r.id === a[0]);
      return { success: true };
    }
    // ── events ────────────────────────────────────────────────────────────
    if (sql.startsWith('INSERT INTO events')) {
      const [
        id,
        teamId,
        type,
        title,
        startsAt,
        endsAt,
        meetingAt,
        location,
        notes,
      ] = a as [
        string,
        string,
        string,
        string | null,
        string,
        string,
        string | null,
        string | null,
        string | null,
      ];
      db.events.push({
        id,
        team_id: teamId,
        type,
        title,
        starts_at: startsAt,
        ends_at: endsAt,
        meeting_at: meetingAt,
        location,
        notes,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true };
    }
    if (sql.startsWith('UPDATE events SET team_id')) {
      const [
        teamId,
        type,
        title,
        startsAt,
        endsAt,
        meetingAt,
        location,
        notes,
        id,
      ] = a as [
        string,
        string,
        string | null,
        string,
        string,
        string | null,
        string | null,
        string | null,
        string,
      ];
      const row = db.events.find((r) => r.id === id);
      if (row) {
        row.team_id = teamId;
        row.type = type;
        row.title = title;
        row.starts_at = startsAt;
        row.ends_at = endsAt;
        row.meeting_at = meetingAt;
        row.location = location;
        row.notes = notes;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM events WHERE id = ?')) {
      removeAll(db.events, (r) => r.id === a[0]);
      return { success: true };
    }
    throw new Error(`FakeD1.run: requête non gérée: ${sql}`);
  }
}

function byLastThenFirst(
  x: { last_name: string; first_name: string },
  y: { last_name: string; first_name: string },
): number {
  return (
    x.last_name.localeCompare(y.last_name) ||
    x.first_name.localeCompare(y.first_name)
  );
}

function removeAll<T>(rows: T[], predicate: (row: T) => boolean): void {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (predicate(rows[i])) rows.splice(i, 1);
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
    options?: { expirationTtl?: number },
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

  /** Clés vivantes (assertions de test). */
  keys(): string[] {
    return [...this.store.keys()];
  }
}
