import { clubNow, reminderAt } from '@pumas/shared-contracts';
import type { EventType } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import {
  UNFROZEN_OTHER_EVENTS,
  guestsCte,
} from '../evenements/event-guests-sql';
import { AttendanceRepository, type DueEvent } from './attendance-repository';
import {
  errorKind,
  eventRefs,
  sendAttendanceNotifications,
  type AttendanceDelivery,
} from './attendance-notifications';

/**
 * The attendance pass (DT-064): the only code that advances `launched_at`,
 * `reminder_sent_at` and `invitees_frozen_at`. Run every minute by the Cron
 * before the outbox drain (DT-043), and in the background by the event
 * routes. Replayable and safe when two passes overlap: every step claims its
 * events with ONE atomic statement (`UPDATE … RETURNING`) and marks them
 * BEFORE the notifications are enqueued, so a failure loses a notification
 * but never sends two. Each step handles at most `ATTENDANCE_PASS_BATCH`
 * events (free tier: 50 D1 queries per invocation, 10 ms CPU per Cron). An
 * idle pass is three statements and no batch. Instants are club local time
 * (`YYYY-MM-DDTHH:mm`), compared as text (DT-034).
 */
export const ATTENDANCE_PASS_BATCH = 50;

interface DueEventRow {
  id: string;
  team_id: string | null;
  type: EventType;
  starts_at: string;
}

const STARTED_UNFROZEN = `
SELECT id FROM events
WHERE invitees_frozen_at IS NULL AND starts_at <= ?
ORDER BY starts_at, id LIMIT ?`;

/** Live team list written as rows; existing rows keep their state. */
const FREEZE_INSERT_LIVE = `
INSERT OR IGNORE INTO event_invitees (event_id, user_id)
SELECT e.id, upt.user_id FROM events e
JOIN user_played_teams upt ON upt.team_id = e.team_id
JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
WHERE e.id IN (SELECT value FROM json_each(?))
  AND e.invitees_mode = 'team' AND e.invitees_frozen_at IS NULL`;

/** Rows of accounts that no longer play the event's team (either mode). */
const FREEZE_DELETE_FORMER = `
DELETE FROM event_invitees
WHERE event_id IN (
    SELECT id FROM events
    WHERE id IN (SELECT value FROM json_each(?)) AND invitees_frozen_at IS NULL
      AND type <> 'autre')
  AND NOT EXISTS (
    SELECT 1 FROM events e
    JOIN user_played_teams upt ON upt.team_id = e.team_id
    JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
    WHERE e.id = event_invitees.event_id AND upt.user_id = event_invitees.user_id)`;

/** « Autre » events: every guest written, with the way they are invited. */
const FREEZE_WRITE_GUESTS = `
WITH ${guestsCte(UNFROZEN_OTHER_EVENTS)}
INSERT INTO event_invitees (event_id, user_id, as_player)
SELECT event_id, user_id, as_player FROM guests WHERE true
ON CONFLICT (event_id, user_id) DO UPDATE SET as_player = excluded.as_player`;

/** « Autre » events: rows of accounts that are not guests any more. */
const FREEZE_DELETE_UNINVITED = `
WITH ${guestsCte(UNFROZEN_OTHER_EVENTS)}
DELETE FROM event_invitees
WHERE event_id IN (SELECT id FROM live_other)
  AND NOT EXISTS (
    SELECT 1 FROM guests g
    WHERE g.event_id = event_invitees.event_id AND g.user_id = event_invitees.user_id)`;

const FREEZE_STAMP = `
UPDATE events SET invitees_frozen_at = ?
WHERE id IN (SELECT value FROM json_each(?)) AND invitees_frozen_at IS NULL`;

/**
 * Two disjoint ranges of partial indexes (unlaunched, unfrozen events), with
 * no date window: the invites due (`invite_at <= now`, upcoming), and the
 * « at once » ones (lead 0, whose `invite_at` is the start itself, so always
 * later than now when upcoming). Both ranges hold only launchable rows, so a
 * pass only reads due events whatever the lead time.
 */
