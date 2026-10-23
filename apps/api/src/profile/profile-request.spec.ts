import { parseUpdateProfile } from './profile-request';

const guardian = {
  firstName: 'Paul',
  lastName: 'Bidegain',
  phone: '0612345678',
  email: null,
};

const valid = {
  firstName: ' Sophie ',
  lastName: 'Bidegain',
  birthDate: '1987-07-02',
  email: ' Sophie@X.fr ',
  guardians: [],
};

describe('parseUpdateProfile', () => {
  it('normalise noms et email, ignore les champs hors liste', () => {
    expect(
      parseUpdateProfile({
        ...valid,
        guardians: [guardian],
        roles: ['bureau-admin'],
        licenceNumber: 1,
        teamIds: ['t1'],
      }),
    ).toEqual({
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
      email: 'sophie@x.fr',
      guardians: [guardian],
    });
  });

  it('conserve currentPassword quand c’est une chaîne', () => {
    expect(
      parseUpdateProfile({ ...valid, currentPassword: 'secret' }),
    ).toMatchObject({ currentPassword: 'secret' });
  });

  it.each([
    ['corps absent', null],
    ['corps non-objet', 'x'],
    ['prénom vide', { ...valid, firstName: '  ' }],
    ['nom absent', { ...valid, lastName: undefined }],
    ['date invalide', { ...valid, birthDate: '2015-02-30' }],
    ['email invalide', { ...valid, email: 'pas-un-email' }],
    ['contacts non-tableau', { ...valid, guardians: 'x' }],
    ['contacts absents', { ...valid, guardians: undefined }],
    ['3 contacts', { ...valid, guardians: [guardian, guardian, guardian] }],
    [
      'contact sans téléphone ni email',
      { ...valid, guardians: [{ ...guardian, phone: null }] },
    ],
    ['currentPassword non-chaîne', { ...valid, currentPassword: 42 }],
    ['currentPassword null', { ...valid, currentPassword: null }],
  ])('refuse : %s', (_label, body) => {
    expect(parseUpdateProfile(body)).toBeNull();
  });
});
