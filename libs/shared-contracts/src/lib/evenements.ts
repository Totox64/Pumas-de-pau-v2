/**
 * Contrat d'API des **événements** sportifs (matchs / entraînements) —
 * spec 2026-09-21, DF-003 (entité Matchs = événement de type `match`) ;
 * besoin en officiels sur les matchs, spec 2026-09-22.
 * Publié dans `libs/shared-contracts` (frontière DT-013).
 *
 * Source de vérité unique de :
 * - la liste des types (`EVENT_TYPES`) et de l'union discriminée `EventDto` ;
 * - le format des dates d'événement : **heure locale du club sans fuseau**,
 *   `YYYY-MM-DDTHH:mm` (Europe/Paris implicite), comparables en texte ;
 * - les règles temporelles partagées front/API (`checkEventTimes`) ;
 * - les codes d'erreur du domaine (DT-027).
 */

import type {
  MatchOfficialsSummaryDto,
  OfficialsRequirement,
} from './officiels';
import type { TeamDto } from './referentiel';

export const EVENT_TYPES = ['match', 'entrainement'] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export function isEventType(value: unknown): value is EventType {
  return (
    typeof value === 'string' &&
    (EVENT_TYPES as readonly string[]).includes(value)
  );
}

interface EventBase {
  readonly id: string;
  readonly teamId: string;
  readonly title: string | null;
  /** `YYYY-MM-DDTHH:mm`, heure locale. */
  readonly startsAt: string;
  /** `YYYY-MM-DDTHH:mm`, heure locale, strictement après `startsAt`. */
  readonly endsAt: string;
  /** `YYYY-MM-DDTHH:mm`, heure locale, ≤ `startsAt`, ou `null`. */
  readonly meetingAt: string | null;
  readonly location: string | null;
  readonly notes: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Match. Le besoin en officiels vit dans le satellite `match_officials` (DT-034 révisée). */
export interface MatchEventDto extends EventBase {
  readonly type: 'match';
  readonly officials: OfficialsRequirement;
  readonly locked: boolean;
  /** UTC, `null` si non verrouillé. */
  readonly lockedAt: string | null;
}

/** Entraînement. */
export interface TrainingEventDto extends EventBase {
  readonly type: 'entrainement';
}

/** Événement, discriminé par `type`. */
export type EventDto = MatchEventDto | TrainingEventDto;

/**
 * Longueurs maximales des champs texte libres, appliquées **serveur et client**
 * (borne défensive : la table `events` a des colonnes `TEXT` non bornées). Titre
 * et lieu sont de courts libellés ; les notes accueillent du texte plus long.
 */
export const EVENT_TEXT_MAX = {
  title: 200,
  location: 200,
  notes: 2000,
} as const;

/**
 * Amplitude maximale (jours inclusifs) d'une fenêtre `GET /events`, borne
 * défensive côté serveur : les vues de l'écran ne dépassent jamais un an, donc
 * un appelant authentifié ne peut demander une plage arbitraire qui chargerait
 * toute la table en mémoire avant le filtrage périmètre. ~13 mois de marge.
 */
export const EVENT_WINDOW_MAX_DAYS = 400;

interface EventInputBase {
  readonly teamId: string;
  readonly title: string | null;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly meetingAt: string | null;
  readonly location: string | null;
  readonly notes: string | null;
}

/** Match : le besoin en officiels est obligatoire (0 × 0 autorisé). */
export interface MatchEventInput extends EventInputBase {
  readonly type: 'match';
  readonly officials: OfficialsRequirement;
}

/** Entraînement : aucun besoin en officiels (un champ `officials` est refusé). */
export interface TrainingEventInput extends EventInputBase {
  readonly type: 'entrainement';
}

/** Corps de création / modification (remplacement complet, nullables explicites), discriminé par `type`. */
export type EventInput = MatchEventInput | TrainingEventInput;

/** Équipe telle que servie par `GET /events/teams` : `editable` = dans le périmètre d'équipes de l'appelant. */
export type EventTeamDto = TeamDto & { readonly editable: boolean };

/** Ligne de `GET /events` : l'événement, ce que l'appelant peut en faire, et le résumé officiels (matchs seulement). */
export interface EventListItemDto {
  readonly event: EventDto;
  readonly editable: boolean;
  readonly officials: MatchOfficialsSummaryDto | null;
}

/** Paramètres de `GET /events` : fenêtre obligatoire (`YYYY-MM-DD`, inclusifs). */
export interface EventsQuery {
  readonly from: string;
  readonly to: string;
  readonly teamId?: string;
  readonly type?: EventType;
}

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function isCalendarDate(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/** Valide une date `YYYY-MM-DD` réelle ; renvoie la valeur ou `null`. */
export function validLocalDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = LOCAL_DATE.exec(value);
  if (!m) return null;
  return isCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))
    ? value
    : null;
}

/** Valide un instant local `YYYY-MM-DDTHH:mm` réel ; renvoie la valeur ou `null`. */
export function validLocalDateTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = LOCAL_DATETIME.exec(value);
  if (!m) return null;
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  if (hour > 23 || minute > 59) return null;
  return isCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))
    ? value
    : null;
}

export type EventTimeError = 'END_NOT_AFTER_START' | 'MEETING_AFTER_START';

/**
 * Règles temporelles (spec § 2) : fin strictement après le début, rendez-vous
 * avant ou égal au début. Comparaison lexicographique : le format est à
 * largeur fixe. Suppose des valeurs déjà validées par `validLocalDateTime`.
 */
export function checkEventTimes(
  startsAt: string,
  endsAt: string,
  meetingAt: string | null,
): EventTimeError | null {
  if (endsAt <= startsAt) return 'END_NOT_AFTER_START';
  if (meetingAt !== null && meetingAt > startsAt) return 'MEETING_AFTER_START';
  return null;
}

/** Codes d'erreur stables du domaine événements. */
export const EVENEMENTS_ERROR_CODES = {
  /** Corps ou paramètres invalides (format, règle temporelle, fenêtre absente). */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** Événement cible introuvable. */
  EVENT_NOT_FOUND: 'EVENT_NOT_FOUND',
  /** Équipe référencée introuvable. */
  NOT_FOUND: 'NOT_FOUND',
  /** Équipe hors du périmètre de l'appelant (coach non rattaché). */
  TEAM_FORBIDDEN: 'TEAM_FORBIDDEN',
  /** Match verrouillé : réponse, re-verrouillage, changement de besoin/type, suppression refusés. */
  MATCH_LOCKED: 'MATCH_LOCKED',
  /** Match commencé : réponse refusée. */
  MATCH_STARTED: 'MATCH_STARTED',
  /** Présent demandé sur un poste où l'appelant n'est pas éligible. */
  NOT_ELIGIBLE: 'NOT_ELIGIBLE',
  /** Route `/officiels*` appelée sur un entraînement. */
  NOT_A_MATCH: 'NOT_A_MATCH',
} as const;

export type EvenementsErrorCode =
  (typeof EVENEMENTS_ERROR_CODES)[keyof typeof EVENEMENTS_ERROR_CODES];
