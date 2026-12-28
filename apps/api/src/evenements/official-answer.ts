import type { MyResponseDto } from '@pumas/shared-contracts';
import { callerEligiblePosts, reachesOfficials } from './access';
import { EventRepository } from './events';
import type { StoredMatch } from './events';
import { OfficialResponseRepository } from './official-responses';
import type { CallerAccess } from './scope';

/**
 * An official's answer to a match (spec 2026-09-22), independent of the HTTP
 * context: the authenticated route and the notification answer route apply
 * the same checks, in the same order, from a `CallerAccess` resolved on every
 * request (DT-006). Refusals are returned, each route maps them to its
 * response.
 */

export type OfficialAnswerRefusal =
  | 'FORBIDDEN'
  | 'EVENT_NOT_FOUND'
  | 'NOT_A_MATCH'
  | 'OFFICIALS_NOT_VALIDATED'
  | 'OFFICIALS_NOT_OPEN'
  | 'VALIDATION_ERROR'
  | 'MATCH_LOCKED'
  | 'MATCH_STARTED'
  | 'NOT_ELIGIBLE';

export type OfficialAnswerOutcome =
  | { ok: true; event: StoredMatch }
  | { ok: false; refusal: OfficialAnswerRefusal };

/**
 * Records the caller's answer (`input`, `null` when the body is invalid) on
 * the match `eventId`; the match is returned for the response.
 */
export async function applyOfficialAnswer(
  db: D1Database,
  access: CallerAccess,
  eventId: string,
  input: MyResponseDto | null,
  nowLocal: string,
): Promise<OfficialAnswerOutcome> {
  if (!access.official) return { ok: false, refusal: 'FORBIDDEN' };
  const responses = new OfficialResponseRepository(db);
  const event = await new EventRepository(db).findById(eventId);
  const own = event ? await responses.listForEvent(eventId) : [];
  if (
    !event ||
    !reachesOfficials(
      access,
      event,
      own.find((r) => r.user_id === access.userId),
    )
  ) {
    return { ok: false, refusal: 'EVENT_NOT_FOUND' };
  }
  if (event.type !== 'match') return { ok: false, refusal: 'NOT_A_MATCH' };
  if (event.officialsValidatedAt === null)
    return { ok: false, refusal: 'OFFICIALS_NOT_VALIDATED' };
  if (!event.officialsOpening.openedAt)
    return { ok: false, refusal: 'OFFICIALS_NOT_OPEN' };
  if (input === null) return { ok: false, refusal: 'VALIDATION_ERROR' };
  if (event.locked) return { ok: false, refusal: 'MATCH_LOCKED' };
  if (event.startsAt <= nowLocal)
    return { ok: false, refusal: 'MATCH_STARTED' };
  if (
    input.response === 'present' &&
    !callerEligiblePosts(access, event).includes(input.post)
  ) {
    return { ok: false, refusal: 'NOT_ELIGIBLE' };
  }
  await responses.upsert(eventId, access.userId, input);
  return { ok: true, event };
}
