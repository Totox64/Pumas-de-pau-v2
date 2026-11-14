import { passwordResetUrl } from './password-reset';

describe('passwordResetUrl', () => {
  it('construit le lien de réinitialisation', () => {
    expect(passwordResetUrl('https://club.pumasdepau.com', 'abc_-123')).toBe(
      'https://club.pumasdepau.com/nouveau-mot-de-passe?jeton=abc_-123',
    );
  });
});
