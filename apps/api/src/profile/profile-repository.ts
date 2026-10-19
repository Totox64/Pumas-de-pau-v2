import type { GuardianDto } from '@pumas/shared-contracts';
import type { StoredPassword } from '../auth/password';
import { EmailAlreadyUsedError } from '../auth/users';

/** Editable identity of the signed-in account (full replacement, DT-032). */
export interface ProfileIdentity {
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly email: string;
}

interface GuardianRow {
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
}

const UPDATED_AT = "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * Access to the self-service profile data: the account identity columns, the
 * password hash and the `user_guardians` table (D1).
 */
export class ProfileRepository {
  constructor(private readonly db: D1Database) {}

  /** Guardians of the account, ordered by position. */
  async guardiansOf(userId: string): Promise<GuardianDto[]> {
    const { results } = await this.db
      .prepare(
        'SELECT first_name, last_name, phone, email FROM user_guardians WHERE user_id = ? ORDER BY position',
      )
      .bind(userId)
      .all<GuardianRow>();
    return results.map((r) => ({
      firstName: r.first_name,
      lastName: r.last_name,
      phone: r.phone,
      email: r.email,
    }));
  }

  /**
   * Replaces the identity and the guardians in one D1 `batch` (atomic).
   * @throws EmailAlreadyUsedError when the email belongs to another account.
   */
  async saveProfile(
    userId: string,
    identity: ProfileIdentity,
    guardians: readonly GuardianDto[],
  ): Promise<void> {
    const statements = [
      this.db
        .prepare(
          `UPDATE users SET email = ?, first_name = ?, last_name = ?, birth_date = ?, ${UPDATED_AT} WHERE id = ?`,
        )
        .bind(
          identity.email.trim().toLowerCase(),
          identity.firstName,
          identity.lastName,
          identity.birthDate,
          userId,
        ),
      this.db
        .prepare('DELETE FROM user_guardians WHERE user_id = ?')
        .bind(userId),
      ...guardians.map((g, index) =>
        this.db
          .prepare(
            'INSERT INTO user_guardians (user_id, position, first_name, last_name, phone, email) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .bind(userId, index + 1, g.firstName, g.lastName, g.phone, g.email),
      ),
    ];
    try {
      await this.db.batch(statements);
    } catch (err) {
      if (
        err instanceof Error &&
        /UNIQUE constraint failed: users\.email/.test(err.message)
      ) {
        throw new EmailAlreadyUsedError();
      }
      throw err;
    }
  }

  async setPassword(userId: string, password: StoredPassword): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?, ${UPDATED_AT} WHERE id = ?`,
      )
      .bind(password.hash, password.salt, password.iterations, userId)
      .run();
  }

  async deleteGuardians(userId: string): Promise<void> {
    await this.db
      .prepare('DELETE FROM user_guardians WHERE user_id = ?')
      .bind(userId)
      .run();
  }

  /**
   * Deletes the guardians of every account born on or before `cutoff`
   * (see `adultBirthDateCutoff`). Returns the number of deleted rows.
   */
  async purgeAdultGuardians(cutoff: string): Promise<number> {
    const result = await this.db
      .prepare(
        'DELETE FROM user_guardians WHERE user_id IN (SELECT id FROM users WHERE birth_date <= ?)',
      )
      .bind(cutoff)
      .run();
    return result.meta.changes;
  }
}
