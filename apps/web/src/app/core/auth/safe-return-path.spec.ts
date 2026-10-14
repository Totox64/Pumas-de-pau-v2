import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import {
  RETURN_QUERY_PARAM,
  loginRedirect,
  safeReturnPath,
} from './safe-return-path';

describe('safeReturnPath', () => {
  it.each([
    '/comptes?filtre=sans-role',
    '/profil',
    '/',
    '/a%20b',
    '/%C3%A9quipe',
    '/comptes?q=(x)',
  ])('accepte le chemin interne %s', (value) => {
    expect(safeReturnPath(value)).toBe(value);
  });

  it.each([
    null,
    '',
    '//evil.com',
    '/\\evil.com',
    '/%2F%2Fevil.com',
    '/%2F%2Fevil.com?x=1',
    '/%5Cevil.com',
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
    '/x%C2%80',
    '/x%C2%85',
    '/x%C2%9F',
    '/x%E2%80%A8',
    '/x%E2%80%A9',
    '/x\u0085',
    '/x\u2028',
    '/(login)',
    '/(register)',
    '/(login//x:y)',
    '/%28login%29',
    '/comptes(aux:login)',
    '/x%3F(aux:login)',
    '/x%23(login)',
  ])('refuse %j et renvoie /', (value) => {
    expect(safeReturnPath(value)).toBe('/');
  });
});

describe('loginRedirect', () => {
  const router = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    return TestBed.inject(Router);
  };

  it('expose le nom du paramètre retour', () => {
    expect(RETURN_QUERY_PARAM).toBe('retour');
  });

  it('renvoie /login sans retour pour /', () => {
    const r = router();
    expect(r.serializeUrl(loginRedirect(r, '/'))).toBe('/login');
  });

  it('renvoie /login?retour=<url> pour une autre URL', () => {
    const r = router();
    expect(r.serializeUrl(loginRedirect(r, '/comptes?filtre=sans-role'))).toBe(
      '/login?retour=%2Fcomptes%3Ffiltre%3Dsans-role',
    );
  });
});
