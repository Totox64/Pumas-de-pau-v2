import {
  clubNow,
  EVENTS_STAFFING_PENDING,
  DIPLOMA_TRACKS,
  OFFICIAL_DIPLOMAS,
  OFFICIAL_POSTS,
  REQUIREMENT_LEVEL_CODES,
  diplomaByCode,
  inviteAt,
  pendingFacets,
} from '@pumas/shared-contracts';
import type {
  DiplomaCode,
  DiplomaTrack,
  DiplomaValidity,
  EventListItemDto,
  MatchOfficialsSummaryDto,
  OfficialDiploma,
  OfficialPost,
  OfficialsOpeningDto,
  OfficialsRequirement,
  OverviewDiplomaDto,
  OverviewPersonDto,
} from '@pumas/shared-contracts';
import {
  leadDaysLabel,
  shortClubDateTime,
} from '../attendance/attendance-display';

/**
 * **Pure** labels of the officials domain on the web side (pages-officiels
 * design): posts, diplomas, requirement summary, personal status, staffing,
 * filters. No Angular dependency: testable in isolation, shared by the
 * Events, Accounts and Teams pages.
 */
export const POST_LABELS: Readonly<
  Record<OfficialPost, { singular: string; plural: string }>
> = {
  arbitre: { singular: 'Arbitre', plural: 'Arbitres' },
  scoreur: { singular: 'Scoreur', plural: 'Scoreurs' },
};

export function postLabel(post: OfficialPost, count = 1): string {
  return count > 1 ? POST_LABELS[post].plural : POST_LABELS[post].singular;
}

export function diplomaShort(code: DiplomaCode): string {
  return diplomaByCode(code).short;
}

/** "AF1" for (arbitre, 1); the raw level for an unknown requirement level. */
export function levelCode(post: OfficialPost, level: number): string {
  return REQUIREMENT_LEVEL_CODES[post][level - 1] ?? String(level);
}

/** "2 AF1 · 1 SF2"; "—" without a requirement. */
export function requirementSummary(req: OfficialsRequirement): string {
  const parts = OFFICIAL_POSTS.filter((p) => req[p].count > 0).map(
    (p) => `${req[p].count} ${levelCode(p, req[p].minLevel as number)}`,
  );
  return parts.length ? parts.join(' · ') : '—';
}

export type MyStatus =
  'to-answer' | 'present' | 'absent' | 'retained' | 'not-retained';

export const MY_STATUS_LABELS: Readonly<Record<MyStatus, string>> = {
  'to-answer': 'À répondre',
  present: 'Présent',
  absent: 'Absent',
  retained: 'Retenu',
  'not-retained': 'Non retenu',
};

export const MY_STATUS_ORDER: readonly MyStatus[] = [
  'to-answer',
  'present',
  'absent',
  'retained',
  'not-retained',
];

/** Material icon of the personal status (monthly grid chip, `app-official-status` badge). */
export const MY_STATUS_ICONS = {
  'to-answer': 'schedule',
  present: 'check',
  absent: 'close',
  retained: 'verified',
  'not-retained': 'remove_circle',
} as const satisfies Record<MyStatus, string>;

export type MyStatusIcon = (typeof MY_STATUS_ICONS)[MyStatus];

/** Caller's personal status; `null` without an official role, without an answer given or still possible (no eligible post, match started or locked), or while the officials facet is pending. */
export function myStatus(s: MatchOfficialsSummaryDto): MyStatus | null {
  const m = s.mine;
  if (!m || !s.validated) return null;
  if (!m.response) return m.canRespond ? 'to-answer' : null;
  if (m.response.response === 'absent') return 'absent';
  if (s.locked) return m.retained ? 'retained' : 'not-retained';
  return 'present';
}

/**
 * "Présent · Arbitre" / "Retenu · Arbitre" once present (post given), else
 * the status label followed by the optional `qualifier` ("Absent ·
 * Officiel"); `null` without status.
 */
