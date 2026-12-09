import type { StoredPassword } from './password';
import { UPDATED_AT } from './updated-at';
import type { PasswordResetState } from './users';

/** An extra `WHERE` condition and its bound values. */
export interface SqlCondition {
  readonly sql: string;
  readonly args: readonly unknown[];
}

/**
 * The two DELETE statements of `PasswordResetRepository.clearForUser`, for
 * callers that batch them with their own write (e.g. a password change),
 * restricted by `condition` when given.
 */
export function passwordResetCleanupStatements(
  db: D1Database,
  userId: string,
  condition?: SqlCondition,
): D1PreparedStatement[] {
  const extra = condition ? ` AND ${condition.sql}` : '';
  const args = condition?.args ?? [];
  return [
    db
      .prepare(`DELETE FROM password_reset_requests WHERE user_id = ?${extra}`)
      .bind(userId, ...args),
    db
      .prepare(`DELETE FROM password_reset_links WHERE user_id = ?${extra}`)
      .bind(userId, ...args),
  ];
}

/**
 * Pending "forgotten password" requests and bureau-created one-shot links
 * (DF-020, DT-059). Only the SHA-256 hash of a link token is ever stored. A
 * link is valid while `expires_at > now` (strict).
 */
export class PasswordResetRepository {
  constructor(private readonly db: D1Database) {}

  /** Upserts the request of the account holding `email`. True when a row was written. */
  async recordRequest(email: string, now: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        'INSERT INTO password_reset_requests (user_id, requested_at) SELECT id, ? FROM users WHERE email = ? ON CONFLICT(user_id) DO UPDATE SET requested_at = excluded.requested_at',
      )
      .bind(now, email)
      .run();
    return result.meta.changes > 0;
  }

  /** Replaces the account's link, clears its request, purges expired links. False: unknown account or account without access. */
  async createLink(input: {
    userId: string;
    tokenHash: string;
    now: string;
    expiresAt: string;
  }): Promise<boolean> {
    const results = await this.db.batch([
      this.db
        .prepare('DELETE FROM password_reset_links WHERE expires_at <= ?')
        .bind(input.now),
      this.db
        .prepare(
          'INSERT INTO password_reset_links (user_id, token_hash, expires_at, created_at) SELECT id, ?, ?, ? FROM users WHERE id = ? AND email IS NOT NULL ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at, created_at = excluded.created_at',
        )
        .bind(input.tokenHash, input.expiresAt, input.now, input.userId),
      this.db
        .prepare('DELETE FROM password_reset_requests WHERE user_id = ?')
        .bind(input.userId),
    ]);
    return results[1].meta.changes > 0;
  }

  /** Account of a link still valid at `now`, or null. */
  async findValidLink(
    tokenHash: string,
    now: string,
  ): Promise<{ userId: string; email: string } | null> {
    const row = await this.db
      .prepare(
        'SELECT l.user_id AS user_id, u.email AS email FROM password_reset_links l JOIN users u ON u.id = l.user_id WHERE l.token_hash = ? AND l.expires_at > ?',
      )
      .bind(tokenHash, now)
      .first<{ user_id: string; email: string }>();
    return row ? { userId: row.user_id, email: row.email } : null;
  }

  /**
   * Atomically sets the password, bumps the session generation (DT-046) and
   * deletes link and request. False: the link is no longer valid.
   */
  async consumeLink(
    tokenHash: string,
    now: string,
    password: StoredPassword,
  ): Promise<boolean> {
    const results = await this.db.batch([
      this.db
        .prepare(
          `UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?, session_generation = session_generation + 1, ${UPDATED_AT} WHERE id = (SELECT user_id FROM password_reset_links WHERE token_hash = ? AND expires_at > ?)`,
        )
        .bind(
          password.hash,
          password.salt,
          password.iterations,
          tokenHash,
          now,
        ),
      this.db
        .prepare(
          'DELETE FROM password_reset_requests WHERE user_id = (SELECT user_id FROM password_reset_links WHERE token_hash = ? AND expires_at > ?)',
        )
        .bind(tokenHash, now),
      this.db
        .prepare('DELETE FROM password_reset_links WHERE token_hash = ?')
        .bind(tokenHash),
    ]);
    return results[0].meta.changes === 1;
  }

  /** Deletes the request and the link of an account (successful login). */
  async clearForUser(userId: string): Promise<void> {
    await this.db.batch(passwordResetCleanupStatements(this.db, userId));
  }

  /** Deletes the account's pending request only, never its link (the bureau
   * dismisses it). True when a request was deleted. */
  async clearRequest(userId: string): Promise<boolean> {
    const result = await this.db
      .prepare('DELETE FROM password_reset_requests WHERE user_id = ?')
      .bind(userId)
      .run();
    return result.meta.changes > 0;
  }

  /** Pending request and still-valid link of one account. */
  async stateFor(userId: string, now: string): Promise<PasswordResetState> {
    const [request, link] = await Promise.all([
      this.db
        .prepare(
          'SELECT requested_at FROM password_reset_requests WHERE user_id = ?',
        )
        .bind(userId)
        .first<{ requested_at: string }>(),
      this.db
        .prepare(
          'SELECT expires_at FROM password_reset_links WHERE user_id = ? AND expires_at > ?',
        )
        .bind(userId, now)
        .first<{ expires_at: string }>(),
    ]);
    return {
      requestedAt: request?.requested_at ?? null,
      linkExpiresAt: link?.expires_at ?? null,
    };
  }

  /** Pending request and still-valid link per account id. */
  async states(now: string): Promise<Map<string, PasswordResetState>> {
    const [requests, links] = await Promise.all([
      this.db
        .prepare('SELECT user_id, requested_at FROM password_reset_requests')
        .all<{ user_id: string; requested_at: string }>(),
      this.db
        .prepare(
          'SELECT user_id, expires_at FROM password_reset_links WHERE expires_at > ?',
        )
        .bind(now)
        .all<{ user_id: string; expires_at: string }>(),
    ]);
    const states = new Map<
      string,
      { requestedAt: string | null; linkExpiresAt: string | null }
    >();
    const stateOf = (userId: string) => {
      let state = states.get(userId);
      if (!state) {
        state = { requestedAt: null, linkExpiresAt: null };
        states.set(userId, state);
      }
      return state;
    };
    for (const r of requests.results) {
      stateOf(r.user_id).requestedAt = r.requested_at;
    }
    for (const l of links.results) {
      stateOf(l.user_id).linkExpiresAt = l.expires_at;
    }
    return states;
  }
}
