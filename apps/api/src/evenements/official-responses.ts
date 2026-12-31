import { OFFICIAL_POSTS } from '@pumas/shared-contracts';
import type { MyResponseDto, OfficialPost } from '@pumas/shared-contracts';

/**
 * Access to `event_official_responses` and to the lock of `match_officials`
 * (officials spec 2026-09-22). **Named** data by joining `users`: the per-role
 * projection is done upstream by `access.ts`, never here. The lock sets
 * `locked_at` **and** `retained` in one `batch`; unlocking clears both and
 * keeps the responses.
 */
export interface OfficialResponseRow {
  event_id: string;
  user_id: string;
  /** `null` when `response = 'absent'`. */
  post: string | null;
  response: string;
  retained: number;
  updated_at: string;
}

const UPSERT =
  "INSERT INTO event_official_responses (event_id, user_id, post, response) VALUES (?, ?, ?, ?) ON CONFLICT(event_id, user_id) DO UPDATE SET post = excluded.post, response = excluded.response, retained = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * An official who has not answered becomes present; an answer keeps its post
 * and date. An answer given since the route check breaks a constraint: `CHECK`
 * for an absent, `NOT NULL` for a present on another post.
 */
const RETAIN =
  "INSERT INTO event_official_responses (event_id, user_id, post, response, retained) VALUES (?, ?, ?, 'present', 1) ON CONFLICT(event_id, user_id) DO UPDATE SET retained = CASE WHEN response = 'present' AND post <> excluded.post THEN NULL ELSE 1 END";

/** `lock` refused by a table constraint: a response changed under the selection. */
export function isStaleSelection(cause: unknown): boolean {
  return /(CHECK|NOT NULL) constraint failed/.test(String(cause));
}

export class OfficialResponseRepository {
  constructor(private readonly db: D1Database) {}

  async listForEvent(eventId: string): Promise<OfficialResponseRow[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM event_official_responses WHERE event_id = ?')
      .bind(eventId)
      .all<OfficialResponseRow>();
    return results;
  }

  /** Every response (club volume); the caller filters on its window of events. */
  async listAll(): Promise<OfficialResponseRow[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM event_official_responses')
      .all<OfficialResponseRow>();
    return results;
  }

  /** One response per (match, account): a « present » holds one post only. Resets `retained` to 0. */
  async upsert(
    eventId: string,
    userId: string,
    response: MyResponseDto,
  ): Promise<void> {
    const post = response.response === 'present' ? response.post : null;
    await this.db
      .prepare(UPSERT)
      .bind(eventId, userId, post, response.response)
      .run();
  }

  /**
   * Locks: `locked_at` + `retained = 1` on the given ids (already checked as
   * retainable by the route), creating the « present » response of those who had
   * not answered. Resets everyone to 0 first: a second call without `unlock` in
   * between leaves no stale retained official. An id gone absent or to another
   * post cancels the whole batch (`isStaleSelection`).
   */
  async lock(
    eventId: string,
    retained: Readonly<Record<OfficialPost, readonly string[]>>,
  ): Promise<void> {
    const statements = [
      this.db
        .prepare(
          "UPDATE match_officials SET locked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE event_id = ?",
        )
        .bind(eventId),
      this.db
        .prepare(
          'UPDATE event_official_responses SET retained = 0 WHERE event_id = ?',
        )
        .bind(eventId),
      ...OFFICIAL_POSTS.flatMap((post) =>
        retained[post].map((userId) =>
          this.db.prepare(RETAIN).bind(eventId, userId, post),
        ),
      ),
    ];
    await this.db.batch(statements);
  }

  /** Unlocks: the retained officials are present again, responses are kept. */
  async unlock(eventId: string): Promise<void> {
    await this.db.batch([
      this.db
        .prepare(
          'UPDATE match_officials SET locked_at = NULL WHERE event_id = ?',
        )
        .bind(eventId),
      this.db
        .prepare(
          'UPDATE event_official_responses SET retained = 0 WHERE event_id = ?',
        )
        .bind(eventId),
    ]);
  }
}
