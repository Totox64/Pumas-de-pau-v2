/**
 * API contract of the reference data: categories, teams and team rosters
 * (US-002), published in `libs/shared-contracts` (DT-013 boundary: `web` and
 * `api` only share through this lib).
 *
 * Personal data policy (DF-006, enforced on the API side, DT-006):
 * - the public surface only exposes {@link PublicTeamDto}: no named
 *   individual, adult or minor;
 * - the named roster ({@link EffectifDto}) is only served to the coaches of
 *   the team; it carries `age` and `isMinor`, derived from the birth date at
 *   read time (minor = age below `MINOR_AGE_THRESHOLD`), never the birth date
 *   itself, and no address.
 */

import type { EmergencyContactDto } from './contact-details';
import type { OfficialsRequirement } from './officials';

// ── Internal DTOs ───────────────────────────────────────────────────────────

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

/** An effective parent of a roster player: never the address. */
export interface RosterParentDto {
  /** Id of the account. */
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  /** `null` = account without access. */
  readonly email: string | null;
  readonly phone: string | null;
}

/** A team played by a roster player. */
export interface RosterTeamDto {
  readonly id: string;
  readonly name: string;
}

/**
 * A player account in a team roster: the birth date and the address (of the
 * player or of a parent) never leave the API.
 */
export interface RosterPlayerDto {
  /** Id of the account. */
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly licenceNumber: number | null;
  /** Age at the club date of the read, derived from the birth date. */
  readonly age: number;
  readonly isMinor: boolean;
  /** `null` = account without access. */
  readonly email: string | null;
  readonly phone: string | null;
  readonly emergencyContacts: readonly EmergencyContactDto[];
  /** Teams played, sorted by name. */
  readonly playedTeams: readonly RosterTeamDto[];
  /** Effective parents (DF-021), in link order. */
  readonly parents: readonly RosterParentDto[];
}

/** Full roster of a team (coaches of the team only). */
export interface EffectifDto {
  readonly team: TeamDto;
  readonly players: readonly RosterPlayerDto[];
}

// ── Public DTOs ─────────────────────────────────────────────────────────────

/** Team as exposed to the public (no internal data). */
export interface PublicTeamDto {
  readonly id: string;
  readonly categoryId: string;
  readonly name: string;
}

/** Reduces an internal team to its public representation. */
export function toPublicTeam(team: TeamDto): PublicTeamDto {
  return { id: team.id, categoryId: team.categoryId, name: team.name };
}

// ── Error codes ─────────────────────────────────────────────────────────────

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
  /** Deleting a team that still has expense reports. */
  TEAM_HAS_EXPENSE_REPORTS: 'TEAM_HAS_EXPENSE_REPORTS',
} as const;

/** Union of the reference data error codes. */
export type ReferentielErrorCode =
  (typeof REFERENTIEL_ERROR_CODES)[keyof typeof REFERENTIEL_ERROR_CODES];

// ── Request bodies (writes, bureau-admin only) ──────────────────────────────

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
