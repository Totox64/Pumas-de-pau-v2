/**
 * Contrat d'authentification & d'autorisation partagé front (`apps/web`) ↔
 * back (`apps/api`) — publié dans `libs/shared-contracts` (frontière DT-013 :
 * `web` et `api` ne partagent QUE via cette lib).
 *
 * Source de vérité unique des **4 cercles de droits** (DF-001), des DTO d'auth
 * et des **codes d'erreur** consommés par US001-FRONT. L'autorisation reste
 * appliquée **côté serveur** (DT-006) : ce contrat ne fait qu'aligner les types.
 */

/**
 * Les **4 cercles de droits** (DF-001), ordonnés par privilège **croissant**.
 *
 * - `public` : visiteur **non authentifié** — cercle **implicite** (jamais
 *   stocké en base), c'est l'absence de session.
 * - `membre-joueur` / `coach-staff` / `bureau-admin` : cercles **connectés**,
 *   portés par le compte (cf. {@link ASSIGNABLE_CIRCLES}).
 */
export const CIRCLES = [
  'public',
  'membre-joueur',
  'coach-staff',
  'bureau-admin',
] as const;

/** Un des 4 cercles de droits (DF-001). */
export type Circle = (typeof CIRCLES)[number];

/**
 * Cercles **attribuables à un compte** par le `bureau-admin` (DT-005). Exclut
 * `public`, qui est l'état non authentifié et non un rôle stocké.
 */
export const ASSIGNABLE_CIRCLES = [
  'membre-joueur',
  'coach-staff',
  'bureau-admin',
] as const;

/** Cercle stockable sur un compte (sous-ensemble connecté des cercles). */
export type AssignableCircle = (typeof ASSIGNABLE_CIRCLES)[number];

/**
 * Rang de privilège de chaque cercle. Un rang **supérieur ou égal** au minimum
 * requis accorde l'accès (cf. {@link hasCircle}) : un `bureau-admin` accède à ce
 * qu'un `coach-staff` peut voir, mais pas l'inverse.
 */
export const CIRCLE_RANK: Readonly<Record<Circle, number>> = {
  'public': 0,
  'membre-joueur': 1,
  'coach-staff': 2,
  'bureau-admin': 3,
};

/** Garde de type : `value` est-il un des 4 cercles ? */
export function isCircle(value: unknown): value is Circle {
  return typeof value === 'string' && (CIRCLES as readonly string[]).includes(value);
}

/** Garde de type : `value` est-il un cercle **attribuable** à un compte ? */
export function isAssignableCircle(value: unknown): value is AssignableCircle {
  return (
    typeof value === 'string' &&
    (ASSIGNABLE_CIRCLES as readonly string[]).includes(value)
  );
}

/**
 * Vrai si `userCircle` satisfait l'exigence minimale `required` (rang ≥ requis).
 * C'est la règle d'autorisation hiérarchique appliquée par le middleware serveur.
 */
export function hasCircle(userCircle: Circle, required: Circle): boolean {
  return CIRCLE_RANK[userCircle] >= CIRCLE_RANK[required];
}

/** Codes d'erreur d'auth stables, consommés par le front pour ses messages. */
export const AUTH_ERROR_CODES = {
  /** Identifiants invalides (email inconnu ou mot de passe erroné). */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /** Email déjà utilisé à l'inscription. */
  EMAIL_ALREADY_USED: 'EMAIL_ALREADY_USED',
  /** Aucune session valide (accès à une ressource protégée). */
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  /** Session valide mais cercle insuffisant pour la ressource. */
  FORBIDDEN: 'FORBIDDEN',
  /** Corps de requête invalide (champ manquant / format). */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** Compte cible introuvable (attribution de rôle). */
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  /** Rôle demandé non attribuable. */
  INVALID_ROLE: 'INVALID_ROLE',
} as const;

/** Union des codes d'erreur d'auth. */
export type AuthErrorCode =
  (typeof AUTH_ERROR_CODES)[keyof typeof AUTH_ERROR_CODES];

// L'enveloppe d'erreur `ErrorResponse` n'est plus définie ici : elle a été
// généralisée et relogée dans le module neutre `./errors` (DT-027), et est
// exposée par le barrel `index.ts` sous le même nom (`export * from
// './lib/errors'`) — aucune casse pour les consommateurs existants qui
// l'importaient via `@pumas/shared-contracts`.

/** Représentation publique d'un utilisateur (jamais de hash ni de sel). */
export interface UserDto {
  readonly id: string;
  readonly email: string;
  readonly role: AssignableCircle;
  readonly createdAt: string;
}

/** Corps de la requête d'inscription (auto-inscription — DT-005). */
export interface RegisterRequest {
  readonly email: string;
  readonly password: string;
}

/** Corps de la requête de connexion. */
export interface LoginRequest {
  readonly email: string;
  readonly password: string;
}

/** Corps de la requête d'attribution de rôle (réservée `bureau-admin`). */
export interface AssignRoleRequest {
  readonly role: AssignableCircle;
}

/** Réponse d'authentification (inscription / login / me). */
export interface AuthResponse {
  readonly user: UserDto;
}
