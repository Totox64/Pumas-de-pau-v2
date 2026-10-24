import { SOCIAL_ERROR_CODES, SOCIAL_TITLE_MAX_LENGTH } from './social';

describe('contrat du relais des réseaux sociaux', () => {
  it('borne le titre à 80 caractères', () => {
    expect(SOCIAL_TITLE_MAX_LENGTH).toBe(80);
  });

  it('expose un code stable par cas d’indisponibilité', () => {
    expect(SOCIAL_ERROR_CODES.NOT_CONFIGURED).toBe('SOCIAL_NOT_CONFIGURED');
    expect(SOCIAL_ERROR_CODES.UPSTREAM_UNAVAILABLE).toBe(
      'SOCIAL_UPSTREAM_UNAVAILABLE',
    );
  });
});
