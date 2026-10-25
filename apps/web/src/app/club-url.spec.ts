import { clubUrlFor, LOCAL_CLUB_URL } from './club-url';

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
