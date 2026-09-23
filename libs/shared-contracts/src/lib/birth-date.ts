/**
 * Règles partagées sur les **dates de naissance** (auth et référentiel) :
 * âge en années révolues, statut mineur dérivé à la lecture (jamais stocké),
 * et validation ISO plausible.
 */

/** Âge (années révolues) à partir duquel une personne n'est plus mineure. */
export const MINOR_AGE_THRESHOLD = 18;

/** Âge maximal plausible (garde-fou anti-aberration, ex. an 0001). */
export const MAX_PLAUSIBLE_AGE = 150;

/** Âge en années révolues à la date `now` (anniversaire non atteint exclu). */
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

/** Vrai si la personne est mineure (âge < seuil) à la date `now`. */
export function isMinorAt(birthDate: string, now: Date = new Date()): boolean {
  return ageAt(birthDate, now) < MINOR_AGE_THRESHOLD;
}

/**
 * Valide une date de naissance ISO `YYYY-MM-DD` plausible : format strict,
 * round-trip ISO (rejette `2015-02-30`), pas de date future, âge ≤
 * {@link MAX_PLAUSIBLE_AGE}. Renvoie la valeur validée ou `null`.
 */
export function validBirthDate(
  value: unknown,
  now: Date = new Date(),
): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  if (new Date(time).toISOString().slice(0, 10) !== value) return null;
  if (time > now.getTime()) return null;
  const age = ageAt(value, now);
  if (age < 0 || age > MAX_PLAUSIBLE_AGE) return null;
  return value;
}
