/**
 * API contract of the **reference data** (categories / teams / players) —
 * US-002 — and of its **minors GDPR projection** (US-010) — published in
 * `libs/shared-contracts` (DT-013 boundary: `web` and `api` only share through
 * this lib).
 *
 * This file is the **single source of truth** for:
 * - the shape of the internal DTOs (authorized roles) and public ones
 *   (non-nominative);
 * - the **derivation of the minor status** (age < 18, computed at read time);
 * - the rule "zero personal player data in public", applied **on the API
 *   side** (DT-006, never front-only).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * GDPR PROJECTION POLICY — **SET by the PO on E5 (2026-09-04)**. Single point
 * of truth: {@link projectPlayerForRoles} / {@link stripPersonalFields}.
 * **Non-negotiable** principle: **no personal/nominative data of ANY player —
 * adults INCLUDED — crosses the API towards a public surface** (cautious
 * stakeholder ruling: the former "adults exposed by name" assumption is
 * **rejected**).
 *
 *  1. Personal data of a player = {@link PLAYER_PERSONAL_FIELDS}
 *     (`firstName`, `lastName`, `birthDate`). This list **really drives** the
 *     omission (see {@link stripPersonalFields}: mechanism = discourse, the
 *     constant is not decorative — finding F-US002-1). `id` (opaque UUID),
 *     `isMinor` (derived boolean) and structural links are not personal data.
 *  2. "Minor" = age < {@link MINOR_AGE_THRESHOLD}, **derived from `birthDate`
 *     at read time** (not a frozen boolean that would drift over time).
 *  3. **Authorization threshold = `coach` role**: with that role → **full**
 *     roster ({@link PlayerDto}, all fields). **Without it** (a `bureau-admin`
 *     alone is not enough — no hierarchy) → **all** the
 *     {@link PLAYER_PERSONAL_FIELDS} are removed, for **every** player (adult
 *     or minor): {@link NonPersonalPlayerDto} projection (no name, no birth
 *     date).
 *  4. **Public surface = non-nominative aggregate**: the public roster exposes
 *     the team + a **player count** ({@link PublicEffectifDto}), **without any
 *     nominative individual**. Invariant (finding F-US002-4): no public route
 *     serializes a `PlayerDto` carrying personal fields — covered by an
 *     explicit non-leak test (minors AND adults).
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { hasRole } from './auth';
import type { Role } from './auth';
import type { OfficialsRequirement } from './officials';

/**
 * Fields considered **personal data** of a player (GDPR classification —
 * assumption 1). `id` and `isMinor` are deliberately excluded.
 */
export const PLAYER_PERSONAL_FIELDS = [
  'firstName',
  'lastName',
  'birthDate',
] as const;

/** One of the personal fields of a player. */
export type PlayerPersonalField = (typeof PLAYER_PERSONAL_FIELDS)[number];

// ── Internal DTOs (authorized roles) ──────────────────────────────────────────

