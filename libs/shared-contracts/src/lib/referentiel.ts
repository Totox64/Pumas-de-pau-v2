/**
 * Contrat d'API du **référentiel** (catégories / équipes / joueurs) — US-002 —
 * et de sa **projection RGPD mineurs** (US-010) — publié dans
 * `libs/shared-contracts` (frontière DT-013 : `web` et `api` ne partagent QUE
 * via cette lib).
 *
 * Ce fichier est la **source de vérité unique** de :
 * - la forme des DTO internes (rôles autorisés) et publics (non-nominatifs) ;
 * - la **dérivation du statut mineur** (âge < 18, calculé à la lecture) ;
 * - la **règle de projection** « zéro donnée personnelle de joueur en public »,
 *   appliquée **côté API** (DT-006, jamais front-only).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POLITIQUE DE PROJECTION RGPD — **ACTÉE par le PO sur E5 (2026-09-04)**. Point
 * de vérité unique : {@link projectPlayerForCircle} / {@link stripPersonalFields}.
 * Principe **non négociable** : **aucune donnée personnelle/nominative d'AUCUN
 * joueur — majeurs INCLUS — ne franchit l'API vers une surface publique**
 * (arbitrage prudent du stakeholder : l'ancienne hypothèse « majeurs exposés
 * nominativement » est **rejetée**).
 *
 *  1. Données personnelles d'un joueur = {@link PLAYER_PERSONAL_FIELDS}
 *     (`firstName`, `lastName`, `birthDate`). Cette liste **pilote réellement**
 *     l'omission (voir {@link stripPersonalFields} : mécanisme = discours, la
 *     constante n'est pas décorative — finding F-US002-1). `id` (UUID opaque),
 *     `isMinor` (booléen dérivé) et les rattachements structurels n'en sont pas.
 *  2. « Mineur » = âge < {@link MINOR_AGE_THRESHOLD} ans, **dérivé de
 *     `birthDate` à la lecture** (pas un booléen figé qui dériverait dans le temps).
 *  3. **Seuil d'autorisation = `coach-staff`** : à partir de ce cercle, roster
 *     **complet** ({@link PlayerDto}, tous champs). **Strictement en-dessous**
 *     (`public` ET `membre-joueur`) → **tous** les {@link PLAYER_PERSONAL_FIELDS}
 *     sont retirés, pour **tout** joueur (majeur comme mineur) : projection
 *     {@link NonPersonalPlayerDto} (aucun nom, aucune date de naissance).
 *  4. **Surface publique = agrégat non-nominatif** : l'effectif public expose
 *     l'équipe + un **compte de joueurs** ({@link PublicEffectifDto}), **sans
 *     aucun individu nominatif**. Invariant (finding F-US002-4) : aucune route
 *     publique ne sérialise un `PlayerDto` porteur de champs personnels — couvert
 *     par un test de non-fuite explicite (mineurs ET majeurs).
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { hasCircle } from './auth';
import type { Circle } from './auth';

// ── Statut mineur (US-010) ───────────────────────────────────────────────────

/** Âge (années révolues) à partir duquel un joueur n'est plus mineur. */
export const MINOR_AGE_THRESHOLD = 18;

/**
 * Âge en **années révolues** à la date `now`, à partir d'une date de naissance
 * ISO (`YYYY-MM-DD`). L'anniversaire non encore atteint dans l'année ne compte pas.
 */
export function ageAt(birthDate: string, now: Date = new Date()): number {
  const birth = new Date(birthDate);
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const monthDelta = now.getUTCMonth() - birth.getUTCMonth();
  const dayDelta = now.getUTCDate() - birth.getUTCDate();
  if (monthDelta < 0 || (monthDelta === 0 && dayDelta < 0)) {
    age -= 1;
  }
  return age;
}

/** Vrai si le joueur est **mineur** (âge < seuil) à la date `now`. */
export function isMinorAt(birthDate: string, now: Date = new Date()): boolean {
  return ageAt(birthDate, now) < MINOR_AGE_THRESHOLD;
}

/**
 * Champs considérés comme **données personnelles** d'un joueur (classification
 * RGPD — hypothèse 1). `id` et `isMinor` en sont volontairement exclus.
 */
export const PLAYER_PERSONAL_FIELDS = [
  'firstName',
  'lastName',
  'birthDate',
] as const;

/** Un des champs personnels d'un joueur. */
export type PlayerPersonalField = (typeof PLAYER_PERSONAL_FIELDS)[number];

// ── DTO internes (cercles autorisés) ────────────────────────────────────────

