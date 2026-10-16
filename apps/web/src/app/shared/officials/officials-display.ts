import {
  EVENTS_STAFFING_PENDING,
  OFFICIAL_POSTS,
  diplomaByCode,
  pendingFacets,
} from '@pumas/shared-contracts';
import type {
  DiplomaCode,
  EventListItemDto,
  MatchOfficialsSummaryDto,
  OfficialPost,
  OfficialsRequirement,
} from '@pumas/shared-contracts';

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

const LEVEL_CODES: Record<OfficialPost, Record<number, string>> = {
  arbitre: { 1: 'AF1', 2: 'AF2' },
  scoreur: { 1: 'SF1', 2: 'SF2' },
};

/** "AF1" for (arbitre, 1); the raw level for an unknown requirement level. */
export function levelCode(post: OfficialPost, level: number): string {
  return LEVEL_CODES[post][level] ?? String(level);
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
  'to-answer': 'help',
  present: 'check_circle',
  absent: 'cancel',
  retained: 'verified',
  'not-retained': 'remove_circle',
} as const satisfies Record<MyStatus, string>;

export type MyStatusIcon = (typeof MY_STATUS_ICONS)[MyStatus];

/** Caller's personal status; `null` without an official role, without eligible post nor answer, or while the officials facet is pending. */
export function myStatus(s: MatchOfficialsSummaryDto): MyStatus | null {
  const m = s.mine;
  if (!m || !s.validated) return null;
  if (!m.response) return m.eligiblePosts.length > 0 ? 'to-answer' : null;
  if (m.response.response === 'absent') return 'absent';
  if (s.locked) return m.retained ? 'retained' : 'not-retained';
  return 'present';
}

/** "Présent · Arbitre" once present (post given), else the status label; `null` without status. */
export function myStatusLabel(s: MatchOfficialsSummaryDto): string | null {
  const status = myStatus(s);
  if (!status) return null;
  const response = s.mine?.response;
  return status === 'present' && response?.response === 'present'
    ? `${MY_STATUS_LABELS[status]} · ${postLabel(response.post)}`
    : MY_STATUS_LABELS[status];
}

/** Icon and label of a match whose officials facet is still pending (DF-010). */
export const PENDING_ICON = 'pending_actions';
export const PENDING_LABEL = 'À valider';

/** State icon of an event row (list and month views). */
export type EventStateIcon = typeof PENDING_ICON | 'lock' | 'warning';

/**
 * One state icon per event: none when the caller has a personal status (its
 * chip is shown instead), then the event's global "à valider" state
 * (`pendingFacets`, any facet), then lock, then insufficient staffing.
 */
export function eventStateIcon(item: EventListItemDto): EventStateIcon | null {
  const s = item.officials;
  if (s && myStatus(s)) return null;
  if (pendingFacets(item.event).length > 0) return PENDING_ICON;
  if (!s) return null;
  if (s.locked) return 'lock';
  return s.staffing === 'insufficient' ? 'warning' : null;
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

/** "22/09 à 18:42" (browser local time, `lockedAt` being UTC). */
export function formatLockedAt(iso: string): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
  }).format(d);
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
  return `${day} à ${time}`;
}