export function myStatusLabel(
  s: MatchOfficialsSummaryDto,
  qualifier: string | null = null,
): string | null {
  const status = myStatus(s);
  if (!status) return null;
  const post = givenPost(s, status);
  if (post) return `${MY_STATUS_LABELS[status]} · ${postLabel(post)}`;
  return qualifier
    ? `${MY_STATUS_LABELS[status]} · ${qualifier}`
    : MY_STATUS_LABELS[status];
}

/**
 * Role shown instead of the status when the event carries both an officials
 * and an attendance badge for the reader: the post once present or retained
 * ("Scoreur"), else the `qualifier` ("Officiel"); `null` without status.
 */
export function myStatusShortLabel(
  s: MatchOfficialsSummaryDto,
  qualifier: string,
): string | null {
  const status = myStatus(s);
  if (!status) return null;
  const post = givenPost(s, status);
  return post ? postLabel(post) : qualifier;
}

/** Post of a present or retained official, `null` otherwise. */
function givenPost(
  s: MatchOfficialsSummaryDto,
  status: MyStatus,
): OfficialPost | null {
  const response = s.mine?.response;
  return (status === 'present' || status === 'retained') &&
    response?.response === 'present'
    ? response.post
    : null;
}

/** Icon and label of a match whose officials facet is still pending (DF-010). */
export const PENDING_ICON = 'pending_actions';
export const PENDING_LABEL = 'À valider';

/** State icon of an event row (list and month views). */
export type EventStateIcon = typeof PENDING_ICON | 'lock' | 'warning';

/**
 * One state icon per event: none when the caller has a personal status (its
 * chip is shown instead), then the event's global "à valider" state
 * (`pendingFacets`, any facet), then lock, then insufficient staffing. An
 * official who does not run the match sees no staffing warning before it opens.
 */
export function eventStateIcon(item: EventListItemDto): EventStateIcon | null {
  const s = item.officials;
  // Officials-state markers are for a reader with officials access only.
  if (!s || myStatus(s)) return null;
  if (pendingFacets(item.event).length > 0) return PENDING_ICON;
  if (s.locked) return 'lock';
  // `opening` is served to the officials admin only.
  const awaitsOpening =
    !s.opened && !!s.mine && s.opening === null && !item.editable;
  return s.staffing === 'insufficient' && !awaitsOpening ? 'warning' : null;
}

export type StaffingFilter =
  | typeof EVENTS_STAFFING_PENDING
  | 'insufficient'
  | 'complete'
  | 'locked'
  | 'unlocked';

export const STAFFING_FILTER_LABELS: Readonly<Record<StaffingFilter, string>> =
  {
    [EVENTS_STAFFING_PENDING]: PENDING_LABEL,
    insufficient: 'Insuffisant',
    complete: 'Complet',
    locked: 'Verrouillé',
    unlocked: 'Non verrouillé',
  };

export const STAFFING_FILTER_ORDER: readonly StaffingFilter[] = [
  EVENTS_STAFFING_PENDING,
  'insufficient',
  'complete',
  'locked',
  'unlocked',
];

export function matchesStaffing(
  s: MatchOfficialsSummaryDto,
  f: StaffingFilter,
): boolean {
  switch (f) {
    case EVENTS_STAFFING_PENDING:
      return !s.validated;
    case 'insufficient':
      return s.validated && s.staffing === 'insufficient';
    case 'complete':
      return s.validated && s.staffing === 'complete';
    case 'locked':
      return s.locked;
    case 'unlocked':
      return !s.locked;
  }
}

/** Staffing badge; `null` while the facet is pending or when no official is requested. */
export function staffingLabel(s: MatchOfficialsSummaryDto): string | null {
  if (!s.validated) return null;
  if (s.staffing === 'insufficient') return 'Effectif insuffisant';
  if (s.staffing === 'complete') return 'Effectif complet';
  return null;
}