/** Catégorie du club (ex. jeunes, séniors, féminines). */
export interface CategoryDto {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Équipe rattachée à une catégorie. */
export interface TeamDto {
  readonly id: string;
  readonly categoryId: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Joueur — **représentation interne complète** (rôles autorisés uniquement).
 * Contient les données personnelles ; `isMinor` est **dérivé** de `birthDate`
 * à la lecture (US-010). N'est **jamais** servie telle quelle au `public`.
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

/** Effectif complet d'une équipe (rôles autorisés). */
export interface EffectifDto {
  readonly team: TeamDto;
  readonly players: readonly PlayerDto[];
}

// ── DTO non-nominatifs / publics ─────────────────────────────────────────────

/**
 * Représentation **non-nominative** d'un joueur pour un cercle non autorisé
 * (`public` / `membre-joueur`) : c'est exactement {@link PlayerDto} **privé de
 * tous** ses {@link PLAYER_PERSONAL_FIELDS} (aucun nom, aucune date de naissance).
 * Type dérivé par `Omit` pour que l'ajout d'un futur champ personnel à la liste
 * le retire **automatiquement** ici (mécanisme piloté par la constante).
 */
export type NonPersonalPlayerDto = Omit<PlayerDto, PlayerPersonalField>;

/** Équipe telle qu'exposée au `public` (aucune donnée personnelle). */
export interface PublicTeamDto {
  readonly id: string;
  readonly categoryId: string;
  readonly name: string;
}

/**
 * Effectif **public** d'une équipe : **agrégat non-nominatif** (décision PO E5).
 * Expose l'équipe et le **nombre de joueurs** — **aucun individu nominatif**,
 * ni pour un majeur ni pour un mineur.
 */
export interface PublicEffectifDto {
  readonly team: PublicTeamDto;
  readonly playerCount: number;
}

// ── Projection RGPD (point de vérité unique — DT-006, côté API) ──────────────

/**
 * Retire d'un joueur **tous** les {@link PLAYER_PERSONAL_FIELDS} (finding
 * F-US002-1 : la constante **pilote** l'omission — mécanisme, pas décor).
 * Renvoie une projection {@link NonPersonalPlayerDto} sans nom ni date de
 * naissance. Ajouter un champ à la constante le retire ici sans autre changement.
 */
export function stripPersonalFields(player: PlayerDto): NonPersonalPlayerDto {
  const copy: Record<string, unknown> = { ...player };
  for (const field of PLAYER_PERSONAL_FIELDS) {
    delete copy[field];
  }
  return copy as NonPersonalPlayerDto;
}

/** Réduit une équipe interne à sa représentation publique. */
export function toPublicTeam(team: TeamDto): PublicTeamDto {
  return { id: team.id, categoryId: team.categoryId, name: team.name };
}

/**
 * Projette **un** joueur selon le cercle du demandeur (point de vérité unique).
 *
 * - Cercle **≥ `coach-staff`** : représentation interne complète (mineurs inclus).
 * - Cercle **< `coach-staff`** (`public` / `membre-joueur`) : projection
 *   **non-nominative** — **tous** les champs personnels sont retirés, pour
 *   **tout** joueur (majeur comme mineur). Aucun nom/date de naissance émis.
 */
export function projectPlayerForCircle(
  player: PlayerDto,
  circle: Circle
): PlayerDto | NonPersonalPlayerDto {
  if (hasCircle(circle, 'coach-staff')) {
    return player;
  }
  return stripPersonalFields(player);
}

/**
 * Projette un **effectif** (liste de joueurs) selon le cercle, joueur par joueur
 * via {@link projectPlayerForCircle} : roster complet pour `coach-staff` et
 * au-dessus, projection **non-nominative** (sans champs personnels) en-dessous.
 */
export function projectEffectifForCircle(
  players: readonly PlayerDto[],
  circle: Circle
): PlayerDto[] | NonPersonalPlayerDto[] {
  if (hasCircle(circle, 'coach-staff')) {
    return [...players];
  }
  return players.map(stripPersonalFields);
}

/**
 * Construit l'**effectif public** (agrégat non-nominatif — décision PO E5) :
 * l'équipe projetée + le **nombre de joueurs**. **Aucun individu** n'est
 * sérialisé, donc aucune donnée personnelle (de qui que ce soit) ne peut fuir.
 */
export function projectPublicEffectif(
  team: TeamDto,
  players: readonly PlayerDto[]
): PublicEffectifDto {
  return { team: toPublicTeam(team), playerCount: players.length };
}

// ── Codes d'erreur du référentiel ────────────────────────────────────────────

/** Codes d'erreur stables du référentiel (consommés par le front via le code). */
export const REFERENTIEL_ERROR_CODES = {
  /** Corps de requête invalide (champ manquant / format). */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** Ressource cible introuvable. */
  NOT_FOUND: 'NOT_FOUND',
  /** Opération en conflit (ex. suppression d'une catégorie encore référencée). */
  CONFLICT: 'CONFLICT',
} as const;

/** Union des codes d'erreur du référentiel. */
export type ReferentielErrorCode =
  (typeof REFERENTIEL_ERROR_CODES)[keyof typeof REFERENTIEL_ERROR_CODES];

// ── Corps de requêtes (écriture, réservée bureau-admin) ──────────────────────

/** Création / mise à jour d'une catégorie. */
export interface CategoryInput {
  readonly name: string;
}

/** Création d'une équipe. */
export interface CreateTeamInput {
  readonly categoryId: string;
  readonly name: string;
}

/** Mise à jour d'une équipe (champs optionnels). */
export interface UpdateTeamInput {
  readonly categoryId?: string;
  readonly name?: string;
}

/** Création d'un joueur (rattachement d'équipe optionnel dès la création). */
export interface CreatePlayerInput {
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly teamId?: string | null;
}

/** Mise à jour d'un joueur (champs optionnels). */
export interface UpdatePlayerInput {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly birthDate?: string;
  readonly teamId?: string | null;
}

/** Rattachement d'un joueur à une équipe (ou détachement avec `null`). */
export interface AssignPlayerTeamInput {
  readonly teamId: string | null;
}