const CLAIM_LAUNCHES = `
UPDATE events SET launched_at = ?1
WHERE id IN (
  SELECT id FROM (
    SELECT id, starts_at FROM events
    WHERE launched_at IS NULL AND invitees_frozen_at IS NULL
      AND invite_at <= ?1 AND starts_at > ?1
    UNION ALL
    SELECT id, starts_at FROM events
    WHERE launched_at IS NULL AND invitees_frozen_at IS NULL
      AND invite_lead_days = 0 AND starts_at > ?1)
  ORDER BY starts_at, id LIMIT ?2)
RETURNING id, team_id, type, starts_at`;

const CLAIM_REMINDERS = `
UPDATE events SET reminder_sent_at = ?
WHERE id IN (
  SELECT id FROM events
  WHERE reminder_sent_at IS NULL AND reminder_at IS NOT NULL AND reminder_at <= ?
  ORDER BY reminder_at, id LIMIT ?)
RETURNING id, team_id, type, starts_at`;

/** A `sentAt` marks a reminder already settled; an already sent one is kept. */
const SET_REMINDERS = `
UPDATE events SET reminder_at = (
    SELECT json_extract(value, '$.reminderAt') FROM json_each(?)
    WHERE json_extract(value, '$.id') = events.id),
  reminder_sent_at = COALESCE(reminder_sent_at, (
    SELECT json_extract(value, '$.sentAt') FROM json_each(?)
    WHERE json_extract(value, '$.id') = events.id))
WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(?))`;

function toDueEvents(rows: readonly DueEventRow[]): DueEvent[] {
  return rows
    .map((r) => ({
      id: r.id,
      teamId: r.team_id,
      type: r.type,
      startsAt: r.starts_at,
    }))
    .sort((a, b) =>
      a.startsAt === b.startsAt
        ? a.id.localeCompare(b.id)
        : a.startsAt.localeCompare(b.startsAt),
    );
}

/** Freezes the invitee list of started events: writes the live list, drops the rows of accounts that are
 *  no longer invited, stamps `invitees_frozen_at`. One read, one batch of five statements. */
export async function freezeStarted(
  db: D1Database,
  nowLocal: string,
  limit = ATTENDANCE_PASS_BATCH,
): Promise<number> {
  const { results } = await db
    .prepare(STARTED_UNFROZEN)
    .bind(nowLocal, limit)
    .all<{ id: string }>();
  await freezeEvents(
    db,
    results.map((r) => r.id),
    nowLocal,
  );
  return results.length;
}

/** Same for the given events, whatever their start. */
export async function freezeEvents(
  db: D1Database,
  eventIds: readonly string[],
  nowLocal: string,
): Promise<void> {
  if (eventIds.length === 0) return;
  const ids = JSON.stringify(eventIds);
  // The stamp comes last: the other statements only touch unfrozen events.
  await db.batch([
    db.prepare(FREEZE_INSERT_LIVE).bind(ids),
    db.prepare(FREEZE_DELETE_FORMER).bind(ids),
    db.prepare(FREEZE_WRITE_GUESTS).bind(ids),
    db.prepare(FREEZE_DELETE_UNINVITED).bind(ids),
    db.prepare(FREEZE_STAMP).bind(nowLocal, ids),
  ]);
}

/** Atomic claim (`UPDATE … RETURNING`) of the invitations due and not started; then writes their `reminder_at`. */
export async function claimLaunches(
  db: D1Database,
  nowLocal: string,
  limit = ATTENDANCE_PASS_BATCH,
): Promise<DueEvent[]> {
  const { results } = await db
    .prepare(CLAIM_LAUNCHES)
    .bind(nowLocal, limit)
    .all<DueEventRow>();
  const launched = toDueEvents(results);
  // The claim is committed: a lost reminder must not cost the convocations.
  try {
    await setReminders(
      db,
      launched.map((e) => ({
        id: e.id,
        reminderAt: reminderAt(nowLocal, e.startsAt),
      })),
    );
  } catch (cause) {
    console.error(
      'passe-presences: relances non programmées',
      errorKind(cause),
    );
  }
  return launched;
}

