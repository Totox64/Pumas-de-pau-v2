import type { DiplomaCode } from './officials';

/**
 * Contrat d'authentification & d'autorisation partagé front (`apps/web`) ↔
 * back (`apps/api`) — frontière DT-013.
 *
 * Source de vérité unique des **rôles cumulables** (DF-001 révisée) : un
 * compte porte une **liste** de rôles indépendants, **vide autorisée**. Le
 * visiteur non authentifié (`public`) n'est pas un rôle : c'est l'absence de
 * session. L'autorisation reste appliquée **côté serveur** (DT-006).
 */

/** Les cinq rôles attribuables par le bureau, indépendants, cumulables. */
export const ROLES = [
  'joueur',
  'coach',
  'officiel',
  'officiel-admin',
  'bureau-admin',
] as const;

/** Un des rôles attribuables. */
export type Role = (typeof ROLES)[number];

/** Garde de type : `value` est-il un rôle ? */
export function isRole(value: unknown): value is Role {
  return (
    typeof value === 'string' && (ROLES as readonly string[]).includes(value)
  );
}

/**
 * Vrai si `roles` contient `required`. **Aucune hiérarchie** : un
 * `bureau-admin` sans `coach` n'a pas les accès coach. Règle unique,
 * appliquée à l'identique par le middleware API et la garde front.
 */
export function hasRole(roles: readonly Role[], required: Role): boolean {
  return roles.includes(required);
}

/** Codes d'erreur stables d'auth et de gestion des comptes. */
export const AUTH_ERROR_CODES = {
  /** Identifiants invalides (email inconnu ou mot de passe erroné). */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /** Email déjà utilisé à l'inscription. */
  EMAIL_ALREADY_USED: 'EMAIL_ALREADY_USED',
  /** Aucune session valide. */
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  /** Session valide mais rôle requis absent. */
  FORBIDDEN: 'FORBIDDEN',
  /** Corps de requête invalide (champ manquant / format). */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** Compte cible introuvable. */
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  /** Catégorie ou équipe référencée introuvable. */
  NOT_FOUND: 'NOT_FOUND',
  /** Numéro de licence déjà porté par un autre compte. */
  LICENCE_ALREADY_USED: 'LICENCE_ALREADY_USED',
  /** L'appelant tente de se retirer `bureau-admin` ou de se supprimer. */
  SELF_DEMOTION_FORBIDDEN: 'SELF_DEMOTION_FORBIDDEN',
  /** L'opération laisserait zéro compte `bureau-admin`. */
  LAST_ADMIN_FORBIDDEN: 'LAST_ADMIN_FORBIDDEN',
} as const;

/** Union des codes d'erreur d'auth / comptes. */
export type AuthErrorCode =
  (typeof AUTH_ERROR_CODES)[keyof typeof AUTH_ERROR_CODES];

/** Profil courant (jamais de hash ni de sel). */
export interface UserDto {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly roles: readonly Role[];
  readonly diplomas: readonly DiplomaCode[];
  readonly createdAt: string;
}

/** Corps de l'inscription : identité obligatoire (DT-005 révisée). */
export interface RegisterRequest {
  readonly email: string;
  readonly password: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
}

/** Corps de la connexion. */
export interface LoginRequest {
  readonly email: string;
  readonly password: string;
}

/** Réponse d'authentification (inscription / login / me). */
export interface AuthResponse {
  readonly user: UserDto;
}

/** Compte tel que listé dans la page comptes (réservé `bureau-admin`). */
export interface AccountDto {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  /** Années révolues, calculé à la lecture, jamais stocké. */
  readonly age: number;
  readonly licenceNumber: number | null;
  readonly categoryId: string | null;
  readonly teamIds: readonly string[];
  readonly roles: readonly Role[];
  readonly diplomas: readonly DiplomaCode[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** `PUT /users/:id` : remplacement complet des champs éditables. */
export interface UpdateAccountRequest {
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly licenceNumber: number | null;
  readonly categoryId: string | null;
  readonly teamIds: readonly string[];
  readonly roles: readonly Role[];
}

/** Compte tel que vu par un `officiel-admin` sans `bureau-admin` : périmètre réduit aux officiels et à leurs diplômes. */
export interface OfficialAccountDto {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly diplomas: readonly DiplomaCode[];
}

/** `PUT /users/:id/diplomas` : remplacement complet — seul chemin d'écriture des diplômes. */
export interface UpdateDiplomasRequest {
  readonly diplomas: readonly DiplomaCode[];
}

/** `GET /users`, projeté selon l'appelant (`bureau-admin` : tout ; sinon les officiels). */
export type UsersListResponse =
  | { readonly scope: 'all'; readonly accounts: readonly AccountDto[] }
  | {
      readonly scope: 'officiels';
      readonly accounts: readonly OfficialAccountDto[];
    };
