import {
  clubUrlFor,
  LOCAL_CLUB_URL,
  LOCAL_SITE_URL,
  siteUrlFor,
} from './app-hosts';

describe('clubUrlFor — URL de l’espace club dérivée de l’hôte de la vitrine', () => {
  it('insère "club." juste avant le label pumasdepau (dev)', () => {
    expect(clubUrlFor('dev.pumasdepau.totoshomelab.com')).toBe(
      'https://dev.club.pumasdepau.totoshomelab.com',
    );
  });
  it('idem pour staging', () => {
    expect(clubUrlFor('staging.pumasdepau.totoshomelab.com')).toBe(
      'https://staging.club.pumasdepau.totoshomelab.com',
    );
  });
  it('apex de prod : préfixe club.', () => {
    expect(clubUrlFor('pumasdepau.com')).toBe('https://club.pumasdepau.com');
  });
  it('sans label pumasdepau (localhost, pages.dev) : repli dev-server de la club', () => {
    expect(clubUrlFor('localhost')).toBe(LOCAL_CLUB_URL);
    expect(clubUrlFor('127.0.0.1')).toBe(LOCAL_CLUB_URL);
    expect(clubUrlFor('pumas-web-dev.pages.dev')).toBe(LOCAL_CLUB_URL);
    expect(LOCAL_CLUB_URL).toBe('http://localhost:4200');
  });
});

describe('siteUrlFor — URL de la vitrine dérivée de l’hôte de l’espace club', () => {
  it('retire "club." placé juste avant le label pumasdepau', () => {
    expect(siteUrlFor('dev.club.pumasdepau.totoshomelab.com')).toBe(
      'https://dev.pumasdepau.totoshomelab.com',
    );
    expect(siteUrlFor('staging.club.pumasdepau.totoshomelab.com')).toBe(
      'https://staging.pumasdepau.totoshomelab.com',
    );
    expect(siteUrlFor('club.pumasdepau.com')).toBe('https://pumasdepau.com');
  });
  it('sans "club." juste avant pumasdepau : repli dev-server de la vitrine', () => {
    for (const host of [
      'localhost',
      '127.0.0.1',
      'pumas-club-dev.pages.dev',
      'pumasdepau.com',
    ]) {
      expect(siteUrlFor(host)).toBe(LOCAL_SITE_URL);
    }
    expect(LOCAL_SITE_URL).toBe('http://localhost:4201');
  });
  it('est l’inverse de clubUrlFor', () => {
    for (const host of ['pumasdepau.com', 'dev.pumasdepau.totoshomelab.com']) {
      expect(siteUrlFor(new URL(clubUrlFor(host)).hostname)).toBe(
        `https://${host}`,
      );
    }
  });
});
