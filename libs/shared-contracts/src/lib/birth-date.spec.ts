import {
  MIGRATED_BIRTH_DATE,
  MIGRATED_LAST_NAME,
  ageAt,
  isMigratedIdentity,
  isMinorAt,
  validBirthDate,
} from './birth-date';

const NOW = new Date('2026-09-06T12:00:00Z');

describe('birth-date (module neutre partagé auth ↔ référentiel)', () => {
  it('calcule l’âge en années révolues', () => {
    expect(ageAt('1998-03-14', NOW)).toBe(28);
    expect(ageAt('2011-11-28', NOW)).toBe(14);
    expect(ageAt('2008-09-07', NOW)).toBe(17); // anniversaire demain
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

  it('repère une identité migrée par valeur de remplacement', () => {
    expect(isMigratedIdentity({ lastName: MIGRATED_LAST_NAME, birthDate: '1990-01-01' })).toBe(true);
    expect(isMigratedIdentity({ lastName: 'Bidegain', birthDate: MIGRATED_BIRTH_DATE })).toBe(true);
    expect(isMigratedIdentity({ lastName: 'Bidegain', birthDate: '1987-07-02' })).toBe(false);
  });
});
