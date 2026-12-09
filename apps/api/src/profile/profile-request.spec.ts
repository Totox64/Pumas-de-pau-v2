import { parseUpdateProfile } from './profile-request';

const valid = {
  firstName: ' Sophie ',
  lastName: 'Bidegain',
  birthDate: '1987-07-02',
  email: ' Sophie@X.fr ',
};

describe('parseUpdateProfile', () => {
  it('normalise noms et email, ignore les champs hors liste', () => {
    expect(
      parseUpdateProfile({
        ...valid,
        roles: ['bureau-admin'],
        licenceNumber: 1,
        teamIds: ['t1'],
      }),
    ).toEqual({
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
      email: 'sophie@x.fr',
    });
  });

  it('conserve currentPassword quand c’est une chaîne', () => {
    expect(
      parseUpdateProfile({ ...valid, currentPassword: 'secret' }),
    ).toMatchObject({ currentPassword: 'secret' });
  });

  it('groupe des coordonnées absent : pas de clé contactDetails', () => {
    expect(parseUpdateProfile(valid)).not.toHaveProperty('contactDetails');
  });

  it('groupe des coordonnées valide : normalisé', () => {
    expect(
      parseUpdateProfile({
        ...valid,
        contactDetails: {
          phone: '06 45 21 78 90',
          address: {
            street: ' 12 rue des Pyrénées ',
            postalCode: '64000',
            city: 'Pau',
          },
          enteredContacts: [
            { name: ' Jean Bidegain ', phone: '06.12.34.56.78' },
          ],
        },
      })?.contactDetails,
    ).toEqual({
      phone: '0645217890',
      address: {
        street: '12 rue des Pyrénées',
        postalCode: '64000',
        city: 'Pau',
      },
      enteredContacts: [{ name: 'Jean Bidegain', phone: '0612345678' }],
    });
  });

  it.each([
    [
      'coordonnées invalides',
      {
        ...valid,
        contactDetails: { phone: '123', address: null, enteredContacts: [] },
      },
    ],
    ['coordonnées non-objet', { ...valid, contactDetails: 'x' }],
    ['corps absent', null],
    ['corps non-objet', 'x'],
    ['prénom vide', { ...valid, firstName: '  ' }],
    ['nom absent', { ...valid, lastName: undefined }],
    ['date invalide', { ...valid, birthDate: '2015-02-30' }],
    ['email invalide', { ...valid, email: 'pas-un-email' }],
    ['currentPassword non-chaîne', { ...valid, currentPassword: 42 }],
    ['currentPassword null', { ...valid, currentPassword: null }],
  ])('refuse : %s', (_label, body) => {
    expect(parseUpdateProfile(body)).toBeNull();
  });
});