/** "À valider" while pending; "1/2 arbitres · 0/1 scoreur", or "Liste arrêtée · 2 arbitres, 1 scoreur" once locked; empty without a requirement. */
export function officialsLine(s: MatchOfficialsSummaryDto): string {
  if (!s.validated) return PENDING_LABEL;
  const posts = OFFICIAL_POSTS.filter((p) => s.requirement[p].count > 0);
  if (posts.length === 0) return '';
  if (s.locked) {
    return `Liste arrêtée · ${posts.map((p) => `${s.counts[p].retained} ${postLabel(p, s.counts[p].retained).toLowerCase()}`).join(', ')}`;
  }
  return posts
    .map(
      (p) =>
        `${s.counts[p].present}/${s.requirement[p].count} ${postLabel(p, s.requirement[p].count).toLowerCase()}`,
    )
    .join(' · ');
}

/** "22/09 à 18:42": the UTC `lockedAt` instant in club time (DT-034). */
export function formatLockedAt(iso: string): string {
  const local = clubNow(new Date(iso)); // YYYY-MM-DDTHH:mm
  return `${local.slice(8, 10)}/${local.slice(5, 7)} à ${local.slice(11)}`;
}

/** Under the opening delay: the date it gives, or at once when due. */
export function openingHint(
  startsAt: string,
  leadDays: number,
  nowLocal: string,
): string {
  const at = leadDays === 0 ? null : inviteAt(startsAt, leadDays);
  return at === null || at <= nowLocal
    ? 'Ouverture dès l’enregistrement'
    : `Ouverture le ${shortClubDateTime(at)}`;
}

/** Planned opening of a match not open yet; `null` without a date to come. */
export function openingLine(
  { openAt, leadDays }: OfficialsOpeningDto,
  nowLocal: string,
): string | null {
  return openAt === null || openAt <= nowLocal
    ? null
    : `Ouverture le ${shortClubDateTime(openAt)} · ${leadDaysLabel(leadDays)}`;
}

/** Since when a match is open, from the UTC `openedAt` instant. */
export function openedLine(openedAt: string): string {
  return `Ouvert aux officiels depuis le ${shortClubDateTime(clubNow(new Date(openedAt)))}`;
}

export const TRACK_LABELS: Readonly<Record<DiplomaTrack, string>> = {
  core: 'Socle',
  umpire: 'Arbitrage',
  scorer: 'Scorage',
  coaching: 'Encadrement',
};

/** Diplomas grouped by track, in contract track order; empty tracks omitted. */
export function diplomasByTrack(): readonly {
  track: DiplomaTrack;
  label: string;
  diplomas: readonly (OfficialDiploma & { readonly code: DiplomaCode })[];
}[] {
  return DIPLOMA_TRACKS.map((track) => ({
    track,
    label: TRACK_LABELS[track],
    diplomas: OFFICIAL_DIPLOMAS.filter((d) => d.track === track),
  })).filter((g) => g.diplomas.length > 0);
}

export const VALIDITY_LABELS: Readonly<Record<DiplomaValidity, string>> = {
  valid: 'Valide',
  invalid: 'Non valide',
  'missing-date': 'Date manquante',
};

/** "2026-03-07" -> "07/03/2026". */
export function formatIsoDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

/**
 * Detail line of a diploma validity, given the configured validity duration
 * (`null` when unknown: no duration line for a missing date).
 */
export function validityDetail(
  d: Pick<OverviewDiplomaDto, 'validity' | 'expiresAt'>,
  years: number | null,
): string {
  if (d.validity === 'invalid' && d.expiresAt) {
    return `expiré le ${formatIsoDate(d.expiresAt)}`;
  }
  if (d.validity === 'missing-date') {
    return years === null ? '' : `durée ${years} ${years === 1 ? 'an' : 'ans'}`;
  }
  return d.expiresAt
    ? `jusqu’au ${formatIsoDate(d.expiresAt)}`
    : 'sans péremption';
}

/** Activity of a held diploma; empty when not applicable (`null`). */
export function activityLabel(
  active: boolean | null,
  compact: boolean,
): string {
  if (active === null) return '';
  if (active) return compact ? 'Oui' : 'Actif';
  return compact ? 'Non' : 'Inactif';
}

/** Holds a post diploma without the official role. */
export function needsOfficialRole(p: OverviewPersonDto): boolean {
  return (
    !p.isOfficial && p.diplomas.some((d) => diplomaByCode(d.code).post !== null)
  );
}
