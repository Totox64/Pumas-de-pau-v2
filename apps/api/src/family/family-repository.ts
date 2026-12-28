import { MAX_CHILDREN, MAX_PARENTS } from '@pumas/shared-contracts';
import type { UpdateChildRequest } from '@pumas/shared-contracts';
import type { StoredPassword } from '../auth/password';
import { passwordResetCleanupStatements } from '../auth/password-reset-repository';
import type { SqlCondition } from '../auth/password-reset-repository';
import { UPDATED_AT } from '../auth/updated-at';
import {
  EmailAlreadyUsedError,
  JSON_IDS,
  isUniqueViolation,
} from '../auth/users';
import {
  CONTACT_DETAILS_UPDATE_SQL,
  contactDetailsArgs,
} from '../contact-details/contact-details-sql';
import { EFFECTIVE_CHILDREN_COUNT_SQL } from './family-rules';

export interface ParentLink {
  readonly childId: string;
  readonly parentId: string;
}

/**
 * Condition appended to each statement of a parent's write on a child: the
 * link is checked again inside the write itself, so a link deleted after the
 * route's check leaves the account untouched. Binds `childId, parentId`.
 */
export const LINKED =
  'EXISTS (SELECT 1 FROM user_parents WHERE user_id = ? AND parent_id = ?)';

/**
 * Access to the `user_parents` table (D1), `user_id` being the child, and to
 * the child-account writes a parent makes (identity and contact details,
 * access, deletion), each guarded by the link it is made through. Pure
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

  /** Links of the given children, oldest first (one query). */
  async linksOf(childIds: readonly string[]): Promise<ParentLink[]> {
    if (childIds.length === 0) return [];
    const { results } = await this.db
      .prepare(
        `SELECT user_id, parent_id FROM user_parents WHERE user_id IN ${JSON_IDS} ORDER BY created_at, rowid`,
      )
      .bind(JSON.stringify(childIds))
      .all<{ user_id: string; parent_id: string }>();
    return results.map((r) => ({ childId: r.user_id, parentId: r.parent_id }));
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
   * Links a parent to a child and, when the child holds a role, gives the
   * parent the `parent` role, in one batch. The link is a single statement, so the limits hold under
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
    const [linked] = await this.db.batch([
      this.db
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
        ),
      this.grantParentRole({ childId, parentId }),
    ]);
    return linked.meta.changes > 0;
  }

  /**
   * Creates a child account (no email, no password, no role) and links it to
   * `parentId`, in one batch. The account insert carries the same effective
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

  /**
   * Replaces the identity of a child account and, when the group is given,
   * its whole contact details (full replacement, DT-032), in one batch whose
   * statements are each guarded by the link. `false`: the link no longer
   * exists and nothing was written.
   */
  async updateChild(
    link: ParentLink,
    update: UpdateChildRequest,
  ): Promise<boolean> {
    const { childId } = link;
    const [written] = await this.db.batch([
      this.guarded(
        link,
        `UPDATE users SET first_name = ?, last_name = ?, birth_date = ?, ${UPDATED_AT} WHERE id = ?`,
        update.firstName,
        update.lastName,
        update.birthDate,
        childId,
      ),
      ...(update.contactDetails === undefined
        ? []
        : [
            this.guarded(
              link,
              CONTACT_DETAILS_UPDATE_SQL,
              ...contactDetailsArgs(update.contactDetails),
              childId,
            ),
          ]),
    ]);
    return written.meta.changes > 0;
  }

  /**
   * Deletes a child account (its links, roles and teams by cascade).
   * `false`: the link no longer exists and nothing was deleted.
   */
  async deleteChild(link: ParentLink): Promise<boolean> {
    const result = await this.guarded(
      link,
      'DELETE FROM users WHERE id = ?',
      link.childId,
    ).run();
    return result.meta.changes > 0;
  }

  /**
   * Gives access to an account that has none, in one batch: writes the email
   * and the password, bumps `session_generation` (DT-005) and, with
   * `dropLinks`, deletes the child's links (an adult with access is no longer
   * anyone's child). `false`: the account already had access (given
   * meanwhile by another parent) or the link no longer exists, and nothing
   * was written, its links included: the deletion only runs once this
   * write's own password salt is stored.
   * @throws EmailAlreadyUsedError when the email belongs to another account.
   */
  async giveAccess(
    link: ParentLink,
    email: string,
    password: StoredPassword,
    options: { dropLinks: boolean },
  ): Promise<boolean> {
    const { childId } = link;
    const [written] = await this.writeEmail([
      this.guarded(
        link,
        `UPDATE users SET email = ?, password_hash = ?, password_salt = ?, password_iterations = ?, session_generation = session_generation + 1, ${UPDATED_AT} WHERE id = ? AND email IS NULL`,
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
   * address. `false`: the account has no access (removed meanwhile by the
   * other parent) or the link no longer exists, and the email is unchanged.
   * @throws EmailAlreadyUsedError when the email belongs to another account.
   */
  async changeEmail(link: ParentLink, email: string): Promise<boolean> {
    const [written] = await this.writeEmail([
      this.guarded(
        link,
        `UPDATE users SET email = ?, session_generation = session_generation + 1, ${UPDATED_AT} WHERE id = ? AND email IS NOT NULL`,
        email,
        link.childId,
      ),
      ...passwordResetCleanupStatements(
        this.db,
        link.childId,
        this.linkCondition(link),
      ),
    ]);
    return written.meta.changes > 0;
  }

  /**
   * Removes the access of an account, in one batch: email and the three
   * password columns become `NULL` together (the all-or-nothing `CHECK`),
   * `session_generation` is bumped, and the reset request, the reset link
   * and the push subscriptions (with their queued notifications, by cascade)
   * are deleted. Roles, teams and links are kept. `false`: the link no
   * longer exists and nothing was written.
   */
  async removeAccess(link: ParentLink): Promise<boolean> {
    const { childId } = link;
    const [written] = await this.db.batch([
      this.guarded(
        link,
        `UPDATE users SET email = NULL, password_hash = NULL, password_salt = NULL, password_iterations = NULL, session_generation = session_generation + 1, ${UPDATED_AT} WHERE id = ?`,
        childId,
      ),
      ...passwordResetCleanupStatements(
        this.db,
        childId,
        this.linkCondition(link),
      ),
      this.guarded(
        link,
        'DELETE FROM push_subscriptions WHERE user_id = ?',
        childId,
      ),
    ]);
    return written.meta.changes > 0;
  }

  /**
   * Gives the parent of a link the `parent` role (DF-021), only when the link
   * exists and the child holds a role. Kept when already held; no link deletion removes it, and sessions
   * are not revoked.
   */
  private grantParentRole({
    childId,
    parentId,
  }: ParentLink): D1PreparedStatement {
    return this.db
      .prepare(
        "INSERT OR IGNORE INTO user_roles (user_id, role) SELECT parent_id, 'parent' FROM user_parents WHERE user_id = ? AND parent_id = ? AND EXISTS (SELECT 1 FROM user_roles c WHERE c.user_id = user_parents.user_id)",
      )
      .bind(childId, parentId);
  }

  /** `sql` (ending with its `WHERE` clause) restricted to a live link. */
  private guarded(
    link: ParentLink,
    sql: string,
    ...args: unknown[]
  ): D1PreparedStatement {
    const condition = this.linkCondition(link);
    return this.db
      .prepare(`${sql} AND ${condition.sql}`)
      .bind(...args, ...condition.args);
  }

  private linkCondition({ childId, parentId }: ParentLink): SqlCondition {
    return { sql: LINKED, args: [childId, parentId] };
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
