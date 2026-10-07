import { safeReturnPath } from './safe-return-path';

describe('safeReturnPath', () => {
  it.each(['/comptes?filtre=sans-role', '/profil', '/'])(
    'accepte le chemin interne %s',
    (value) => {
      expect(safeReturnPath(value)).toBe(value);
    },
  );

  it.each([
    null,
    '',
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    'javascript:alert(1)',
    '/login',
    '/login?retour=/x',
    '/login/',
    '/register',
    '/register?x=1',
    '/login#x',
    '/login;a=b',
    '/%6Cogin',
    '/%6C%6F%67%69%6E?x=1',
    '/%E0%A4%A',
    'comptes',
    '/comptes\n',
    '/a\tb',
  ])('refuse %j et renvoie /', (value) => {
    expect(safeReturnPath(value)).toBe('/');
  });
});
