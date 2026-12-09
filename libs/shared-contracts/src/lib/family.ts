import type { ContactDetails, ContactDetailsDto } from './contact-details';
import type { NamedRefDto, PersonNameDto } from './refs';

/** Family links between accounts (DF-021): parents and their children. */

export const MAX_PARENTS = 2;
export const MAX_CHILDREN = 10;

/** A child as seen by its parent. */
export interface ChildDto {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly age: number;
  readonly minor: boolean;
  /** The child's email; `null` = no access. */
  readonly email: string | null;
  readonly teams: readonly NamedRefDto[];
  readonly licenceNumber: number | null;
  readonly otherParent: PersonNameDto | null;
  /** Last `bureau-admin` with access: access removal and deletion are refused. */
  readonly lastBureauAdmin: boolean;
  /** Contact details (DF-024); `null` for an adult without access. */
  readonly contactDetails: ContactDetailsDto | null;
}

/** `POST /profil/enfants` body. */
export interface ChildIdentityRequest {
  firstName: string;
  lastName: string;
  birthDate: string;
}

/**
 * `PUT /profil/enfants/:id` body. `contactDetails` absent = stored details
 * unchanged; present = the whole group is replaced.
 */
export interface UpdateChildRequest extends ChildIdentityRequest {
  contactDetails?: ContactDetails;
}

export interface GiveChildAccessRequest {
  email: string;
  password: string;
  currentPassword: string;
}

export interface ChangeChildEmailRequest {
  email: string;
  currentPassword: string;
}

export interface RemoveChildAccessRequest {
  currentPassword: string;
}

export interface ChildResponse {
  readonly child: ChildDto;
}
