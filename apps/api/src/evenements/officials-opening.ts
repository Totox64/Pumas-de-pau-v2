/**
 * Opening of a validated match to the officials (DF-010, DT-042): the single
 * rule, applied by the routes and by the Cron. A match opens once its facet is
 * validated with at least one official asked for, unlocked, not started, and
 * either set to « at once » (lead 0) or past its start minus the lead days, at
 * the same time of day. The date is computed, so it follows the match.
 *
 * Each opening is one atomic `UPDATE` that marks the match: it succeeds for a
 * single caller, which then notifies (the mark comes before the sending, so a
 * failure may lose a notification but never sends two, as in DT-064). `now` is
 * club local time; `opened_at` is UTC.
 */

import { clubNow } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { TeamRepository } from '../referentiel/teams';
import { EventRepository } from './events';
import { notifyEligibleOfficialsOfOpenMatch } from './match-open-notification';

/** `CROSS JOIN` keeps `match_officials` first, on its partial index. */
const DUE_MATCHES = `SELECT m.event_id FROM match_officials m CROSS JOIN events e ON e.id = m.event_id
  WHERE m.validated_at IS NOT NULL AND m.opened_at IS NULL AND m.locked_at IS NULL
    AND (m.arbitres_count > 0 OR m.scoreurs_count > 0)
    AND e.starts_at > ?
    AND (m.open_lead_days = 0
      OR date(substr(e.starts_at, 1, 10), '-' || m.open_lead_days || ' days') || substr(e.starts_at, 11) <= ?)`;

const MARK_OPEN = `UPDATE match_officials SET opened_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE event_id =`;

const OPEN_IF_DUE = `${MARK_OPEN} (${DUE_MATCHES} AND m.event_id = ?)`;

/** The due match starting first. */
export const CLAIM_DUE_OPENING = `${MARK_OPEN} (${DUE_MATCHES} ORDER BY e.starts_at, m.event_id LIMIT 1) RETURNING event_id`;

/** Opens the match when due; `true` iff this call opened it. */
export async function openIfDue(
  db: D1Database,
  eventId: string,
  now: string,
): Promise<boolean> {
  const { meta } = await db.prepare(OPEN_IF_DUE).bind(now, now, eventId).run();
  return meta.changes > 0;
}

/** Opens one due match and returns its id; `null` when none is due. */
export async function claimDueOpening(
  db: D1Database,
  now: string,
): Promise<string | null> {
  const row = await db
    .prepare(CLAIM_DUE_OPENING)
    .bind(now, now)
    .first<{ event_id: string }>();
  return row?.event_id ?? null;
}

/**
 * Cron pass: opens at most one due match and queues the notification of every
 * eligible official, left to the drain that follows. One match per minute: a
 * notification takes several D1 reads, out of 50 per invocation.
 */
export async function runOpeningPass(
  env: Bindings,
  { now }: { readonly now: Date },
): Promise<void> {
  const local = clubNow(now);
  const eventId = await claimDueOpening(env.DB, local);
  if (eventId === null) return;
  const event = await new EventRepository(env.DB).findById(eventId);
  if (event?.type !== 'match') return;
  const team = await new TeamRepository(env.DB).findById(event.teamId);
  if (!team) return;
  await notifyEligibleOfficialsOfOpenMatch(
    env,
    event,
    team.name,
    null,
    local,
    false,
  );
}
