import { isValidPhone, parseGuardian, parseGuardians } from './profile';

describe('profil : contacts de responsables', () => {
  it('parseGuardian normalise les vides en null et exige téléphone ou email', () => {
    expect(
      parseGuardian({
        firstName: ' Ana ',
        lastName: 'Lopez',
        phone: '06 12 34 56 78',
        email: '',
      }),
    ).toEqual({
      firstName: 'Ana',
      lastName: 'Lopez',
      phone: '06 12 34 56 78',
      email: null,
    });
    expect(
      parseGuardian({
        firstName: 'Ana',
        lastName: 'Lopez',
        phone: '  ',
        email: ' ',
      }),
    ).toBeNull();
    expect(
      parseGuardian({
        firstName: '',
        lastName: 'Lopez',
        phone: '0612345678',
        email: null,
      }),
    ).toBeNull();
    expect(
      parseGuardian({
        firstName: 'Ana',
        lastName: 'Lopez',
        phone: null,
        email: 'pas-un-email',
      }),
    ).toBeNull();
  });

  it('parseGuardian stocke l’email du contact normalisé', () => {
    expect(
      parseGuardian({
        firstName: 'Ana',
        lastName: 'Lopez',
        phone: null,
        email: ' Ana@X.fr ',
      }),
    ).toEqual({
      firstName: 'Ana',
      lastName: 'Lopez',
      phone: null,
      email: 'ana@x.fr',
    });
  });

  it('isValidPhone : +33 6 12 34 56 78 ok, 12345 et abc refusés, 21 caractères refusés', () => {
    expect(isValidPhone('+33 6 12 34 56 78')).toBe(true);
    expect(isValidPhone('06.12.34.56.78')).toBe(true);
    expect(isValidPhone('12345')).toBe(false);
    expect(isValidPhone('06 12 ab 56 78')).toBe(false);
    expect(isValidPhone('0'.repeat(21))).toBe(false);
  });

  it('parseGuardians : 0 à 2 contacts, 3 refusés, non-tableau refusé', () => {
    const g = {
      firstName: 'A',
      lastName: 'B',
      phone: '0612345678',
      email: null,
    };
    expect(parseGuardians([])).toEqual([]);
    expect(parseGuardians([g, g])).toHaveLength(2);
    expect(parseGuardians([g, g, g])).toBeNull();
    expect(parseGuardians('x')).toBeNull();
    expect(parseGuardians([g, { ...g, firstName: '' }])).toBeNull();
  });
});
