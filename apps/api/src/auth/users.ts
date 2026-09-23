import { ageAt, isRole } from '@pumas/shared-contracts';
import type {
  AccountDto,
  Role,
  UpdateAccountRequest,
  UserDto,
} from '@pumas/shared-contracts';
import type { StoredPassword } from './password';

/**
 * Accès aux tables `users` / `user_roles` / `user_teams` (D1). Encapsule tout
 * le SQL des comptes. Les rôles sont une **liste** (vide autorisée) ; les
 * garde-fous métier (dernier admin, auto-rétrogradation) sont appliqués par
 * la route, pas ici.
 */
export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly licenceNumber: number | null;
  readonly categoryId: string | null;
  readonly roles: Role[];
  readonly teamIds: string[];
  readonly password: StoredPassword;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateUserInput {
  readonly email: string;
  readonly password: StoredPassword;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
}

export type UpdateAccountInput = UpdateAccountRequest;

interface UserRow {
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
  created_at: string;
  updated_at: string;
}

function toRecord(row: UserRow, roles: Role[], teamIds: string[]): UserRecord {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    birthDate: row.birth_date,
    licenceNumber: row.licence_number,
    categoryId: row.category_id,
    roles,
    teamIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    password: {
      hash: row.password_hash,
      salt: row.password_salt,
      iterations: row.password_iterations,
    },
  };
}

/** Profil courant ; `rolesOverride` = rôles figés dans la session (`/auth/me`). */
export function toUserDto(
  user: UserRecord,
  rolesOverride?: readonly Role[],
): UserDto {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    birthDate: user.birthDate,
    roles: rolesOverride ? [...rolesOverride] : [...user.roles],
    createdAt: user.createdAt,
  };
}

