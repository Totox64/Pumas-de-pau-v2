import type { NamedRefDto } from './profile';

/** Family links between accounts (DF-021): parents and their children. */

export const MAX_PARENTS = 2;
export const MAX_CHILDREN = 10;

export interface PersonNameDto {
  readonly firstName: string;
  readonly lastName: string;
}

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
  readonly category: NamedRefDto | null;
  readonly teams: readonly NamedRefDto[];
  readonly licenceNumber: number | null;
  readonly otherParent: PersonNameDto | null;
  /** Last `bureau-admin` with access: access removal and deletion are refused. */
  readonly lastBureauAdmin: boolean;
}

export interface ChildIdentityRequest {
  firstName: string;
  lastName: string;
  birthDate: string;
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
