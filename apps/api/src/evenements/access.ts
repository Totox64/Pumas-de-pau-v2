import {
  computeStaffing,
  eligiblePosts,
  eventTeamIds,
  heldLevels,
  isEligible,
} from '@pumas/shared-contracts';
import type {
  DiplomaCode,
  EventDto,
  MatchEventDto,
  MatchOfficialsDetailDto,
  MatchOfficialsSummaryDto,
  MyOfficialStatusDto,
  MyResponseDto,
  OfficialCandidateDto,
  OfficialPersonDto,
  OfficialPost,
  OfficialsCounts,
  OtherEventDto,
} from '@pumas/shared-contracts';
import type { StoredEvent, StoredMatch } from './events';
import type { OfficialResponseRow } from './official-responses';
import {
  holdsRole,
  inScope,
  managesWholeOtherEvent,
  relatedTeamIds,
  type CallerAccess,
} from './scope';

/**
 * **Pure** projections of access to events and officials (spec § 5, facet
 * validation: spec 2026-10-11 § 6): who sees what, who edits, who counts. No D1
 * here: routes load events, responses and officials, then call these
 * functions. This is the only place where named visibility is decided
 * (DT-006, GDPR).
 */

/** Official known to the club: account holding `officiel`, with diplomas. */
export interface OfficialRecord {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly diplomas: readonly DiplomaCode[];
}

export type OfficialsIndex = ReadonlyMap<string, OfficialRecord>;

export function indexOfficials(
  list: readonly OfficialRecord[],
): OfficialsIndex {
  return new Map(list.map((o) => [o.id, o]));
}

export function isEditable(access: CallerAccess, event: EventDto): boolean {
  return event.type === 'autre'
    ? managesWholeOtherEvent(access, event)
    : inScope(access.teamScope, event.teamId);
}

/**
 * Tied to an « Autre » event: coaches, plays or has a child playing in one of
 * its teams, or holds (or a player child holds) an invited role.
 */
function concernedByOther(access: CallerAccess, event: OtherEventDto): boolean {
  const related = relatedTeamIds(access);
  return (
    eventTeamIds(event).some(
      (id) => access.coachedTeamIds.has(id) || related.has(id),
    ) ||
    event.roles.some(
      (role) =>
        holdsRole(access, role) ||
        access.children.some((child) => child.invitableRoles?.includes(role)),
    )
  );
}

export function callerEligiblePosts(
  access: CallerAccess,
  event: MatchEventDto,
): OfficialPost[] {
  return access.official ? eligiblePosts(access.official, event.officials) : [];
}

/**
 * Sees the officials facet: a match that is editable, or (officials admin), or
 * (**validated** facet and an official eligible on a post or who already
 * answered). A pending facet hides the match from officials (DF-010); a
 * training has no officials.
 */
export function seesOfficials(
  access: CallerAccess,
  event: EventDto,
  myResponse: OfficialResponseRow | undefined,
): boolean {
  if (event.type !== 'match') return false;
  if (isEditable(access, event)) return true;
  if (access.officialsAdmin) return true;
  if (!access.official) return false;
  if (event.officialsValidatedAt === null) return false;
  return (
    callerEligiblePosts(access, event).length > 0 || myResponse !== undefined
  );
}

/**
 * Editable, or sees the officials, or the team is one the caller plays in or
 * one of their player children plays in (read-only, private events included).
 * An « Autre » event: editable, or concerned by it (`concernedByOther`).
 */
export function canSee(
  access: CallerAccess,
  event: EventDto,
  myResponse: OfficialResponseRow | undefined,
): boolean {
  return (
    isEditable(access, event) ||
    seesOfficials(access, event, myResponse) ||
    (event.type === 'autre'
      ? concernedByOther(access, event)
      : relatedTeamIds(access).has(event.teamId))
  );
}

/**
 * The event may be reached through an officials route: visible, and for a
 * match, with its officials facet (a pure player or parent gets the same 404
 * as for a missing event).
 */
export function reachesOfficials(
  access: CallerAccess,
  event: EventDto,
  myResponse: OfficialResponseRow | undefined,
): boolean {
  return (
    canSee(access, event, myResponse) &&
    (event.type !== 'match' || seesOfficials(access, event, myResponse))
  );
}

export function toMyResponse(row: OfficialResponseRow): MyResponseDto {
  return row.response === 'present' && row.post
    ? { response: 'present', post: row.post as OfficialPost }
    : { response: 'absent' };
}

/** Present and **still eligible** on their post: counts toward staffing and stays selectable. */
export function isEligiblePresent(
  row: OfficialResponseRow,
  event: MatchEventDto,
  officials: OfficialsIndex,
): boolean {
  if (row.response !== 'present' || !row.post) return false;
  return isEligibleOn(row.user_id, row.post as OfficialPost, event, officials);
}

/** A club official whose diplomas reach the level asked for on this post. */
function isEligibleOn(
  userId: string,
  post: OfficialPost,
  event: MatchEventDto,
  officials: OfficialsIndex,
): boolean {
  const official = officials.get(userId);
  if (!official) return false;
  const req = event.officials[post];
  return (
    req.count > 0 &&
    req.minLevel !== null &&
    isEligible(official.diplomas, post, req.minLevel)
  );
}

