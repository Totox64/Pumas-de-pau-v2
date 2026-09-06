import type { AccountDto } from '@pumas/shared-contracts';
import { countACompleter, countSansRole, matchesFilter, matchesSearch, sortAccounts } from './account-filters';

const base: AccountDto = {
  id: '1', email: 's.bidegain@gmail.com', firstName: 'Sophie', lastName: 'Bidegain', birthDate: '1987-07-02',
  age: 39, licenceNumber: 98233, categoryId: null, teamIds: [], roles: ['coach', 'joueur'], createdAt: '', updatedAt: '',
};
const migrated: AccountDto = { ...base, id: '2', email: 'tguillou@orange.fr', firstName: 'tguillou', lastName: 'À compléter', birthDate: '1900-01-01', age: 126, licenceNumber: null, roles: ['joueur'] };
const none: AccountDto = { ...base, id: '3', email: 'lucas.etch@gmail.com', firstName: 'Lucas', lastName: 'Etchegaray', age: 14, licenceNumber: null, roles: [] };

describe('account-filters', () => {
  it('recherche sur nom, prénom, email, sans casse ni accents', () => {
    expect(matchesSearch(base, 'BIDEGAIN')).toBe(true);
    expect(matchesSearch(base, 'gmail')).toBe(true);
    expect(matchesSearch(migrated, 'a completer')).toBe(true);
    expect(matchesSearch(base, 'lucas')).toBe(false);
    expect(matchesSearch(base, '')).toBe(true);
  });
  it('filtre par rôle, sans rôle, à compléter', () => {
    expect(matchesFilter(base, 'tous')).toBe(true);
    expect(matchesFilter(base, 'coach')).toBe(true);
    expect(matchesFilter(base, 'bureau-admin')).toBe(false);
    expect(matchesFilter(none, 'sans-role')).toBe(true);
    expect(matchesFilter(migrated, 'a-completer')).toBe(true);
    expect(matchesFilter(base, 'a-completer')).toBe(false);
  });
  it('trie sans muter, nulls en dernier', () => {
    const list = [base, migrated, none];
    expect(sortAccounts(list, 'lastName', 'asc').map((a) => a.id)).toEqual(['2', '1', '3']);
    expect(sortAccounts(list, 'licenceNumber', 'asc').map((a) => a.id)).toEqual(['1', '2', '3']);
    expect(sortAccounts(list, 'age', 'desc')[0].id).toBe('2');
    expect(list[0].id).toBe('1');
  });
  it('compte les cas à signaler', () => {
    expect(countSansRole([base, migrated, none])).toBe(1);
    expect(countACompleter([base, migrated, none])).toBe(1);
  });
});
