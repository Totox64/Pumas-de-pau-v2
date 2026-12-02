import type { ContactDetails } from '@pumas/shared-contracts';
import type { StoredPassword } from '../auth/password';
import { passwordResetCleanupStatements } from '../auth/password-reset-repository';
import { UPDATED_AT } from '../auth/updated-at';
import { EmailAlreadyUsedError, isUniqueViolation } from '../auth/users';
import { contactDetailsStatement } from '../contact-details/contact-details-sql';

/** Editable identity of the signed-in account (full replacement, DT-032). */
export interface ProfileIdentity {
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly email: string;
}

/**
 * Access to the self-service profile data: the account identity and contact
 * columns and the password hash (D1).
 */
export class ProfileRepository {
  constructor(private readonly db: D1Database) {}

  /**
   * Replaces the identity and, when given, the whole contact group, in a
   * single batch (atomic); without `contactDetails` the contact columns are
   * left unchanged.
   * @throws EmailAlreadyUsedError when the email belongs to another account.
   */
  async saveProfile(
    userId: string,
    identity: ProfileIdentity,
    contactDetails?: ContactDetails,
  ): Promise<void> {
    const statement = this.db
      .prepare(
        `UPDATE users SET email = ?, first_name = ?, last_name = ?, birth_date = ?, ${UPDATED_AT} WHERE id = ?`,
      )
      .bind(
        identity.email.trim().toLowerCase(),
        identity.firstName,
        identity.lastName,
        identity.birthDate,
        userId,
      );
    try {
      await this.db.batch(
        contactDetails === undefined
          ? [statement]
          : [
              statement,
              contactDetailsStatement(this.db, userId, contactDetails),
            ],
      );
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
}
