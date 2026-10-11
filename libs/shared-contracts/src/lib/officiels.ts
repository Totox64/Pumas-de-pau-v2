/**
 * Contrat partagé des **officiels** (arbitres / scoreurs) — spec 2026-09-22,
 * DF-003 (chantiers officiels au MVP). Publié dans `libs/shared-contracts`
 * (frontière DT-013). Source de vérité unique de :
 * - la liste **codée** des diplômes (`OFFICIAL_DIPLOMAS`) et de leur poste /
 *   niveau — ajouter un diplôme = une PR (contrat + `CHECK` de migration) ;
 * - la hiérarchie : un diplôme de niveau N couvre tout poste de niveau ≤ N du
 *   **même** poste (`heldLevel`, `isEligible`), jamais l'autre poste ;
 * - la forme du **besoin** d'un match / défaut d'équipe (`OfficialsRequirement`,
 *   `parseRequirement`) et du calcul d'**effectif** (`computeStaffing`) ;
 * - les DTO de résumé / détail / réponse / verrou et leurs parseurs, appliqués
 *   à l'identique côté API (validation serveur) et côté front (affichage).
 */

export const OFFICIAL_POSTS = ['arbitre', 'scoreur'] as const;

export type OfficialPost = (typeof OFFICIAL_POSTS)[number];

export function isOfficialPost(value: unknown): value is OfficialPost {
  return (
    typeof value === 'string' &&
    (OFFICIAL_POSTS as readonly string[]).includes(value)
  );
}

export interface OfficialDiploma {
  readonly code: string;
  /** Libellé court affiché en chip (« AF1 », « UC Règle »). */
  readonly short: string;
  readonly label: string;
  /** Poste ouvert par le diplôme ; `null` = prérequis informatif (UC Règle). */
  readonly post: OfficialPost | null;
  readonly level: number | null;
}

/** Liste codée, ordonnée pour l'affichage. */
export const OFFICIAL_DIPLOMAS = [
  {
    code: 'AF1',
    short: 'AF1',
    label: 'Arbitre fédéral 1',
    post: 'arbitre',
    level: 1,
  },
  {
    code: 'AF2',
    short: 'AF2',
    label: 'Arbitre fédéral 2',
    post: 'arbitre',
    level: 2,
  },
  {
    code: 'SF1',
    short: 'SF1',
    label: 'Scoreur fédéral 1',
    post: 'scoreur',
    level: 1,
  },
  {
    code: 'SF2',
    short: 'SF2',
    label: 'Scoreur fédéral 2',
    post: 'scoreur',
    level: 2,
  },
  {
    code: 'UC_REGLE',
    short: 'UC Règle',
    label: 'Prérequis aux diplômes d’arbitre, n’ouvre aucun poste',
    post: null,
    level: null,
  },
] as const satisfies readonly OfficialDiploma[];

export type DiplomaCode = (typeof OFFICIAL_DIPLOMAS)[number]['code'];

export const DIPLOMA_CODES: readonly DiplomaCode[] = OFFICIAL_DIPLOMAS.map(
  (d) => d.code,
);

export function isDiplomaCode(value: unknown): value is DiplomaCode {
  return (
    typeof value === 'string' &&
    (DIPLOMA_CODES as readonly string[]).includes(value)
  );
}

export function diplomaByCode(code: DiplomaCode): OfficialDiploma {
  return OFFICIAL_DIPLOMAS.find((d) => d.code === code) as OfficialDiploma;
}

/** Niveaux existants d'un poste, triés croissants (sélecteurs de niveau minimum). */
export function levelsForPost(post: OfficialPost): readonly number[] {
  return [
    ...new Set(
      OFFICIAL_DIPLOMAS.filter((d) => d.post === post).map(
        (d) => d.level as number,
      ),
    ),
  ].sort((a, b) => a - b);
}

export function diplomaForLevel(
  post: OfficialPost,
  level: number,
): OfficialDiploma | null {
  return (
    OFFICIAL_DIPLOMAS.find((d) => d.post === post && d.level === level) ?? null
  );
}

/** Niveau max détenu pour un poste, `null` sans diplôme de ce poste. */
export function heldLevel(
  diplomas: readonly DiplomaCode[],
  post: OfficialPost,
): number | null {
  const levels = diplomas
    .map(diplomaByCode)
    .filter((d) => d.post === post)
    .map((d) => d.level as number);
  return levels.length ? Math.max(...levels) : null;
}

export type HeldLevels = Readonly<Record<OfficialPost, number | null>>;

export function heldLevels(diplomas: readonly DiplomaCode[]): HeldLevels {
  return {
    arbitre: heldLevel(diplomas, 'arbitre'),
    scoreur: heldLevel(diplomas, 'scoreur'),
  };
}

/** Hiérarchie **dans** le poste : niveau détenu ≥ niveau minimum requis. */
export function isEligible(
  diplomas: readonly DiplomaCode[],
  post: OfficialPost,
  minLevel: number,
): boolean {
  const held = heldLevel(diplomas, post);
  return held !== null && held >= minLevel;
}

export interface PostRequirement {
  /** Nombre d'officiels demandés sur ce poste ; 0 = aucun besoin. */
  readonly count: number;
  /** Niveau minimum ; `null` si et seulement si `count = 0`. */
  readonly minLevel: number | null;
}

export type OfficialsRequirement = Readonly<
  Record<OfficialPost, PostRequirement>
>;

/** Borne défensive du nombre d'officiels par poste. */
export const OFFICIALS_COUNT_MAX = 10;

export const EMPTY_REQUIREMENT: OfficialsRequirement = {
  arbitre: { count: 0, minLevel: null },
  scoreur: { count: 0, minLevel: null },
};

