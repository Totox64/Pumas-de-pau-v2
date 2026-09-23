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
 * Libellés **purs** du domaine officiels côté web (design pages-officiels) :
 * postes, diplômes, résumé de besoin, statut personnel, effectif, filtres.
 * Aucune dépendance Angular : testable isolément, partagé par les pages
 * Événements, Comptes et Équipes.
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

/** « AF1 » pour (arbitre, 1) ; le niveau brut si aucun diplôme ne le porte. */
export function levelCode(post: OfficialPost, level: number): string {
  return diplomaForLevel(post, level)?.short ?? String(level);
}

/** « 2 AF1 · 1 SF2 » ; « — » sans besoin. */
export function requirementSummary(req: OfficialsRequirement): string {
  const parts = OFFICIAL_POSTS.filter((p) => req[p].count > 0).map(
    (p) => `${req[p].count} ${levelCode(p, req[p].minLevel as number)}`,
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

/** Icône Material du statut personnel (puce de la grille mensuelle, pastille `app-statut-officiel`). */
export const MY_STATUS_ICONS = {
  'a-repondre': 'help',
  present: 'check_circle',
  absent: 'cancel',
  retenu: 'verified',
  'non-retenu': 'remove_circle',
} as const satisfies Record<MyStatus, string>;

export type MyStatusIcon = (typeof MY_STATUS_ICONS)[MyStatus];

/** Statut personnel de l'appelant ; `null` sans rôle officiel ou sans poste éligible ni réponse. */
export function myStatus(s: MatchOfficialsSummaryDto): MyStatus | null {
  const m = s.mine;
  if (!m) return null;
  if (!m.response) return m.eligiblePosts.length > 0 ? 'a-repondre' : null;
  if (m.response.response === 'absent') return 'absent';
  if (s.locked) return m.retained ? 'retenu' : 'non-retenu';
  return 'present';
}

/** « Présent · Arbitre » une fois présent (poste précisé), sinon le libellé du statut ; `null` sans statut. */
export function myStatusLabel(s: MatchOfficialsSummaryDto): string | null {
  const status = myStatus(s);
  if (!status) return null;
  const r = s.mine?.response;
  return status === 'present' && r?.response === 'present'
    ? `${MY_STATUS_LABELS[status]} · ${postLabel(r.post)}`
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

/** Badge d'effectif ; `null` si le match ne demande aucun officiel. */
export function staffingLabel(s: MatchOfficialsSummaryDto): string | null {
  if (s.staffing === 'insufficient') return 'Effectif insuffisant';
  if (s.staffing === 'complete') return 'Effectif complet';
  return null;
}

/** « 1/2 arbitres · 0/1 scoreur », ou « Liste arrêtée · 2 arbitres, 1 scoreur » verrouillé ; vide sans besoin. */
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

/** « 22/09 à 18:42 » (heure locale du navigateur, `lockedAt` étant en UTC). */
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
