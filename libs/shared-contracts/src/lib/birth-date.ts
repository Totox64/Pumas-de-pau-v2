import { clubToday } from './club-time';

/**
 * Shared **birth date** rules (auth and referential): age in completed years
 * and minor status derived on read (never stored), both at the club date
 * (`Europe/Paris`, DT-034), and plausible ISO validation.
 */

/** Age (completed years) from which a person is no longer a minor. */
export const MINOR_AGE_THRESHOLD = 18;

/** Maximum plausible age (guard against aberrations such as year 0001). */
export const MAX_PLAUSIBLE_AGE = 150;

/** Age in completed years at the club date of `now` (birthday not yet reached excluded). */
export function ageAt(birthDate: string, now: Date = new Date()): number {
  const today = clubToday(now);
  let age = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  if (today.slice(5, 10) < birthDate.slice(5, 10)) age -= 1;
  return age;
}

/** True if the person is a minor (age < threshold) at the club date of `now`. */
export function isMinorAt(birthDate: string, now: Date = new Date()): boolean {
  return ageAt(birthDate, now) < MINOR_AGE_THRESHOLD;
}

/**
 * Most recent birth date (ISO `YYYY-MM-DD`) that is already an adult at the
 * club date of `now`: `birthDate <= cutoff` ⇔ `!isMinorAt(birthDate, now)`.
 */
export function adultBirthDateCutoff(now: Date = new Date()): string {
  const today = clubToday(now);
  return `${Number(today.slice(0, 4)) - MINOR_AGE_THRESHOLD}${today.slice(4)}`;
}

/**
 * Validates a plausible ISO `YYYY-MM-DD` birth date: strict format, ISO
 * round-trip (rejects `2015-02-30`), not after the club date, age ≤
 * {@link MAX_PLAUSIBLE_AGE}. Returns the validated value or `null`.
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
  if (value > clubToday(now)) return null;
  const age = ageAt(value, now);
  if (age < 0 || age > MAX_PLAUSIBLE_AGE) return null;
  return value;
}
