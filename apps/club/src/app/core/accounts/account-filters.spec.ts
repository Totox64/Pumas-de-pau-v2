import type { AccountDto } from '@pumas/shared-contracts';
import { EMPTY_CONTACT_DETAILS } from '@pumas/shared-contracts';
import { matchesFilter, matchesSearch, sortAccounts } from './account-filters';

const base: AccountDto = {
  id: '1',
  email: 's.bidegain@example.com',
  firstName: 'Sophie',
  lastName: 'Bidegain',
  birthDate: '1987-07-02',
  age: 39,
  licenceNumber: 98233,
  teamIds: [],
  playedTeamIds: [],
  roles: ['coach', 'officiel'],
  diplomas: [],
  createdAt: '',
  updatedAt: '',
  passwordResetRequestedAt: null,
  passwordResetLinkExpiresAt: null,
  contactDetails: EMPTY_CONTACT_DETAILS,
  parentIds: [],
  childIds: [],
};
const accented: AccountDto = {
  ...base,
  id: '2',
  email: 'aitor@example.org',
  firstName: 'Aitor',
  lastName: 'Bénésse',
  age: 45,
  licenceNumber: null,
  roles: ['officiel'],
};
const none: AccountDto = {
  ...base,
  id: '3',
  email: 'lucas.etch@example.com',
  firstName: 'Lucas',
  lastName: 'Etchegaray',
  age: 14,
  licenceNumber: null,
  roles: [],
};

describe('account-filters', () => {
  it('recherche sur nom, prénom, email, sans casse ni accents', () => {
    expect(matchesSearch(base, 'BIDEGAIN')).toBe(true);
    expect(matchesSearch(base, 'example')).toBe(true);
    expect(matchesSearch(accented, 'benesse')).toBe(true);
    expect(matchesSearch(base, 'lucas')).toBe(false);
    expect(matchesSearch(base, '')).toBe(true);
  });
  it('la recherche ignore l’email absent', () => {
    const noAccess = { ...base, id: '4', firstName: 'Hugo', email: null };
    expect(matchesSearch(noAccess, 'hugo')).toBe(true);
    expect(matchesSearch(noAccess, 'example')).toBe(false);
  });
  it('filtre par rôle et sans rôle', () => {
    expect(matchesFilter(base, 'tous')).toBe(true);
    expect(matchesFilter(base, 'coach')).toBe(true);
    expect(matchesFilter(base, 'bureau-admin')).toBe(false);
    expect(matchesFilter(none, 'sans-role')).toBe(true);
    expect(matchesFilter(base, 'sans-role')).toBe(false);
  });
  it('« Parent » liste ses porteurs, « Sans rôle » les exclut', () => {
    const parent: AccountDto = { ...base, roles: ['parent'] };
    expect(matchesFilter(parent, 'parent')).toBe(true);
    expect(matchesFilter(base, 'parent')).toBe(false);
    expect(matchesFilter(parent, 'sans-role')).toBe(false);
  });
  it('filtre mot-de-passe-oublie : seuls les comptes avec une demande en attente', () => {
    const pending = {
      ...base,
      passwordResetRequestedAt: '2026-11-14T09:32:00.000Z',
    };
    const noRequest = { ...base, passwordResetRequestedAt: null };
    expect(matchesFilter(pending, 'mot-de-passe-oublie')).toBe(true);
    expect(matchesFilter(noRequest, 'mot-de-passe-oublie')).toBe(false);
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
});
