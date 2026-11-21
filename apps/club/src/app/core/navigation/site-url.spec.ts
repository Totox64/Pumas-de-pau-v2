import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { SITE_URL } from './site-url';

function siteUrlOn(hostname: string): string {
  TestBed.configureTestingModule({
    providers: [{ provide: DOCUMENT, useValue: { location: { hostname } } }],
  });
  return TestBed.inject(SITE_URL);
}

describe('SITE_URL — adresse de la vitrine vue de l’espace club', () => {
  it('en prod : la vitrine sans le sous-domaine club', () => {
    expect(siteUrlOn('club.pumasdepau.com')).toBe('https://pumasdepau.com');
  });

  it('en local : le serveur de dev de la vitrine', () => {
    expect(siteUrlOn('localhost')).toBe('http://localhost:4201');
  });
});
