/**
 * Shared contract for **officials** (referees / scorers) — spec 2026-09-22,
 * DF-003 (officials workstream in the MVP). Published in `libs/shared-contracts`
 * (DT-013 boundary). Single source of truth for:
 * - the **coded** list of diplomas (`OFFICIAL_DIPLOMAS`) and their post /
 *   level — adding a diploma = one PR (contract + migration `diplomas`);
 * - the hierarchy: a diploma of level N covers any post of level ≤ N of the
 *   **same** post, never the other post (`heldLevel`, `isEligible`);
 * - the shape of a match / team-default **requirement** (`OfficialsRequirement`,
 *   `parseRequirement`) and the **staffing** computation (`computeStaffing`);
 * - the summary / detail / response / lock DTOs and their parsers, applied
 *   identically on the API (server validation) and the web app (display).
 */

export const OFFICIAL_POSTS = ['arbitre', 'scoreur'] as const;

export type OfficialPost = (typeof OFFICIAL_POSTS)[number];

export function isOfficialPost(value: unknown): value is OfficialPost {
  return (
    typeof value === 'string' &&
    (OFFICIAL_POSTS as readonly string[]).includes(value)
  );
}

export const DIPLOMA_TRACKS = ['core', 'umpire', 'scorer', 'coaching'] as const;

/** Display group of a diploma. */
export type DiplomaTrack = (typeof DIPLOMA_TRACKS)[number];

export interface OfficialDiploma {
  readonly code: string;
  /** Short label shown in a chip (« AF1 », « UC Règles »). */
  readonly short: string;
  readonly label: string;
  /** Post opened by the diploma; `null` = opens no post (prerequisite, scoring entry, coaching). */
  readonly post: OfficialPost | null;
  readonly level: number | null;
  readonly track: DiplomaTrack;
}