/**
 * May be retained on `post` at lock time: present on that post and still
 * eligible, or eligible and not having answered (`row` missing). Absent: never.
 */
export function isRetainable(
  userId: string,
  post: OfficialPost,
  row: OfficialResponseRow | undefined,
  event: MatchEventDto,
  officials: OfficialsIndex,
): boolean {
  if (!row) return isEligibleOn(userId, post, event, officials);
  return row.post === post && isEligiblePresent(row, event, officials);
}

/**
 * Present: still eligible on their post. Retained: the selection frozen by the
 * lock, counted as is (like the named list of `buildDetail`), even if a
 * diploma was removed since; only an account that is no longer an official
 * drops out.
 */
export function countsFor(
  event: MatchEventDto,
  responses: readonly OfficialResponseRow[],
  officials: OfficialsIndex,
): OfficialsCounts {
  const counts = {
    arbitre: { present: 0, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  };
  for (const r of responses) {
    if (isRetained(r, event, officials))
      counts[r.post as OfficialPost].retained += 1;
    if (isEligiblePresent(r, event, officials))
      counts[r.post as OfficialPost].present += 1;
  }
  return counts;
}

/** Retained at lock time and still a club official: frozen, eligibility not re-read. */
function isRetained(
  row: OfficialResponseRow,
  event: MatchEventDto,
  officials: OfficialsIndex,
): boolean {
  return (
    event.locked &&
    row.retained === 1 &&
    !!row.post &&
    officials.has(row.user_id)
  );
}

export function buildMine(
  access: CallerAccess,
  event: StoredMatch,
  myResponse: OfficialResponseRow | undefined,
  nowLocal: string,
): MyOfficialStatusDto | null {
  if (!access.official) return null;
  const posts = callerEligiblePosts(access, event);
  return {
    eligiblePosts: posts,
    response: myResponse ? toMyResponse(myResponse) : null,
    retained: myResponse?.retained === 1,
    canRespond:
      posts.length > 0 &&
      event.officialsValidatedAt !== null &&
      !!event.officialsOpening.openedAt &&
      !event.locked &&
      event.startsAt > nowLocal,
  };
}

export function buildSummary(
  access: CallerAccess,
  event: StoredMatch,
  responses: readonly OfficialResponseRow[],
  officials: OfficialsIndex,
  nowLocal: string,
): MatchOfficialsSummaryDto {
  const mine = responses.find((r) => r.user_id === access.userId);
  const counts = countsFor(event, responses, officials);
  return {
    validated: event.officialsValidatedAt !== null,
    opened: !!event.officialsOpening.openedAt,
    opening: access.officialsAdmin ? event.officialsOpening : null,
    requirement: event.officials,
    locked: event.locked,
    lockedAt: event.lockedAt,
    staffing: computeStaffing(event.officials, counts, event.locked),
    counts,
    mine: buildMine(access, event, mine, nowLocal),
  };
}

/**
 * The event as served to the caller: the opening settings of a match are for
 * the `officiel-admin` only (DF-010). To apply to every event of a response,
 * never before the rules above, which read them.
 */
export function eventForReader(
  access: CallerAccess,
  event: StoredEvent,
): EventDto {
  return event.type === 'match' && !access.officialsAdmin
    ? { ...event, officialsOpening: null }
    : event;
}

function person(o: OfficialRecord): OfficialPersonDto {
  return { userId: o.id, firstName: o.firstName, lastName: o.lastName };
}

const byName = (a: OfficialRecord, b: OfficialRecord): number =>
  a.lastName.localeCompare(b.lastName, 'fr') ||
  a.firstName.localeCompare(b.firstName, 'fr');

/** Named retained officials only once locked; candidates for the officials admin only. */
export function buildDetail(
  access: CallerAccess,
  event: StoredMatch,
  responses: readonly OfficialResponseRow[],
  officials: OfficialsIndex,
  nowLocal: string,
): MatchOfficialsDetailDto {
  const summary = buildSummary(access, event, responses, officials, nowLocal);
  const byUser = new Map(responses.map((r) => [r.user_id, r]));
  const retained: Record<OfficialPost, OfficialPersonDto[]> = {
    arbitre: [],
    scoreur: [],
  };
  if (event.locked) {
    const retainedOfficials = responses
      .filter((r) => isRetained(r, event, officials))
      .map((r) => ({
        post: r.post as OfficialPost,
        official: officials.get(r.user_id),
      }))
      .filter(
        (x): x is { post: OfficialPost; official: OfficialRecord } =>
          x.official !== undefined,
      )
      .sort((a, b) => byName(a.official, b.official));
    for (const { post, official } of retainedOfficials)
      retained[post].push(person(official));
  }
  let admin: MatchOfficialsDetailDto['admin'] = null;
  if (access.officialsAdmin) {
    const candidates: OfficialCandidateDto[] = [...officials.values()]
      .sort(byName)
      .map((o) => {
        const r = byUser.get(o.id);
        return {
          ...person(o),
          diplomas: o.diplomas,
          eligiblePosts: eligiblePosts(heldLevels(o.diplomas), event.officials),
          response: r ? toMyResponse(r) : null,
          retained: r?.retained === 1,
        };
      })
      .filter((c) => c.eligiblePosts.length > 0 || c.response !== null);
    admin = { candidates };
  }
  return { ...summary, retained, admin };
}
