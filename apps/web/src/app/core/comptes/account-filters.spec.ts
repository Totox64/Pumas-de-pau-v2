import type { AccountDto, OfficialAccountDto } from '@pumas/shared-contracts';
import {
  countSansRole,
  isAccountFilter,
  matchesFilter,
  matchesOfficialSearch,
  matchesSearch,
  sortAccounts,
  sortOfficials,
} from './account-filters';

const base: AccountDto = {
  id: '1',
  email: 's.bidegain@gmail.com',
  firstName: 'Sophie',
  lastName: 'Bidegain',
  birthDate: '1987-07-02',
  age: 39,
  licenceNumber: 98233,
  categoryId: null,
  teamIds: [],
  roles: ['coach', 'joueur'],
  diplomas: [],
  createdAt: '',
  updatedAt: '',
};
const accented: AccountDto = {
  ...base,
  id: '2',
  email: 'aitor@orange.fr',
  firstName: 'Aitor',
  lastName: 'Bénésse',
  age: 45,
  licenceNumber: null,
  roles: ['joueur'],
};
const none: AccountDto = {
  ...base,
  id: '3',
  email: 'lucas.etch@gmail.com',
  firstName: 'Lucas',
  lastName: 'Etchegaray',
  age: 14,
  licenceNumber: null,
  roles: [],
};

describe('account-filters', () => {
  it('recherche sur nom, prénom, email, sans casse ni accents', () => {
    expect(matchesSearch(base, 'BIDEGAIN')).toBe(true);
    expect(matchesSearch(base, 'gmail')).toBe(true);
    expect(matchesSearch(accented, 'benesse')).toBe(true);
    expect(matchesSearch(base, 'lucas')).toBe(false);
    expect(matchesSearch(base, '')).toBe(true);
  });
  it('filtre par rôle et sans rôle', () => {
    expect(matchesFilter(base, 'tous')).toBe(true);
    expect(matchesFilter(base, 'coach')).toBe(true);
    expect(matchesFilter(base, 'bureau-admin')).toBe(false);
    expect(matchesFilter(none, 'sans-role')).toBe(true);
    expect(matchesFilter(base, 'sans-role')).toBe(false);
  });
  it('trie sans muter, nulls en dernier', () => {
    const list = [base, accented, none];
    expect(sortAccounts(list, 'lastName', 'asc').map((a) => a.id)).toEqual([
      '2',
      '1',
      '3',
    ]);
    expect(sortAccounts(list, 'licenceNumber', 'asc').map((a) => a.id)).toEqual(
      ['1', '2', '3'],
    );
    expect(sortAccounts(list, 'age', 'desc')[0].id).toBe('2');
    expect(list[0].id).toBe('1');
  });
  it('compte les comptes sans rôle', () => {
    expect(countSansRole([base, accented, none])).toBe(1);
  });
});

describe('officiels (périmètre officiel-admin)', () => {
  const o = (p: Partial<OfficialAccountDto>): OfficialAccountDto => ({
    id: 'o',
    email: 'o@x.fr',
    firstName: 'Hélène',
    lastName: 'Bidart',
    diplomas: ['AF2'],
    ...p,
  });
  it('matchesOfficialSearch sur nom, prénom, email, sans accents', () => {
    expect(matchesOfficialSearch(o({}), 'helene')).toBe(true);
    expect(matchesOfficialSearch(o({}), 'bid')).toBe(true);
    expect(matchesOfficialSearch(o({}), 'zz')).toBe(false);
  });
  it('sortOfficials par nom puis prénom, sens inversable', () => {
    const list = [
      o({ id: '1', lastName: 'Moreau', firstName: 'Claire' }),
      o({ id: '2', lastName: 'Bidart', firstName: 'Hélène' }),
    ];
    expect(sortOfficials(list, 'lastName', 'asc').map((x) => x.id)).toEqual([
      '2',
      '1',
    ]);
    expect(sortOfficials(list, 'lastName', 'desc').map((x) => x.id)).toEqual([
      '1',
      '2',
    ]);
  });
});

describe('isAccountFilter', () => {
  it('accepte « tous », chaque rôle et « sans-role »', () => {
    for (const v of [
      'tous',
      'joueur',
      'coach',
      'officiel',
      'officiel-admin',
      'bureau-admin',
      'sans-role',
    ]) {
      expect(isAccountFilter(v), v).toBe(true);
    }
  });

  it('refuse tout le reste (null, casse, inconnu, non-chaîne)', () => {
    for (const v of [null, undefined, '', 'Sans-Role', 'admin', 42, {}]) {
      expect(isAccountFilter(v), String(v)).toBe(false);
    }
  });
});
