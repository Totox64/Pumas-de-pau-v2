import { yearsAgo } from '../testing/family-seed';
import { parseChildIdentity } from './child-request';

describe('parseChildIdentity', () => {
  const birthDate = yearsAgo(10);

  it('rogne les noms et ignore tout champ hors identité', () => {
    expect(
      parseChildIdentity({
        firstName: ' Lola ',
        lastName: ' Etcheverry',
        birthDate,
        email: 'lola@x.fr',
        roles: ['bureau-admin'],
        licenceNumber: 12,
      }),
    ).toEqual({ firstName: 'Lola', lastName: 'Etcheverry', birthDate });
  });

  it.each([
    ['un corps absent', null],
    ['un prénom vide', { firstName: '  ', lastName: 'E', birthDate }],
    ['un nom manquant', { firstName: 'L', birthDate }],
    [
      'une date invalide',
      { firstName: 'L', lastName: 'E', birthDate: '2015-02-30' },
    ],
  ])('refuse %s', (_label, body) => {
    expect(parseChildIdentity(body)).toBeNull();
  });
});
