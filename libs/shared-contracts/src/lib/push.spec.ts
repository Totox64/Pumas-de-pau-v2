import {
  isPushEndpointRequest,
  isValidPushEndpoint,
  isValidPushSubscription,
  PUSH_AUTH_LENGTH,
  PUSH_ENDPOINT_MAX_LENGTH,
  PUSH_ERROR_CODES,
  PUSH_P256DH_LENGTH,
} from './push';

/** Clés aux tailles exactes d'un vrai navigateur (65 et 16 octets). */
const P256DH = 'B' + 'a'.repeat(PUSH_P256DH_LENGTH - 1);
const AUTH = 'c'.repeat(PUSH_AUTH_LENGTH);

describe('tailles des clés et de l’endpoint', () => {
  it('p256dh = 87 caractères base64url (65 octets), auth = 22 (16 octets), endpoint ≤ 2048', () => {
    expect(PUSH_P256DH_LENGTH).toBe(87);
    expect(PUSH_AUTH_LENGTH).toBe(22);
    expect(PUSH_ENDPOINT_MAX_LENGTH).toBe(2048);
  });
});

describe('isValidPushEndpoint (liste blanche des push services)', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc:APA91b',
    'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
    'https://wns2-par02p.notify.windows.com/w/?token=BQYAAA',
    'https://web.push.apple.com/QGuQyavXutnMH',
  ])('accepte %s', (endpoint) => {
    expect(isValidPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    ['http (pas https)', 'http://fcm.googleapis.com/fcm/send/abc'],
    ['non URL', 'pas-une-url'],
    ['hôte hors liste', 'https://push.example.com/abc'],
    ['suffixe sans frontière de point', 'https://evilmozilla.com/abc'],
    [
      'suffixe collé sans point',
      'https://evilpush.services.mozilla.com/wpush/v2/x',
    ],
    ['domaine parent seul (joker)', 'https://push.services.mozilla.com/x'],
    ['domaine parent seul (windows)', 'https://notify.windows.com/w/'],
    [
      'hôte autorisé en sous-domaine d’un tiers',
      'https://fcm.googleapis.com.evil.fr/x',
    ],
    ['sous-domaine d’un hôte exact', 'https://x.fcm.googleapis.com/x'],
    ['sous-domaine d’apple exact', 'https://evil.web.push.apple.com/x'],
    ['port explicite', 'https://fcm.googleapis.com:8443/fcm/send/abc'],
    ['identifiants dans l’URL', 'https://u:p@fcm.googleapis.com/fcm/send/a'],
    ['non chaîne', 42],
  ])('refuse : %s', (_nom, endpoint) => {
    expect(isValidPushEndpoint(endpoint)).toBe(false);
  });

  it('borne la longueur de l’endpoint à 2048 caractères', () => {
    const prefixe = 'https://fcm.googleapis.com/fcm/send/';
    const pile =
      prefixe + 'a'.repeat(PUSH_ENDPOINT_MAX_LENGTH - prefixe.length);
    expect(pile).toHaveLength(PUSH_ENDPOINT_MAX_LENGTH);
    expect(isValidPushEndpoint(pile)).toBe(true);
    expect(isValidPushEndpoint(pile + 'a')).toBe(false);
  });
});

describe('isValidPushSubscription', () => {
  const valide = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    p256dh: P256DH,
    auth: AUTH,
  };

  it('accepte un abonnement complet aux tailles exactes', () => {
    expect(isValidPushSubscription(valide)).toBe(true);
  });

  it('accepte des clés base64url avec `_`/`-` (sans padding)', () => {
    expect(
      isValidPushSubscription({
        ...valide,
        p256dh: 'B_-' + 'a'.repeat(PUSH_P256DH_LENGTH - 3),
        auth: '_-' + 'a'.repeat(PUSH_AUTH_LENGTH - 2),
      }),
    ).toBe(true);
  });

  it.each([
    ['endpoint hors liste', { ...valide, endpoint: 'https://p.s/a' }],
    ['endpoint http', { ...valide, endpoint: 'http://fcm.googleapis.com/a' }],
    ['p256dh vide', { ...valide, p256dh: '' }],
    ['auth vide', { ...valide, auth: '' }],
    ['p256dh trop court (86)', { ...valide, p256dh: P256DH.slice(1) }],
    ['p256dh trop long (88)', { ...valide, p256dh: P256DH + 'a' }],
    ['auth trop court (21)', { ...valide, auth: AUTH.slice(1) }],
    ['auth trop long (23)', { ...valide, auth: AUTH + 'a' }],
    [
      'p256dh avec `+` (base64 non-url)',
      { ...valide, p256dh: '+' + P256DH.slice(1) },
    ],
    [
      'p256dh avec `/` (base64 non-url)',
      { ...valide, p256dh: '/' + P256DH.slice(1) },
    ],
    ['auth avec un espace', { ...valide, auth: ' ' + AUTH.slice(1) }],
    ['p256dh avec padding `=`', { ...valide, p256dh: P256DH.slice(1) + '=' }],
    ['non objet', 'texte'],
    ['null', null],
  ])('refuse : %s', (_nom, body) => {
    expect(isValidPushSubscription(body)).toBe(false);
  });
});

describe('isPushEndpointRequest', () => {
  it('accepte un endpoint d’un push service autorisé', () => {
    expect(
      isPushEndpointRequest({ endpoint: 'https://fcm.googleapis.com/fcm/1' }),
    ).toBe(true);
  });

  it.each([
    ['endpoint http', { endpoint: 'http://fcm.googleapis.com/fcm/1' }],
    ['endpoint hors liste', { endpoint: 'https://p.s/1' }],
    ['endpoint non URL', { endpoint: 'pas-une-url' }],
    ['endpoint manquant', {}],
    ['non objet', 'texte'],
    ['null', null],
  ])('refuse : %s', (_nom, body) => {
    expect(isPushEndpointRequest(body)).toBe(false);
  });
});

describe('PUSH_ERROR_CODES', () => {
  it('expose des codes stables', () => {
    expect(PUSH_ERROR_CODES.SUBSCRIPTION_NOT_FOUND).toBe(
      'PUSH_SUBSCRIPTION_NOT_FOUND',
    );
    expect(PUSH_ERROR_CODES.VALIDATION_ERROR).toBe('VALIDATION_ERROR');
    expect(PUSH_ERROR_CODES.TEST_RATE_LIMITED).toBe('PUSH_TEST_RATE_LIMITED');
  });
});
