import type { AssignableCircle, UserDto } from '@pumas/shared-contracts';
import type { StoredPassword } from './password';

/**
 * Accès à la table `users` de D1 (US001-BACK). Encapsule **tout le SQL** relatif
 * aux comptes : identité, secret haché (PBKDF2) et rôle (cercle connecté).
 *
 * Le cloisonnement RGPD (US-010 / DT-006) est appliqué en amont par le middleware
 * d'autorisation ; ce repository ne sert **jamais** de données au cercle `public`.
 */

/** Utilisateur tel que manipulé côté serveur (inclut le secret haché). */
export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly role: AssignableCircle;
  readonly password: StoredPassword;
  readonly createdAt: string;
}

/** Données requises pour créer un compte (auto-inscription — DT-005). */
export interface CreateUserInput {
  readonly email: string;
  readonly password: StoredPassword;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  role: AssignableCircle;
  created_at: string;
}

function toRecord(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
    password: {
      hash: row.password_hash,
      salt: row.password_salt,
      iterations: row.password_iterations,
    },
  };
}

/**
 * Projette un enregistrement interne vers le **DTO public** (jamais de hash ni
 * de sel — RGPD/US-010). `roleOverride` permet d'exposer le rôle **en vigueur**
 * (celui de la session) plutôt que le rôle courant en base : voir `/auth/me`.
 */
export function toUserDto(
  user: UserRecord,
  roleOverride?: AssignableCircle
): UserDto {
  return {
    id: user.id,
    email: user.email,
    role: roleOverride ?? user.role,
    createdAt: user.createdAt,
  };
}

/** Erreur levée quand l'email est déjà utilisé (contrainte UNIQUE). */
export class EmailAlreadyUsedError extends Error {
  constructor() {
    super('EMAIL_ALREADY_USED');
    this.name = 'EmailAlreadyUsedError';
  }
}

export class UserRepository {
  constructor(private readonly db: D1Database) {}

  /**
   * Crée un compte avec le rôle par défaut `membre-joueur` (DT-005). L'email est
   * normalisé en minuscules. Lève {@link EmailAlreadyUsedError} si l'email existe.
   */
  async create(input: CreateUserInput): Promise<UserRecord> {
    const id = crypto.randomUUID();
    const email = input.email.trim().toLowerCase();

    try {
      await this.db
        .prepare(
          `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, role)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          email,
          input.password.hash,
          input.password.salt,
          input.password.iterations,
          'membre-joueur'
        )
        .run();
    } catch (err) {
      if (err instanceof Error && /UNIQUE constraint failed/.test(err.message)) {
        throw new EmailAlreadyUsedError();
      }
      throw err;
    }

    const created = await this.findById(id);
    if (!created) {
      throw new Error('User creation failed: row not found after insert');
    }
    return created;
  }

  /** Retrouve un compte par email (normalisé), ou `null`. */
  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .bind(email.trim().toLowerCase())
      .first<UserRow>();
    return row ? toRecord(row) : null;
  }

  /** Retrouve un compte par id, ou `null`. */
  async findById(id: string): Promise<UserRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .bind(id)
      .first<UserRow>();
    return row ? toRecord(row) : null;
  }

  /**
   * Met à jour le rôle d'un compte. Renvoie le compte à jour, ou `null` si l'id
   * n'existe pas. Le changement ne se répercute qu'à la **prochaine session** de
   * l'utilisateur (la session KV fige le rôle au login — critère US-001).
   */
  async updateRole(
    id: string,
    role: AssignableCircle
  ): Promise<UserRecord | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    await this.db
      .prepare(
        `UPDATE users SET role = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
      )
      .bind(role, id)
      .run();

    return this.findById(id);
  }
}
