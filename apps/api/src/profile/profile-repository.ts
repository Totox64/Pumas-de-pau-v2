import type { GuardianDto } from '@pumas/shared-contracts';
import type { StoredPassword } from '../auth/password';
import { passwordResetCleanupStatements } from '../auth/password-reset-repository';
import {
  EmailAlreadyUsedError,
  UPDATED_AT,
  isUniqueViolation,
} from '../auth/users';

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

/**
 * Access to the self-service profile data: the account identity columns, the
 * password hash and the `user_guardians` table (D1). The bureau-side guardian
 * drop lives in the batch of `UserRepository.updateAccount` (D1 atomicity).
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
      if (isUniqueViolation(err, 'users.email')) {
        throw new EmailAlreadyUsedError();
      }
      throw err;
    }
  }

  /**
   * Bumping `session_generation` is part of this method's contract: it revokes
   * every session of the account (DT-046), and deleting the pending reset
   * request and link (DF-020), in the same batch for atomicity.
   */
  async setPassword(userId: string, password: StoredPassword): Promise<void> {
    await this.db.batch([
      this.db
        .prepare(
          `UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?, session_generation = session_generation + 1, ${UPDATED_AT} WHERE id = ?`,
        )
        .bind(password.hash, password.salt, password.iterations, userId),
      ...passwordResetCleanupStatements(this.db, userId),
    ]);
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