/** Valide la forme et les règles (`count` entier borné, `count = 0 ⇔ minLevel = null`, niveau existant) ; `null` sinon. */
export function parseRequirement(value: unknown): OfficialsRequirement | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const out: Partial<Record<OfficialPost, PostRequirement>> = {};
  for (const post of OFFICIAL_POSTS) {
    const line = v[post];
    if (typeof line !== 'object' || line === null) return null;
    const { count, minLevel } = line as Record<string, unknown>;
    if (
      typeof count !== 'number' ||
      !Number.isInteger(count) ||
      count < 0 ||
      count > OFFICIALS_COUNT_MAX
    )
      return null;
    if (count === 0) {
      if (minLevel !== null) return null;
      out[post] = { count: 0, minLevel: null };
      continue;
    }
    if (typeof minLevel !== 'number' || !levelsForPost(post).includes(minLevel))
      return null;
    out[post] = { count, minLevel };
  }
  return out as OfficialsRequirement;
}

export function sameRequirement(
  a: OfficialsRequirement,
  b: OfficialsRequirement,
): boolean {
  return OFFICIAL_POSTS.every(
    (p) => a[p].count === b[p].count && a[p].minLevel === b[p].minLevel,
  );
}

/** Postes à besoin > 0 où `levels[post]` atteint le niveau minimum. */
export function eligiblePosts(
  levels: HeldLevels,
  requirement: OfficialsRequirement,
): OfficialPost[] {
  return OFFICIAL_POSTS.filter((post) => {
    const req = requirement[post];
    const held = levels[post];
    return (
      req.count > 0 &&
      req.minLevel !== null &&
      held !== null &&
      held >= req.minLevel
    );
  });
}

export type Staffing = 'none' | 'insufficient' | 'complete';

export interface PostCounts {
  /** Présents **encore éligibles** sur ce poste. */
  readonly present: number;
  readonly retained: number;
}

export type OfficialsCounts = Readonly<Record<OfficialPost, PostCounts>>;

/** `none` sans besoin ; sinon `complete` si chaque poste demandé est couvert par les présents (non verrouillé) ou les retenus (verrouillé). */
export function computeStaffing(
  requirement: OfficialsRequirement,
  counts: OfficialsCounts,
  locked: boolean,
): Staffing {
  const needed = OFFICIAL_POSTS.filter((p) => requirement[p].count > 0);
  if (needed.length === 0) return 'none';
  const covered = needed.every(
    (p) =>
      (locked ? counts[p].retained : counts[p].present) >= requirement[p].count,
  );
  return covered ? 'complete' : 'insufficient';
}

// ── Réponses, résumé, détail ────────────────────────────────────────────────

/** Réponse d'un officiel : « présent » sur **un** poste, ou « absent ». */
export type MyResponseDto =
  | { readonly response: 'present'; readonly post: OfficialPost }
  | { readonly response: 'absent' };

export type RespondRequest = MyResponseDto;

export function parseResponse(value: unknown): MyResponseDto | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v['response'] === 'absent') return { response: 'absent' };
  if (v['response'] === 'present' && isOfficialPost(v['post']))
    return { response: 'present', post: v['post'] };
  return null;
}

/** Statut de l'appelant sur un match (`null` si l'appelant n'a pas le rôle `officiel`). */
export interface MyOfficialStatusDto {
  readonly eligiblePosts: readonly OfficialPost[];
  readonly response: MyResponseDto | null;
  readonly retained: boolean;
  /** Éligible sur au moins un poste, match non verrouillé et non commencé. */
  readonly canRespond: boolean;
}

/** Résumé **non nominatif**, servi à quiconque voit le match. */
export interface MatchOfficialsSummaryDto {
  readonly requirement: OfficialsRequirement;
  readonly locked: boolean;
  /** UTC, `null` si non verrouillé. */
  readonly lockedAt: string | null;
  /** Officials facet validated by an `officiel-admin` (mirror of `MatchEventDto.officialsValidatedAt !== null`). */
  readonly validated: boolean;
  readonly staffing: Staffing;
  readonly counts: OfficialsCounts;
  readonly mine: MyOfficialStatusDto | null;
}

export interface OfficialPersonDto {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
}

/** Candidat vu par l'`officiel-admin` : éligible sur un poste ou ayant répondu. */
export interface OfficialCandidateDto extends OfficialPersonDto {
  readonly diplomas: readonly DiplomaCode[];
  readonly eligiblePosts: readonly OfficialPost[];
  readonly response: MyResponseDto | null;
  readonly retained: boolean;
}

/** Détail projeté par rôle : `retained` vide tant que non verrouillé ; `admin` non `null` pour le seul `officiel-admin`. */
export interface MatchOfficialsDetailDto extends MatchOfficialsSummaryDto {
  readonly retained: Readonly<
    Record<OfficialPost, readonly OfficialPersonDto[]>
  >;
  readonly admin: {
    readonly candidates: readonly OfficialCandidateDto[];
  } | null;
}

export interface LockRequest {
  readonly retained: Readonly<Record<OfficialPost, readonly string[]>>;
}

export function parseLockRequest(value: unknown): LockRequest | null {
  if (typeof value !== 'object' || value === null) return null;
  const retained = (value as Record<string, unknown>)['retained'];
  if (typeof retained !== 'object' || retained === null) return null;
  const out: Partial<Record<OfficialPost, readonly string[]>> = {};
  for (const post of OFFICIAL_POSTS) {
    const ids = (retained as Record<string, unknown>)[post];
    if (
      !Array.isArray(ids) ||
      !ids.every((id) => typeof id === 'string' && id.length > 0)
    )
      return null;
    out[post] = [...new Set(ids as string[])];
  }
  return { retained: out as Record<OfficialPost, readonly string[]> };
}
