import type { Role } from './auth';
import type { ContactDetails, ContactDetailsDto } from './contact-details';
import type { ChildDto } from './family';
import type { NamedRefDto, PersonNameDto } from './refs';
import type { DiplomaValidity } from './diploma-validity';
import type { DiplomaCode } from './officials';

/**
 * Self-service profile contract ("Mon profil"): the signed-in account reads
 * and edits its own data. Authorisation is enforced server side (DT-006).
 */

/** Diploma as shown (read-only) on the profile. */
export interface ProfileDiplomaDto {
  readonly code: DiplomaCode;
  readonly obtainedAt: string | null;
  readonly validity: DiplomaValidity;
  readonly expiresAt: string | null;
}

/** The signed-in account's own profile. */
export interface ProfileDto {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  /** Completed years, computed at read time. */
  readonly age: number;
  readonly minor: boolean;
  readonly roles: readonly Role[];
  readonly licenceNumber: number | null;
  readonly teams: readonly NamedRefDto[];
  /** Teams the account plays in (role `joueur`), apart from the coached ones. */
  readonly playedTeams: readonly NamedRefDto[];
  readonly diplomas: readonly ProfileDiplomaDto[];
  /** Names of the parents; non-empty only for a linked minor. */
  readonly parents: readonly PersonNameDto[];
  /** Effective children, most recent first. */
  readonly children: readonly ChildDto[];
  /** Own contact details and effective emergency contacts (DF-024). */
  readonly contactDetails: ContactDetailsDto;
}

/** `GET /profil` and `PUT /profil` response. */
export interface ProfileResponse {
  readonly profile: ProfileDto;
}

/** `PUT /profil`: full replacement of the self-editable fields. */
export interface UpdateProfileRequest {
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly email: string;
  /** Required when `email` changes. */
  readonly currentPassword?: string;
  /** Absent = stored contact details unchanged; present = full replacement. */
  readonly contactDetails?: ContactDetails;
}

/** `PUT /profil/mot-de-passe` body. */
export interface ChangePasswordRequest {
  readonly currentPassword: string;
  readonly newPassword: string;
}