/** Club category (e.g. youth, seniors, women). */
export interface CategoryDto {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Team attached to a category. */
export interface TeamDto {
  readonly id: string;
  readonly categoryId: string;
  readonly name: string;
  /** Officials requirement copied into a match at creation; `null` = no default. */
  readonly officialDefaults: OfficialsRequirement | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Player — **full internal representation** (authorized roles only). Holds
 * the personal data; `isMinor` is **derived** from `birthDate` at read time
 * (US-010). **Never** served as is to the `public`.
 */
export interface PlayerDto {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly isMinor: boolean;
  readonly teamId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** A player account in a team roster; the birth date is never exposed. */
export interface RosterPlayerDto {
  /** Id of the account. */
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly isMinor: boolean;
}

/** Full roster of a team (coaches of the team only). */
export interface EffectifDto {
  readonly team: TeamDto;
  readonly players: readonly RosterPlayerDto[];
}

// ── Non-nominative / public DTOs ─────────────────────────────────────────────

/**
 * **Non-nominative** representation of a player without the `coach` role:
 * exactly {@link PlayerDto} **stripped of all** its
 * {@link PLAYER_PERSONAL_FIELDS} (no name, no birth date). Derived through
 * `Omit` so that adding a future personal field to the list removes it
 * **automatically** here (mechanism driven by the constant).
 */
export type NonPersonalPlayerDto = Omit<PlayerDto, PlayerPersonalField>;

/** Team as exposed to the `public` (no personal data). */
export interface PublicTeamDto {
  readonly id: string;
  readonly categoryId: string;
  readonly name: string;
}

/**
 * **Public** roster of a team: **non-nominative aggregate** (PO decision E5).
 * Exposes the team and the **player count** — **no nominative individual**,
 * neither adult nor minor.
 */
export interface PublicEffectifDto {
  readonly team: PublicTeamDto;
  readonly playerCount: number;
}

// ── GDPR projection (single point of truth — DT-006, API side) ──────────────

/**
 * Removes **all** the {@link PLAYER_PERSONAL_FIELDS} from a player (finding
 * F-US002-1: the constant **drives** the omission — mechanism, not decoration).
 * Returns a {@link NonPersonalPlayerDto} projection without name or birth
 * date. Adding a field to the constant removes it here with no other change.
 */
export function stripPersonalFields(player: PlayerDto): NonPersonalPlayerDto {
  const copy: Record<string, unknown> = { ...player };
  for (const field of PLAYER_PERSONAL_FIELDS) {
    delete copy[field];
  }
  return copy as NonPersonalPlayerDto;
}

/** Reduces an internal team to its public representation. */
export function toPublicTeam(team: TeamDto): PublicTeamDto {
  return { id: team.id, categoryId: team.categoryId, name: team.name };
}

/**
 * Projects **one** player according to the caller's roles (single point of
 * truth). `coach` role present: full internal representation; otherwise
 * **non-nominative** projection (DF-006: threshold = coach; `bureau-admin`
 * alone is not enough).
 */
export function projectPlayerForRoles(
  player: PlayerDto,
  roles: readonly Role[],
): PlayerDto | NonPersonalPlayerDto {
  if (hasRole(roles, 'coach')) {
    return player;
  }
  return stripPersonalFields(player);
}

/** Projects a roster player by player through {@link projectPlayerForRoles}. */
export function projectEffectifForRoles(
  players: readonly PlayerDto[],
  roles: readonly Role[],
): PlayerDto[] | NonPersonalPlayerDto[] {
  if (hasRole(roles, 'coach')) {
    return [...players];
  }
  return players.map(stripPersonalFields);
}

/**
 * Builds the **public roster** (non-nominative aggregate — PO decision E5):
 * the projected team + the **player count**. **No individual** is serialized,
 * so no personal data (of anyone) can leak.
 */
export function projectPublicEffectif(
  team: TeamDto,
  players: readonly PlayerDto[],
): PublicEffectifDto {
  return { team: toPublicTeam(team), playerCount: players.length };
}

// ── Reference data error codes ────────────────────────────────────────────

/** Stable reference data error codes (consumed by the front end by code). */
export const REFERENTIEL_ERROR_CODES = {
  /** Invalid request body (missing field / format). */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** Target resource not found. */
  NOT_FOUND: 'NOT_FOUND',
  /** Conflicting operation (e.g. deleting a category that is still referenced). */
  CONFLICT: 'CONFLICT',
  /** Deleting a team that still has events (events spec). */
  TEAM_HAS_EVENTS: 'TEAM_HAS_EVENTS',
} as const;

/** Union of the reference data error codes. */
export type ReferentielErrorCode =
  (typeof REFERENTIEL_ERROR_CODES)[keyof typeof REFERENTIEL_ERROR_CODES];

// ── Request bodies (writes, bureau-admin only) ──────────────────────

/** Creation / update of a category. */
export interface CategoryInput {
  readonly name: string;
}

/** Creation of a team. */
export interface CreateTeamInput {
  readonly categoryId: string;
  readonly name: string;
  /** `null` = remove, absent = unchanged. */
  readonly officialDefaults?: OfficialsRequirement | null;
}

/** Update of a team (optional fields). */
export interface UpdateTeamInput {
  readonly categoryId?: string;
  readonly name?: string;
  /** `null` = remove, absent = unchanged. */
  readonly officialDefaults?: OfficialsRequirement | null;
}

/** Creation of a player (team assignment optional from creation). */
export interface CreatePlayerInput {
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly teamId?: string | null;
}

/** Update of a player (optional fields). */
export interface UpdatePlayerInput {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly birthDate?: string;
  readonly teamId?: string | null;
}

/** Assignment of a player to a team (or detachment with `null`). */
export interface AssignPlayerTeamInput {
  readonly teamId: string | null;
}