/** Atomic claim of the reminders due; only the not started ones are returned. */
export async function claimReminders(
  db: D1Database,
  nowLocal: string,
  limit = ATTENDANCE_PASS_BATCH,
): Promise<DueEvent[]> {
  const { results } = await db
    .prepare(CLAIM_REMINDERS)
    .bind(nowLocal, nowLocal, limit)
    .all<DueEventRow>();
  return toDueEvents(results).filter((e) => e.startsAt > nowLocal);
}

/** A reminder to write: its instant, and its settled instant when given. */
export interface ReminderWrite {
  readonly id: string;
  readonly reminderAt: string | null;
  readonly sentAt?: string | null;
}

/** One statement mapping each id to its reminder, and its settled instant when given (JSON parameter). */
export async function setReminders(
  db: D1Database,
  items: readonly ReminderWrite[],
): Promise<void> {
  await remindersStatement(db, items)?.run();
}

/** The statement of `setReminders`; `null` when there is nothing to write. */
export function remindersStatement(
  db: D1Database,
  items: readonly ReminderWrite[],
): D1PreparedStatement | null {
  if (items.length === 0) return null;
  const json = JSON.stringify(items);
  return db.prepare(SET_REMINDERS).bind(json, json, json);
}

/** The account whose gesture runs the pass, and the events that gesture wrote. */
export interface PassActor {
  readonly id: string;
  readonly eventIds: ReadonlySet<string>;
}

/**
 * Freeze, launch, remind, notify. `deliveries` (notices of the gesture that
 * runs the pass) leave in the same send as the pass's own: one notification
 * per recipient. The actor is spared only the notices about the events they
 * wrote, not those of unrelated events due in the same pass. Never rejects.
 */
export async function runAttendancePass(
  env: Bindings,
  options: {
    now?: Date;
    actor?: PassActor;
    drain?: boolean;
    deliveries?: readonly AttendanceDelivery[];
  } = {},
): Promise<void> {
  const nowLocal = clubNow(options.now ?? new Date());
  // A failing freeze must not hold back launches and reminders.
  try {
    await freezeStarted(env.DB, nowLocal);
  } catch (cause) {
    console.error('passe-presences: gel en échec', errorKind(cause));
  }
  const deliveries: AttendanceDelivery[] = [...(options.deliveries ?? [])];
  // A failing claim must not hold back the gesture's notices.
  try {
    deliveries.push(...(await dueDeliveries(env.DB, nowLocal)));
  } catch (cause) {
    console.error('passe-presences: échec', errorKind(cause));
  }
  await sendAttendanceNotifications(env, deliveries, {
    actorId: options.actor?.id,
    actorEventIds: options.actor?.eventIds ?? new Set(),
    drain: options.drain,
  });
}

/** Claims the due launches and reminders, and returns their notices. */
async function dueDeliveries(
  db: D1Database,
  nowLocal: string,
): Promise<AttendanceDelivery[]> {
  const launched = await claimLaunches(db, nowLocal);
  const reminded = await claimReminders(db, nowLocal);
  const due = [...launched, ...reminded];
  if (due.length === 0) return [];

  const lists = await new AttendanceRepository(db).listInvitees(
    due.map((e) => e.id),
  );
  // `eventRefs` keeps the order of `due`: launches first, then reminders.
  return (await eventRefs(db, due)).map((event, index) => {
    const invitees = lists.get(event.id) ?? [];
    return index < launched.length
      ? {
          notice: 'invitation',
          event,
          inviteeIds: invitees.map((i) => i.userId),
        }
      : {
          // A state set by a coach counts as an answer.
          notice: 'reminder',
          event,
          inviteeIds: invitees
            .filter((i) => i.status === null)
            .map((i) => i.userId),
        };
  });
}
