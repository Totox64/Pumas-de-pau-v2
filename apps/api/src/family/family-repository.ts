import { MAX_CHILDREN, MAX_PARENTS } from '@pumas/shared-contracts';
import type { ChildIdentityRequest } from '@pumas/shared-contracts';
import type { StoredPassword } from '../auth/password';
import { passwordResetCleanupStatements } from '../auth/password-reset-repository';
import {
  EmailAlreadyUsedError,
  UPDATED_AT,
  isUniqueViolation,
} from '../auth/users';
import { EFFECTIVE_CHILDREN_COUNT_SQL } from './family-rules';

export interface ParentLink {
  readonly childId: string;
  readonly parentId: string;
}

/**
 * Access to the `user_parents` table (D1), `user_id` being the child, and to
 * the child-account writes a parent makes (identity, access). Pure
 * storage: which links are effective is decided by `isEffectiveLink` (reads)
 * and by its SQL mirror `EFFECTIVE_CHILDREN_COUNT_SQL` (limits).
 */
export class FamilyRepository {
  constructor(private readonly db: D1Database) {}

  /** Parents of a child, oldest link first. */
  async parentIdsOf(childId: string): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        'SELECT parent_id FROM user_parents WHERE user_id = ? ORDER BY created_at, rowid',
      )
      .bind(childId)
      .all<{ parent_id: string }>();
    return results.map((r) => r.parent_id);
  }

  /** Children of a parent, most recent link first. */
  async childIdsOf(parentId: string): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        'SELECT user_id FROM user_parents WHERE parent_id = ? ORDER BY created_at DESC, rowid DESC',
      )
      .bind(parentId)
      .all<{ user_id: string }>();
    return results.map((r) => r.user_id);
  }

  /** Every link, oldest first. */
  async allLinks(): Promise<ParentLink[]> {
    const { results } = await this.db
      .prepare(
        'SELECT user_id, parent_id FROM user_parents ORDER BY created_at, rowid',
      )
      .all<{ user_id: string; parent_id: string }>();
    return results.map((r) => ({ childId: r.user_id, parentId: r.parent_id }));
  }

  async isLinked(childId: string, parentId: string): Promise<boolean> {
    const row = await this.db
      .prepare(
        'SELECT 1 AS found FROM user_parents WHERE user_id = ? AND parent_id = ?',
      )
      .bind(childId, parentId)
      .first<{ found: number }>();
    return row !== null;
  }

  /**
   * Links a parent to a child in one statement, so the limits hold under
   * concurrency: at most `MAX_PARENTS` parents per child, at most
   * `MAX_CHILDREN` effective children per parent (minor at `cutoff`, or
   * without access). `false`: a limit is reached and nothing was inserted.
   * `cutoff` is `adultBirthDateCutoff(now)`.
   */
  async link(
    childId: string,
    parentId: string,
    cutoff: string,
  ): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO user_parents (user_id, parent_id)
         SELECT ?, ?
         WHERE (SELECT COUNT(*) FROM user_parents WHERE user_id = ?) < ?
           AND ${EFFECTIVE_CHILDREN_COUNT_SQL} < ?`,
      )
      .bind(
        childId,
        parentId,
        childId,
        MAX_PARENTS,
        parentId,
        cutoff,
        MAX_CHILDREN,
      )
      .run();
    return result.meta.changes > 0;
  }

  /**
   * Creates a child account (no email, no password, no role) and links it to
   * `parentId` in one batch. The account insert carries the same effective
   * children count as {@link link}, so the `MAX_CHILDREN` limit holds under
   * concurrency; the link insert then follows the account row. Returns the new
   * account id, or `null` when the parent already has `MAX_CHILDREN`
   * effective children (nothing was inserted). `cutoff` is
   * `adultBirthDateCutoff(now)`.
   */
  async createChild(input: {
    parentId: string;
    firstName: string;
    lastName: string;
    birthDate: string;
    cutoff: string;
  }): Promise<string | null> {
    const id = crypto.randomUUID();
    const [created] = await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO users (id, first_name, last_name, birth_date)
           SELECT ?, ?, ?, ?
           WHERE ${EFFECTIVE_CHILDREN_COUNT_SQL} < ?`,
        )
        .bind(
          id,
          input.firstName,
          input.lastName,
          input.birthDate,
          input.parentId,
          input.cutoff,
          MAX_CHILDREN,
        ),
      this.db
        .prepare(
          'INSERT INTO user_parents (user_id, parent_id) SELECT id, ? FROM users WHERE id = ?',
        )
        .bind(input.parentId, id),
    ]);
    return created.meta.changes > 0 ? id : null;
  }

  /** Replaces the identity of a child account (full replacement, DT-032). */
  async updateChildIdentity(
    childId: string,
    identity: ChildIdentityRequest,
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users SET first_name = ?, last_name = ?, birth_date = ?, ${UPDATED_AT} WHERE id = ?`,
      )
      .bind(identity.firstName, identity.lastName, identity.birthDate, childId)
      .run();
  }

  /**
   * Gives access to an account that has none, in one batch: writes the email
   * and the password, bumps `session_generation` (DT-005) and, with
   * `dropLinks`, deletes the child's links (an adult with access is no longer
   * anyone's child). `false`: the account already had access (given
   * meanwhile by another parent) and nothing was written, its links included:
   * the deletion only runs once this write's own password salt is stored.
   * @throws EmailAlreadyUsedError when the email belongs to another account.
   */
  async giveAccess(
    childId: string,
    email: string,
    password: StoredPassword,
    options: { dropLinks: boolean },
  ): Promise<boolean> {
    const [written] = await this.writeEmail([
      this.db
        .prepare(
          `UPDATE users SET email = ?, password_hash = ?, password_salt = ?, password_iterations = ?, session_generation = session_generation + 1, ${UPDATED_AT} WHERE id = ? AND email IS NULL`,
        )
        .bind(
          email,
          password.hash,
          password.salt,
          password.iterations,
          childId,
        ),
      ...(options.dropLinks
        ? [
            this.db
              .prepare(
                'DELETE FROM user_parents WHERE user_id = ? AND EXISTS (SELECT 1 FROM users WHERE id = ? AND password_salt = ?)',
              )
              .bind(childId, childId, password.salt),
          ]
        : []),
    ]);
    return written.meta.changes > 0;
  }

  /**
   * Replaces the email of an account that has access, in one batch: bumps
   * `session_generation` (every session of the child is revoked) and deletes
   * the pending reset request and link (DF-020), which were meant for the old
   * address. An account without access is left untouched.
   * @throws EmailAlreadyUsedError when the email belongs to another account.
   */
  async changeEmail(childId: string, email: string): Promise<void> {
    await this.writeEmail([
      this.db
        .prepare(
          `UPDATE users SET email = ?, session_generation = session_generation + 1, ${UPDATED_AT} WHERE id = ? AND email IS NOT NULL`,
        )
        .bind(email, childId),
      ...passwordResetCleanupStatements(this.db, childId),
    ]);
  }

  /**
   * Removes the access of an account, in one batch: email and the three
   * password columns become `NULL` together (the all-or-nothing `CHECK`),
   * `session_generation` is bumped, and the reset request, the reset link
   * and the push subscriptions (with their queued notifications, by cascade)
   * are deleted. Roles, teams and links are kept.
   */
  async removeAccess(childId: string): Promise<void> {
    await this.db.batch([
      this.db
        .prepare(
          `UPDATE users SET email = NULL, password_hash = NULL, password_salt = NULL, password_iterations = NULL, session_generation = session_generation + 1, ${UPDATED_AT} WHERE id = ?`,
        )
        .bind(childId),
      ...passwordResetCleanupStatements(this.db, childId),
      this.db
        .prepare('DELETE FROM push_subscriptions WHERE user_id = ?')
        .bind(childId),
    ]);
  }

  /** Runs a batch whose first statement writes `users.email`. */
  private async writeEmail(
    statements: D1PreparedStatement[],
  ): Promise<D1Result[]> {
    try {
      return await this.db.batch(statements);
    } catch (err) {
      if (isUniqueViolation(err, 'users.email')) {
        throw new EmailAlreadyUsedError();
      }
      throw err;
    }
  }

  /** `false` when the link did not exist. */
  async unlink(childId: string, parentId: string): Promise<boolean> {
    const result = await this.db
      .prepare('DELETE FROM user_parents WHERE user_id = ? AND parent_id = ?')
      .bind(childId, parentId)
      .run();
    return result.meta.changes > 0;
  }

  /**
   * Deletes the links of every child that is an adult at `cutoff` and has
   * access (`birth_date <= cutoff`, see `adultBirthDateCutoff`): they no longer
   * count. Returns the number of deleted rows.
   */
  async purgeIneffectiveLinks(cutoff: string): Promise<number> {
    const result = await this.db
      .prepare(
        'DELETE FROM user_parents WHERE user_id IN (SELECT id FROM users WHERE birth_date <= ? AND email IS NOT NULL)',
      )
      .bind(cutoff)
      .run();
    return result.meta.changes;
  }
}
