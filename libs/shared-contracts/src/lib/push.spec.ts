import {
  estAbonnementPushValide,
  estRequeteEndpointPush,
  PUSH_ERROR_CODES,
} from './push';

describe('estAbonnementPushValide', () => {
  const valide = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    p256dh: 'BPk',
    auth: 'aBc',
  };

  it('accepte un abonnement complet en https', () => {
    expect(estAbonnementPushValide(valide)).toBe(true);
  });

  it('accepte des clés base64url avec `_`/`-` (sans padding)', () => {
    expect(
      estAbonnementPushValide({
        ...valide,
        p256dh: 'BPk_-9a',
        auth: 'aBc_-1',
      }),
    ).toBe(true);
  });

  it.each([
    ['endpoint http', { ...valide, endpoint: 'http://x.fr/a' }],
    ['endpoint non URL', { ...valide, endpoint: 'pas-une-url' }],
    ['p256dh vide', { ...valide, p256dh: '' }],
    ['auth vide', { ...valide, auth: '' }],
    ['p256dh avec `+` (base64 non-url)', { ...valide, p256dh: 'B+k' }],
    ['p256dh avec `/` (base64 non-url)', { ...valide, p256dh: 'B/k' }],
    ['auth avec un espace', { ...valide, auth: 'a c' }],
    ['p256dh avec padding `=`', { ...valide, p256dh: 'BPk=' }],
    ['non objet', 'texte'],
    ['null', null],
  ])('refuse : %s', (_nom, body) => {
    expect(estAbonnementPushValide(body)).toBe(false);
  });
});

describe('estRequeteEndpointPush', () => {
  it('accepte un endpoint https', () => {
    expect(estRequeteEndpointPush({ endpoint: 'https://p.s/1' })).toBe(true);
  });

  it.each([
    ['endpoint http', { endpoint: 'http://p.s/1' }],
    ['endpoint non URL', { endpoint: 'pas-une-url' }],
    ['endpoint manquant', {}],
    ['non objet', 'texte'],
    ['null', null],
  ])('refuse : %s', (_nom, body) => {
    expect(estRequeteEndpointPush(body)).toBe(false);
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
