import type { SnapshotOwner, StatsRepository } from './stats-repository';
import { WbscError } from './wbsc-client';

/** A copy younger than this is served without calling the site. */
export const SNAPSHOT_FRESH_MS = 3_600_000;
/** After a failed read, the site is not called again for the key before this. */
export const SNAPSHOT_RETRY_PAUSE_MS = 300_000;
/** A copy older than this is never served and is deleted. */
export const SNAPSHOT_MAX_AGE_MS = 30 * 86_400_000;

export const rosterKey = (championshipId: string) => `roster:${championshipId}`;
export const eventStatsKey = (championshipId: string) =>
  `event-stats:${championshipId}`;
export const profileKey = (championshipId: string, siteRowId: string) =>
  `profile:${championshipId}:${siteRowId}`;
export const careerKey = (
  userId: string,
  globalPlayerId: string,
  level: string,
) => `${careerKeyPrefix(userId, globalPlayerId)}${level}`;
/** Start of the career copies of one site player, every level. */
export const careerKeyPrefix = (userId: string, globalPlayerId: string) =>
  `career:${userId}:${globalPlayerId}:`;
export const gameLogsKey = (userId: string, championshipId: string) =>
  `games:${userId}:${championshipId}`;

/** A value read through the copies; `stale`: served after a failed read. */
export interface Served<T> {
  readonly value: T;
  readonly fetchedAt: string;
  readonly stale: boolean;
}

/**
 * Serves `key` from its D1 copy when younger than an hour, else reads the
 * site through `load` and saves the result. A failed site read serves the
 * previous copy (marked `stale`, with its own date) or `null` without one,
 * and pauses new calls for the key for 5 minutes. A copy older than 30 days
 * is deleted and never served. Errors that do not come from the site are
 * rethrown. Single flight: the reader about to call the site first claims
 * the key with the pause, so concurrent readers serve the previous copy (or
 * `null`) instead of calling the site too; success lifts the pause.
 */
export async function readThrough<T>(
  repo: StatsRepository,
  key: string,
  owner: SnapshotOwner,
  load: () => Promise<T>,
  now: Date,
): Promise<Served<T> | null> {
  let snap = await repo.snapshot(key);
  if (
    snap?.payload &&
    now.getTime() - Date.parse(snap.fetchedAt) >= SNAPSHOT_MAX_AGE_MS
  ) {
    await repo.deleteSnapshot(key);
    snap = null;
  }
  const copy = (stale: boolean): Served<T> | null =>
    snap?.payload
      ? {
          value: JSON.parse(snap.payload) as T,
          fetchedAt: snap.fetchedAt,
          stale,
        }
      : null;

  if (
    snap?.payload &&
    now.getTime() - Date.parse(snap.fetchedAt) < SNAPSHOT_FRESH_MS
  ) {
    return copy(false);
  }
  if (snap?.retryAfter && now.getTime() < Date.parse(snap.retryAfter)) {
    return copy(true);
  }
  const retryAfter = new Date(
    now.getTime() + SNAPSHOT_RETRY_PAUSE_MS,
  ).toISOString();
  if (
    !(await repo.claimSnapshot(key, owner, snap, retryAfter, now.toISOString()))
  ) {
    return copy(true);
  }
  try {
    const value = await load();
    const fetchedAt = now.toISOString();
    await repo.saveSnapshot(key, owner, JSON.stringify(value), fetchedAt);
    return { value, fetchedAt, stale: false };
  } catch (err) {
    if (!(err instanceof WbscError)) {
      await repo.releaseSnapshot(key);
      throw err;
    }
    console.error('stats: lecture échouée', key.split(':')[0], err.failure);
    await repo.pauseSnapshot(key, owner, retryAfter, now.toISOString());
    return copy(true);
  }
}

/** Date of the oldest stale copy among those served; `null` when none is. */
export function dataAsOf(
  served: readonly (Served<unknown> | null)[],
): string | null {
  const dates = served
    .filter((s): s is Served<unknown> => s?.stale === true)
    .map((s) => s.fetchedAt)
    .sort();
  return dates[0] ?? null;
}
