import { clubNow } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { AttendanceRepository } from './attendance-repository';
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

/**
 * A player who joins a team is invited to the already launched upcoming
 * events of that team (team mode: the live list follows the played teams)
 * and gets one grouped convocation. The actor gets none; a child without
 * access is replaced by their parents. Never rejects.
 */
export async function convenePlayerOfGainedTeams(
  env: Bindings,
  userId: string,
  gainedTeams: readonly string[],
  actorId: string,
): Promise<void> {
  try {
    if (gainedTeams.length === 0) return;
    const events = await new AttendanceRepository(
      env.DB,
    ).launchedUpcomingOfTeams(gainedTeams, clubNow(), ATTENDANCE_PASS_BATCH);
    if (events.length === 0) return;
    const refs = await eventRefs(env.DB, events);
    await sendAttendanceNotifications(
      env,
      refs.map((event) => ({
        notice: 'convocation' as const,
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
