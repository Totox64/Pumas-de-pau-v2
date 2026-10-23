import {
  adultBirthDateCutoff,
  ageAt,
  isMinorAt,
  validBirthDate,
} from './birth-date';

const NOW = new Date('2026-09-06T12:00:00Z');

describe('birth-date (module neutre partagé auth ↔ référentiel)', () => {
  it('adultBirthDateCutoff coïncide avec isMinorAt, y compris le jour des 18 ans', () => {
    const now = new Date('2026-10-19T10:00:00Z');
    expect(adultBirthDateCutoff(now)).toBe('2008-10-19');
    expect(isMinorAt('2008-10-19', now)).toBe(false);
    expect(isMinorAt('2008-10-20', now)).toBe(true);
  });

  it('calcule l’âge en années révolues', () => {
    expect(ageAt('1998-03-14', NOW)).toBe(28);
    expect(ageAt('2011-11-28', NOW)).toBe(14);
    expect(ageAt('2008-09-07', NOW)).toBe(17); // birthday tomorrow
  });

  it('compte l’âge à la date du club (Europe/Paris), pas à la date UTC', () => {
    // 2026-09-06T22:30Z is already 7 September at 00:30 in Paris: the 18th birthday.
    const parisMidnightPast = new Date('2026-09-06T22:30:00Z');
    expect(ageAt('2008-09-07', parisMidnightPast)).toBe(18);
    expect(isMinorAt('2008-09-07', parisMidnightPast)).toBe(false);
    expect(ageAt('2008-09-07', new Date('2026-09-06T21:59:00Z'))).toBe(17);
  });

  it('accepte une naissance le jour même du club, refuse le lendemain', () => {
    const parisMidnightPast = new Date('2026-09-06T22:30:00Z');
    expect(validBirthDate('2026-09-07', parisMidnightPast)).toBe('2026-09-07');
    expect(validBirthDate('2026-09-08', parisMidnightPast)).toBeNull();
  });

  it('dérive le statut mineur', () => {
    expect(isMinorAt('2011-11-28', NOW)).toBe(true);
    expect(isMinorAt('1998-03-14', NOW)).toBe(false);
  });

  it('valide une date ISO plausible et rejette le reste', () => {
    expect(validBirthDate('1987-07-02', NOW)).toBe('1987-07-02');
    expect(validBirthDate('02/07/1987', NOW)).toBeNull();
    expect(validBirthDate('2015-02-30', NOW)).toBeNull();
    expect(validBirthDate('2030-01-01', NOW)).toBeNull();
    expect(validBirthDate('0001-01-01', NOW)).toBeNull();
    expect(validBirthDate(42, NOW)).toBeNull();
  });
});
