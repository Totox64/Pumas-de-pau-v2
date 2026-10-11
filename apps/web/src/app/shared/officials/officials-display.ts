import {
  OFFICIAL_POSTS,
  diplomaByCode,
  diplomaForLevel,
} from '@pumas/shared-contracts';
import type {
  DiplomaCode,
  MatchOfficialsSummaryDto,
  OfficialPost,
  OfficialsRequirement,
} from '@pumas/shared-contracts';

/**
 * **Pure** labels for the officials domain on the web side (pages-officiels
 * design): positions, diplomas, need summary, personal status, staffing,
 * filters. No Angular dependency: testable in isolation, shared by the Events,
 * Accounts and Teams pages.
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

/** "AF1" for (arbitre, 1); the raw level if no diploma carries it. */
export function levelCode(post: OfficialPost, level: number): string {
  return diplomaForLevel(post, level)?.short ?? String(level);
}

/** "2 AF1 · 1 SF2"; "—" when there is no need. */
export function requirementSummary(requirement: OfficialsRequirement): string {
  const parts = OFFICIAL_POSTS.filter((p) => requirement[p].count > 0).map(
    (p) =>
      `${requirement[p].count} ${levelCode(p, requirement[p].minLevel as number)}`,
  );
  return parts.length ? parts.join(' · ') : '—';
}

export type MyStatus =
  'a-repondre' | 'present' | 'absent' | 'retenu' | 'non-retenu';

export const MY_STATUS_LABELS: Readonly<Record<MyStatus, string>> = {
  'a-repondre': 'À répondre',
  present: 'Présent',
  absent: 'Absent',
  retenu: 'Retenu',
  'non-retenu': 'Non retenu',
};

export const MY_STATUS_ORDER: readonly MyStatus[] = [
  'a-repondre',
  'present',
  'absent',
  'retenu',
  'non-retenu',
];

/** Material icon of the personal status (month grid chip, `app-official-status` badge). */
export const MY_STATUS_ICONS = {
  'a-repondre': 'help',
  present: 'check_circle',
  absent: 'cancel',
  retenu: 'verified',
  'non-retenu': 'remove_circle',
} as const satisfies Record<MyStatus, string>;

export type MyStatusIcon = (typeof MY_STATUS_ICONS)[MyStatus];

/** Caller's personal status; `null` without an official role, or without an eligible position nor response. */
export function myStatus(s: MatchOfficialsSummaryDto): MyStatus | null {
  const mine = s.mine;
  if (!mine) return null;
  if (!mine.response)
    return mine.eligiblePosts.length > 0 ? 'a-repondre' : null;
  if (mine.response.response === 'absent') return 'absent';
  if (s.locked) return mine.retained ? 'retenu' : 'non-retenu';
  return 'present';
}

/** "Présent · Arbitre" once present (position specified), otherwise the status label; `null` without status. */
export function myStatusLabel(s: MatchOfficialsSummaryDto): string | null {
  const status = myStatus(s);
  if (!status) return null;
  const response = s.mine?.response;
  return status === 'present' && response?.response === 'present'
    ? `${MY_STATUS_LABELS[status]} · ${postLabel(response.post)}`
    : MY_STATUS_LABELS[status];
}

export type StaffingFilter =
  'insuffisant' | 'complet' | 'verrouille' | 'non-verrouille';

export const STAFFING_FILTER_LABELS: Readonly<Record<StaffingFilter, string>> =
  {
    insuffisant: 'Insuffisant',
    complet: 'Complet',
    verrouille: 'Verrouillé',
    'non-verrouille': 'Non verrouillé',
  };

export const STAFFING_FILTER_ORDER: readonly StaffingFilter[] = [
  'insuffisant',
  'complet',
  'verrouille',
  'non-verrouille',
];

export function matchesStaffing(
  s: MatchOfficialsSummaryDto,
  f: StaffingFilter,
): boolean {
  switch (f) {
    case 'insuffisant':
      return s.staffing === 'insufficient';
    case 'complet':
      return s.staffing === 'complete';
    case 'verrouille':
      return s.locked;
    case 'non-verrouille':
      return !s.locked;
  }
}

/** Staffing badge; `null` if the match requires no official. */
export function staffingLabel(s: MatchOfficialsSummaryDto): string | null {
  if (s.staffing === 'insufficient') return 'Effectif insuffisant';
  if (s.staffing === 'complete') return 'Effectif complet';
  return null;
}

/** "1/2 arbitres · 0/1 scoreur", or "Liste arrêtée · 2 arbitres, 1 scoreur" once locked; empty without need. */
export function officialsLine(s: MatchOfficialsSummaryDto): string {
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
