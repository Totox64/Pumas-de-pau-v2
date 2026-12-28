import { clubNow } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { AttendanceRepository, type DueEvent } from './attendance-repository';
import {
  errorKind,
  eventRefs,
  sendAttendanceNotifications,
} from './attendance-notifications';
import { ATTENDANCE_PASS_BATCH } from './attendance-schedule';

/** Teams in `after` and not in `before`. */
export function gainedTeamIds(
  before: readonly string[],
  after: readonly string[],
): string[] {
  const known = new Set(before);
  return after.filter((id) => !known.has(id));
}

/** The launched upcoming « Autre » events that invite the account today. */
export function otherEventsInviting(
  db: D1Database,
  userId: string,
): Promise<DueEvent[]> {
  return new AttendanceRepository(db).launchedOtherInvitations(
    userId,
    clubNow(),
    ATTENDANCE_PASS_BATCH,
  );
}

/**
 * A player who joins a team is invited to the already launched upcoming
 * events of that team (team mode: the live list follows the played teams).
 * An account that gains a team or a role is also convened to the « Autre »
 * events it was not a guest of (`before`, read before the change; `null` when
 * nothing was gained). One grouped convocation; the actor gets none
 * (`undefined`: nobody is excluded, as for a parent who gains a role by their
 * own action); a child without access is replaced by their parents. Never
 * rejects.
 */
export async function convenePlayerOfGainedTeams(
  env: Bindings,
  userId: string,
  gainedTeams: readonly string[],
  actorId: string | undefined,
  before: readonly DueEvent[] | null = null,
): Promise<void> {
  try {
    if (gainedTeams.length === 0 && before === null) return;
    const events = await new AttendanceRepository(
      env.DB,
    ).launchedUpcomingOfTeams(gainedTeams, clubNow(), ATTENDANCE_PASS_BATCH);
    if (before !== null) {
      const known = new Set(before.map((event) => event.id));
      events.push(
        ...(await otherEventsInviting(env.DB, userId)).filter(
          (event) => !known.has(event.id),
        ),
      );
    }
    if (events.length === 0) return;
    const refs = await eventRefs(env.DB, events);
    await sendAttendanceNotifications(
      env,
      refs.map((event) => ({
        notice: 'invitation' as const,
        event,
        inviteeIds: [userId],
      })),
      { actorId, drain: true },
    );
  } catch (cause) {
    console.error(
      'push-presences: convocation d’arrivée en échec',
      errorKind(cause),
    );
  }
}
