import {
  computeStaffing,
  eligiblePosts,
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
} from '@pumas/shared-contracts';
import type { OfficialResponseRow } from './official-responses';
import { inScope, type CallerAccess } from './scope';

/**
 * Projections **pures** de l'accès aux événements et aux officiels (spec § 5) :
 * qui voit quoi, qui édite, qui compte. Aucune D1 ici : les routes chargent
 * événements, réponses et officiels puis appellent ces fonctions. C'est le
 * seul endroit où la visibilité nominative est décidée (DT-006, RGPD).
 */

/** Officiel connu du club : compte portant `officiel`, avec ses diplômes. */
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
  return inScope(access.teamScope, event.teamId);
}

export function callerEligiblePosts(
  access: CallerAccess,
  event: MatchEventDto,
): OfficialPost[] {
  return access.official ? eligiblePosts(access.official, event.officials) : [];
}

/** Éditable, ou (match et admin officiels), ou (match et officiel [éligible ou ayant répondu]). */
export function canSee(
  access: CallerAccess,
  event: EventDto,
  myResponse: OfficialResponseRow | undefined,
): boolean {
  if (isEditable(access, event)) return true;
  if (event.type !== 'match') return false;
  if (access.officialsAdmin) return true;
  if (!access.official) return false;
  return (
    callerEligiblePosts(access, event).length > 0 || myResponse !== undefined
  );
}

export function toMyResponse(row: OfficialResponseRow): MyResponseDto {
  return row.response === 'present' && row.post
    ? { response: 'present', post: row.post as OfficialPost }
    : { response: 'absent' };
}

/** Présent **encore éligible** sur son poste : compte pour l'effectif et reste retenable. */
export function isEligiblePresent(
  row: OfficialResponseRow,
  event: MatchEventDto,
  officials: OfficialsIndex,
): boolean {
  if (row.response !== 'present' || !row.post) return false;
  const official = officials.get(row.user_id);
  if (!official) return false;
  const post = row.post as OfficialPost;
  const req = event.officials[post];
  return (
    req.count > 0 &&
    req.minLevel !== null &&
    isEligible(official.diplomas, post, req.minLevel)
  );
}

/**
 * Présents : encore éligibles sur leur poste. Retenus : la sélection figée par
 * le verrou, comptée telle quelle (comme la liste nominative de `buildDetail`),
 * même si un diplôme a été retiré depuis ; seul un compte qui n'est plus
 * officiel en sort.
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

/** Retenu au verrou et toujours officiel du club : figé, sans relire l'éligibilité. */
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
  event: MatchEventDto,
  myResponse: OfficialResponseRow | undefined,
  nowLocal: string,
): MyOfficialStatusDto | null {
  if (!access.official) return null;
  const posts = callerEligiblePosts(access, event);
  return {
    eligiblePosts: posts,
    response: myResponse ? toMyResponse(myResponse) : null,
    retained: myResponse?.retained === 1,
    canRespond: posts.length > 0 && !event.locked && event.startsAt > nowLocal,
  };
}

export function buildSummary(
  access: CallerAccess,
  event: MatchEventDto,
  responses: readonly OfficialResponseRow[],
  officials: OfficialsIndex,
  nowLocal: string,
): MatchOfficialsSummaryDto {
  const mine = responses.find((r) => r.user_id === access.userId);
  const counts = countsFor(event, responses, officials);
  return {
    requirement: event.officials,
    locked: event.locked,
    lockedAt: event.lockedAt,
    staffing: computeStaffing(event.officials, counts, event.locked),
    counts,
    mine: buildMine(access, event, mine, nowLocal),
  };
}

function person(o: OfficialRecord): OfficialPersonDto {
  return { userId: o.id, firstName: o.firstName, lastName: o.lastName };
}

const byName = (a: OfficialRecord, b: OfficialRecord): number =>
  a.lastName.localeCompare(b.lastName, 'fr') ||
  a.firstName.localeCompare(b.firstName, 'fr');

/** Retenus nominatifs seulement une fois verrouillé ; candidats pour le seul officiel-admin. */
export function buildDetail(
  access: CallerAccess,
  event: MatchEventDto,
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