/** Coded FFBS list, ordered for display. */
export const OFFICIAL_DIPLOMAS = [
  {
    code: 'UC_REGLE',
    short: 'UC Règles',
    label: 'Unité de compétence Règles',
    post: null,
    level: null,
    track: 'core',
  },
  {
    code: 'AJ',
    short: 'AJ',
    label: 'Arbitre jeunes',
    post: 'arbitre',
    level: 1,
    track: 'umpire',
  },
  {
    code: 'AF1',
    short: 'AF1',
    label: 'Arbitre fédéral 1',
    post: 'arbitre',
    level: 1,
    track: 'umpire',
  },
  {
    code: 'AF2_B',
    short: 'AF2 B',
    label: 'Arbitre fédéral 2 baseball',
    post: 'arbitre',
    level: 2,
    track: 'umpire',
  },
  {
    code: 'AF2_S',
    short: 'AF2 S',
    label: 'Arbitre fédéral 2 softball',
    post: 'arbitre',
    level: 2,
    track: 'umpire',
  },
  {
    code: 'AF3_B',
    short: 'AF3 B',
    label: 'Arbitre fédéral 3 baseball',
    post: 'arbitre',
    level: 3,
    track: 'umpire',
  },
  {
    code: 'AF3_S',
    short: 'AF3 S',
    label: 'Arbitre fédéral 3 softball',
    post: 'arbitre',
    level: 3,
    track: 'umpire',
  },
  {
    code: 'AI',
    short: 'AI',
    label: 'Arbitre international',
    post: 'arbitre',
    level: 4,
    track: 'umpire',
  },
  {
    code: 'SF1',
    short: 'SF1',
    label: 'Scoreur fédéral 1',
    post: 'scoreur',
    level: 1,
    track: 'scorer',
  },
  {
    code: 'SF2',
    short: 'SF2',
    label: 'Scoreur fédéral 2',
    post: 'scoreur',
    level: 2,
    track: 'scorer',
  },
  {
    code: 'OS',
    short: 'OS',
    label: 'Opérateur de saisie',
    post: null,
    level: null,
    track: 'scorer',
  },
  {
    code: 'DFA',
    short: 'DFA',
    label: 'Diplôme fédéral d’animateur',
    post: null,
    level: null,
    track: 'coaching',
  },
  {
    code: 'EF1',
    short: 'EF1',
    label: 'Entraîneur fédéral 1',
    post: null,
    level: null,
    track: 'coaching',
  },
  {
    code: 'CQP',
    short: 'CQP',
    label: 'CQP Technicien sportif baseball-softball',
    post: null,
    level: null,
    track: 'coaching',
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

/** Highest level a match / team-default requirement can ask for, whatever the diploma levels. */
export const REQUIREMENT_MAX_LEVEL = 2;

/** Tuple of `N` items of type `T`. */
type Tuple<N extends number, T, Acc extends T[] = []> = Acc['length'] extends N
  ? Acc
  : Tuple<N, T, [...Acc, T]>;

/**
 * Display code of each requirement level per post, one per level from 1 to
 * {@link REQUIREMENT_MAX_LEVEL} (index 0 = level 1).
 */
export const REQUIREMENT_LEVEL_CODES: Readonly<
  Record<OfficialPost, Readonly<Tuple<typeof REQUIREMENT_MAX_LEVEL, string>>>
> = {
  arbitre: ['AF1', 'AF2'],
  scoreur: ['SF1', 'SF2'],
};

/** Requirement levels of a post, sorted ascending (minimum-level selectors). */
export function levelsForPost(post: OfficialPost): readonly number[] {
  return [
    ...new Set(
      OFFICIAL_DIPLOMAS.filter((d) => d.post === post).map(
        (d) => d.level as number,
      ),
    ),
  ]
    .filter((level) => level <= REQUIREMENT_MAX_LEVEL)
    .sort((a, b) => a - b);
}

/** Highest level held for a post, `null` without a diploma for that post. */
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

/** Hierarchy **within** a post: held level ≥ required minimum level. */
export function isEligible(
  diplomas: readonly DiplomaCode[],
  post: OfficialPost,
  minLevel: number,
): boolean {
  const held = heldLevel(diplomas, post);
  return held !== null && held >= minLevel;
}

export interface PostRequirement {
  /** Number of officials requested for this post; 0 = no need. */
  readonly count: number;
  /** Minimum level; `null` if and only if `count = 0`. */
  readonly minLevel: number | null;
}

export type OfficialsRequirement = Readonly<
  Record<OfficialPost, PostRequirement>
>;

/** Defensive bound on the number of officials per post. */
export const OFFICIALS_COUNT_MAX = 10;

export const EMPTY_REQUIREMENT: OfficialsRequirement = {
  arbitre: { count: 0, minLevel: null },
  scoreur: { count: 0, minLevel: null },
};

/** Validates the shape and rules (bounded integer `count`, `count = 0 ⇔ minLevel = null`, existing level); `null` otherwise. */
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

/** Posts with a need > 0 where `levels[post]` reaches the minimum level. */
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
  /** Present officials **still eligible** for this post. */
  readonly present: number;
  readonly retained: number;
}

export type OfficialsCounts = Readonly<Record<OfficialPost, PostCounts>>;

/** Whether the requirement asks for at least one official (a post with `count > 0`). */
export function requiresOfficials(requirement: OfficialsRequirement): boolean {
  return OFFICIAL_POSTS.some((p) => requirement[p].count > 0);
}

/** `none` without a need; otherwise `complete` if every requested post is covered by the present (unlocked) or retained (locked) officials. */
export function computeStaffing(
  requirement: OfficialsRequirement,
  counts: OfficialsCounts,
  locked: boolean,
): Staffing {
  if (!requiresOfficials(requirement)) return 'none';
  const needed = OFFICIAL_POSTS.filter((p) => requirement[p].count > 0);
  const covered = needed.every(
    (p) =>
      (locked ? counts[p].retained : counts[p].present) >= requirement[p].count,
  );
  return covered ? 'complete' : 'insufficient';
}

// ── Opening to the officials ──

/**
 * Days before the start a validated match opens to the officials (DF-010):
 * `min` to `max` when typed, and `0` for « at once ».
 */
export const OFFICIALS_LEAD_DAYS = { min: 1, max: 365, default: 15 } as const;

/** An integer from `0` (at once) to `OFFICIALS_LEAD_DAYS.max`; `null` otherwise. */
export function validOfficialsLeadDays(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= OFFICIALS_LEAD_DAYS.max
    ? value
    : null;
}

/** Opening state of the officials facet of a match. */
export interface OfficialsOpeningDto {
  readonly leadDays: number;
  /** Club local time, `leadDays` before the start; `null` when « at once ». */
  readonly openAt: string | null;
  /** UTC; `null` until the match is open, then never cleared. */
  readonly openedAt: string | null;
}

// ── Responses, summary, detail ────────────────────────────────────────────────

/** An official's response: « present » on **one** post, or « absent ». */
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

/** Caller's status on a match (`null` if the caller lacks the `officiel` role). */
export interface MyOfficialStatusDto {
  readonly eligiblePosts: readonly OfficialPost[];
  readonly response: MyResponseDto | null;
  readonly retained: boolean;
  /** Eligible for at least one post, match open, unlocked and not started. */
  readonly canRespond: boolean;
}

/** **Non-nominative** summary, served to anyone who sees the match. */
export interface MatchOfficialsSummaryDto {
  readonly requirement: OfficialsRequirement;
  readonly locked: boolean;
  /** UTC, `null` if not locked. */
  readonly lockedAt: string | null;
  /** Officials facet validated by an `officiel-admin` (mirror of `MatchEventDto.officialsValidatedAt !== null`). */
  readonly validated: boolean;
  /** Whether the officials may answer (the match has been opened to them). */
  readonly opened: boolean;
  /** Opening settings, for the `officiel-admin` only. */
  readonly opening: OfficialsOpeningDto | null;
  readonly staffing: Staffing;
  readonly counts: OfficialsCounts;
  readonly mine: MyOfficialStatusDto | null;
}

export interface OfficialPersonDto {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
}

/** Candidate as seen by the `officiel-admin`: eligible for a post or having answered. */
export interface OfficialCandidateDto extends OfficialPersonDto {
  readonly diplomas: readonly DiplomaCode[];
  readonly eligiblePosts: readonly OfficialPost[];
  readonly response: MyResponseDto | null;
  readonly retained: boolean;
}

/** Detail projected by role: `retained` empty until locked; `admin` non-`null` for the `officiel-admin` only. */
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
  // One person holds one post at most.
  const all = OFFICIAL_POSTS.flatMap((post) => out[post] ?? []);
  if (new Set(all).size !== all.length) return null;
  return { retained: out as Record<OfficialPost, readonly string[]> };
}
