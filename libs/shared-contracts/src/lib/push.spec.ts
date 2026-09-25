import { estAbonnementPushValide, PUSH_ERROR_CODES } from './push';

describe('estAbonnementPushValide', () => {
  const valide = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    p256dh: 'BPk',
    auth: 'aBc',
  };

  it('accepte un abonnement complet en https', () => {
    expect(estAbonnementPushValide(valide)).toBe(true);
  });

  it.each([
    ['endpoint http', { ...valide, endpoint: 'http://x.fr/a' }],
    ['endpoint non URL', { ...valide, endpoint: 'pas-une-url' }],
    ['p256dh vide', { ...valide, p256dh: '' }],
    ['auth vide', { ...valide, auth: '' }],
    ['non objet', 'texte'],
    ['null', null],
  ])('refuse : %s', (_nom, body) => {
    expect(estAbonnementPushValide(body)).toBe(false);
  });
});

describe('PUSH_ERROR_CODES', () => {
  it('expose des codes stables', () => {
    expect(PUSH_ERROR_CODES.SUBSCRIPTION_NOT_FOUND).toBe(
      'PUSH_SUBSCRIPTION_NOT_FOUND',
    );
    expect(PUSH_ERROR_CODES.VALIDATION_ERROR).toBe('VALIDATION_ERROR');
  });
});
