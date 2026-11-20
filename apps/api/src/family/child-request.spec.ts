import { yearsAgo } from '../testing/family-seed';
import {
  parseChangeEmail,
  parseChildIdentity,
  parseGiveAccess,
  parseRemoveAccess,
} from './child-request';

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

describe('parseGiveAccess', () => {
  it('normalise l’email et ignore tout autre champ', () => {
    expect(
      parseGiveAccess({
        email: ' Lola@X.fr ',
        password: 'password123',
        currentPassword: 'parent-pass',
        roles: ['bureau-admin'],
      }),
    ).toEqual({
      email: 'lola@x.fr',
      password: 'password123',
      currentPassword: 'parent-pass',
    });
  });

  it.each([
    ['un corps absent', null],
    ['un email invalide', { email: 'x', password: 'p', currentPassword: 'c' }],
    ['un mot de passe manquant', { email: 'a@x.fr', currentPassword: 'c' }],
    [
      'un mot de passe actuel non textuel',
      { email: 'a@x.fr', password: 'p', currentPassword: 12 },
    ],
  ])('refuse %s', (_label, body) => {
    expect(parseGiveAccess(body)).toBeNull();
  });
});

describe('parseChangeEmail', () => {
  it('normalise l’email et ignore un mot de passe', () => {
    expect(
      parseChangeEmail({
        email: ' Lola@X.fr',
        currentPassword: 'parent-pass',
        password: 'new-child-pass',
      }),
    ).toEqual({ email: 'lola@x.fr', currentPassword: 'parent-pass' });
  });

  it.each([
    ['un corps absent', null],
    ['un email manquant', { currentPassword: 'c' }],
    ['un mot de passe actuel manquant', { email: 'a@x.fr' }],
  ])('refuse %s', (_label, body) => {
    expect(parseChangeEmail(body)).toBeNull();
  });
});

describe('parseRemoveAccess', () => {
  it('ne garde que le mot de passe actuel', () => {
    expect(
      parseRemoveAccess({ currentPassword: 'parent-pass', email: 'a@x.fr' }),
    ).toEqual({ currentPassword: 'parent-pass' });
  });

  it.each([
    ['un corps absent', null],
    ['un mot de passe actuel manquant', {}],
  ])('refuse %s', (_label, body) => {
    expect(parseRemoveAccess(body)).toBeNull();
  });
});
