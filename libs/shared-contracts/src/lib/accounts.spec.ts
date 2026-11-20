import {
  ACCOUNT_FILTERS,
  ACCOUNT_FILTER_QUERY_PARAM,
  accountsUrl,
  isAccountFilter,
  isUnlinkedMinor,
} from './accounts';

describe('filtre mot-de-passe-oublie', () => {
  it('accepte le filtre mot-de-passe-oublie, placé après sans-role', () => {
    expect(isAccountFilter('mot-de-passe-oublie')).toBe(true);
    expect(ACCOUNT_FILTERS.at(-1)).toBe('mot-de-passe-oublie');
    expect(accountsUrl('mot-de-passe-oublie')).toBe(
      '/comptes?filtre=mot-de-passe-oublie',
    );
  });
});

describe('isAccountFilter', () => {
  it('accepte « tous », chaque rôle et « sans-role »', () => {
    for (const v of [
      'tous',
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
    for (const v of [
      null,
      undefined,
      '',
      'Sans-Role',
      'admin',
      'joueur',
      42,
      {},
    ]) {
      expect(isAccountFilter(v), String(v)).toBe(false);
    }
  });
});

describe('accountsUrl', () => {
  it('construit le lien « sans rôle »', () => {
    expect(accountsUrl('sans-role')).toBe('/comptes?filtre=sans-role');
  });

  it('« tous » renvoie /comptes sans paramètre', () => {
    expect(accountsUrl('tous')).toBe('/comptes');
  });

  it('un rôle donne /comptes?filtre=<rôle>', () => {
    expect(accountsUrl('bureau-admin')).toBe('/comptes?filtre=bureau-admin');
  });

  it('construit le lien avec le nom de paramètre partagé', () => {
    expect(accountsUrl('sans-role')).toContain(
      `${ACCOUNT_FILTER_QUERY_PARAM}=sans-role`,
    );
  });
});

describe('isUnlinkedMinor', () => {
  it('un mineur sans parent est « non relié », pas un mineur relié ni un majeur', () => {
    expect(isUnlinkedMinor({ age: 17, parentIds: [] })).toBe(true);
    expect(isUnlinkedMinor({ age: 17, parentIds: ['p'] })).toBe(false);
    expect(isUnlinkedMinor({ age: 18, parentIds: [] })).toBe(false);
  });
});