/** Ligne de la page comptes (âge calculé à la lecture). */
export function toAccountDto(
  user: UserRecord,
  now: Date = new Date(),
): AccountDto {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    birthDate: user.birthDate,
    age: ageAt(user.birthDate, now),
    licenceNumber: user.licenceNumber,
    categoryId: user.categoryId,
    teamIds: [...user.teamIds],
    roles: [...user.roles],
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export class EmailAlreadyUsedError extends Error {
  constructor() {
    super('EMAIL_ALREADY_USED');
    this.name = 'EmailAlreadyUsedError';
  }
}

export class LicenceAlreadyUsedError extends Error {
  constructor() {
    super('LICENCE_ALREADY_USED');
    this.name = 'LicenceAlreadyUsedError';
  }
}

const UPDATED_AT = "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

export class UserRepository {
  constructor(private readonly db: D1Database) {}

  /** Crée un compte **sans rôle** (DT-005 révisée). Email normalisé. */
  async create(input: CreateUserInput): Promise<UserRecord> {
    const id = crypto.randomUUID();
    const email = input.email.trim().toLowerCase();
    try {
      await this.db
        .prepare(
          'INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(
          id,
          email,
          input.password.hash,
          input.password.salt,
          input.password.iterations,
          input.firstName,
          input.lastName,
          input.birthDate,
        )
        .run();
    } catch (err) {
      if (
        err instanceof Error &&
        /UNIQUE constraint failed: users\.email/.test(err.message)
      ) {
        throw new EmailAlreadyUsedError();
      }
      throw err;
    }
    const created = await this.findById(id);
    if (!created)
      throw new Error('User creation failed: row not found after insert');
    return created;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .bind(email.trim().toLowerCase())
      .first<UserRow>();
    return row ? this.hydrate(row) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .bind(id)
      .first<UserRow>();
    return row ? this.hydrate(row) : null;
  }

  /** Tous les comptes, triés nom puis prénom, rôles et équipes agrégés (3 requêtes). */
  async list(): Promise<UserRecord[]> {
    const [{ results: rows }, { results: roleRows }, { results: teamRows }] =
      await Promise.all([
        this.db
          .prepare('SELECT * FROM users ORDER BY last_name, first_name, email')
          .all<UserRow>(),
        this.db
          .prepare('SELECT user_id, role FROM user_roles ORDER BY role')
          .all<{ user_id: string; role: string }>(),
        this.db
          .prepare('SELECT user_id, team_id FROM user_teams')
          .all<{ user_id: string; team_id: string }>(),
      ]);
    const rolesBy = new Map<string, Role[]>();
    for (const r of roleRows) {
      if (isRole(r.role))
        rolesBy.set(r.user_id, [...(rolesBy.get(r.user_id) ?? []), r.role]);
    }
    const teamsBy = new Map<string, string[]>();
    for (const t of teamRows)
      teamsBy.set(t.user_id, [...(teamsBy.get(t.user_id) ?? []), t.team_id]);
    return rows.map((row) =>
      toRecord(row, rolesBy.get(row.id) ?? [], teamsBy.get(row.id) ?? []),
    );
  }

  /** Id du compte portant `licence`, hors `excludeId`, ou `null`. */
  async findByLicence(
    licence: number,
    excludeId: string,
  ): Promise<string | null> {
    const row = await this.db
      .prepare('SELECT id FROM users WHERE licence_number = ? AND id != ?')
      .bind(licence, excludeId)
      .first<{ id: string }>();
    return row?.id ?? null;
  }

  /** Nombre de comptes portant `bureau-admin` (garde-fou dernier admin). */
  async countAdmins(): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM user_roles WHERE role = ?')
      .bind('bureau-admin')
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /**
   * Remplace tous les champs éditables. Écriture en `batch` D1 (atomique) :
   * ligne `users`, puis resynchronisation complète de `user_roles` et
   * `user_teams`. Lève {@link LicenceAlreadyUsedError} sur conflit.
   */
  async updateAccount(
    id: string,
    input: UpdateAccountInput,
  ): Promise<UserRecord | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    const roles = [...new Set(input.roles)];
    const teamIds = [...new Set(input.teamIds)];
    const statements = [
      this.db
        .prepare(
          `UPDATE users SET first_name = ?, last_name = ?, birth_date = ?, licence_number = ?, category_id = ?, ${UPDATED_AT} WHERE id = ?`,
        )
        .bind(
          input.firstName,
          input.lastName,
          input.birthDate,
          input.licenceNumber,
          input.categoryId,
          id,
        ),
      this.db.prepare('DELETE FROM user_roles WHERE user_id = ?').bind(id),
      ...roles.map((role) =>
        this.db
          .prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')
          .bind(id, role),
      ),
      this.db.prepare('DELETE FROM user_teams WHERE user_id = ?').bind(id),
      ...teamIds.map((teamId) =>
        this.db
          .prepare('INSERT INTO user_teams (user_id, team_id) VALUES (?, ?)')
          .bind(id, teamId),
      ),
    ];
    try {
      await this.db.batch(statements);
    } catch (err) {
      if (
        err instanceof Error &&
        /UNIQUE constraint failed: users\.licence_number/.test(err.message)
      ) {
        throw new LicenceAlreadyUsedError();
      }
      throw err;
    }
    return this.findById(id);
  }

  /** Supprime un compte (cascade SQL sur les liaisons). */
  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
    return true;
  }

  private async hydrate(row: UserRow): Promise<UserRecord> {
    const [{ results: roleRows }, { results: teamRows }] = await Promise.all([
      this.db
        .prepare('SELECT role FROM user_roles WHERE user_id = ? ORDER BY role')
        .bind(row.id)
        .all<{ role: string }>(),
      this.db
        .prepare('SELECT team_id FROM user_teams WHERE user_id = ?')
        .bind(row.id)
        .all<{ team_id: string }>(),
    ]);
    const roles = roleRows.map((r) => r.role).filter(isRole);
    return toRecord(
      row,
      roles,
      teamRows.map((t) => t.team_id),
    );
  }
}
