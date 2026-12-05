import {
  EMPTY_CONTACT_DETAILS,
  formatPhone,
  normalizePhone,
  parseContactDetails,
  phoneHref,
  validPostalCode,
} from './contact-details';

describe('normalizePhone', () => {
  it.each([
    ['06 45 21 78 90', '0645217890'],
    ['06.45.21.78.90', '0645217890'],
    ['06-45-21-78-90', '0645217890'],
    ['06 45 21 78 90', '0645217890'],
    ['+33 6 45 21 78 90', '+33645217890'],
    ['+447700900123', '+447700900123'],
  ])('normalise %j en %j', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each([
    '06 45 21 78',
    '6452178900',
    '+1234567',
    '+1234567890123456',
    '0033645217890',
    '00 12 34 56 78',
    '+33 06 45 21 78 90',
    '06 45 21 78 9O',
    '(06) 45 21 78 90',
    '',
  ])('refuse %j', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});

describe('formatPhone', () => {
  it('groupe un numéro français par deux', () => {
    expect(formatPhone('0645217890')).toBe('06 45 21 78 90');
  });

  it('laisse un numéro international inchangé', () => {
    expect(formatPhone('+447700900123')).toBe('+447700900123');
  });
});

describe('phoneHref', () => {
  it('convertit un numéro français en E.164', () => {
    expect(phoneHref('0612345678')).toBe('tel:+33612345678');
  });

  it('garde un numéro international', () => {
    expect(phoneHref('+447700900123')).toBe('tel:+447700900123');
  });
});

describe('validPostalCode', () => {
  it('rogne un code valide', () => {
    expect(validPostalCode(' 64000 ')).toBe('64000');
  });

  it.each(['640', '6400A', '640000'])('refuse %j', (input) => {
    expect(validPostalCode(input)).toBeNull();
  });
});

describe('EMPTY_CONTACT_DETAILS', () => {
  it('est vide', () => {
    expect(EMPTY_CONTACT_DETAILS).toEqual({
      phone: null,
      address: null,
      enteredContacts: [],
      emergencyContacts: [],
    });
  });
});

describe('parseContactDetails', () => {
  const address = {
    street: '12 rue des Cordeliers',
    postalCode: '64000',
    city: 'Pau',
  };
  const full = {
    phone: ' 06 45 21 78 90 ',
    address: { ...address, street: ' 12 rue des Cordeliers ' },
    enteredContacts: [{ name: 'Maite Irigoyen', phone: '06.87.65.43.21' }],
  };
  const empty = { phone: null, address: null, enteredContacts: [] };

  it('normalise un groupe complet', () => {
    expect(parseContactDetails(full)).toEqual({
      phone: '0645217890',
      address,
      enteredContacts: [{ name: 'Maite Irigoyen', phone: '0687654321' }],
    });
  });

  it('traite un téléphone vide ou nul comme absent', () => {
    expect(parseContactDetails({ ...empty, phone: '' })?.phone).toBeNull();
    expect(parseContactDetails({ ...empty, phone: null })?.phone).toBeNull();
  });

  it('traite une adresse nulle ou entièrement vide comme absente', () => {
    expect(
      parseContactDetails({ ...empty, address: null })?.address,
    ).toBeNull();
    expect(
      parseContactDetails({
        ...empty,
        address: { street: '', postalCode: ' ', city: '' },
      })?.address,
    ).toBeNull();
  });

  it('retire un contact aux deux champs vides', () => {
    expect(
      parseContactDetails({
        ...empty,
        enteredContacts: [
          { name: '', phone: '' },
          { name: 'A', phone: '0600000000' },
        ],
      })?.enteredContacts,
    ).toEqual([{ name: 'A', phone: '0600000000' }]);
  });

  it.each<[string, unknown]>([
    ['téléphone invalide', { ...empty, phone: '123' }],
    ['adresse sans ville', { ...empty, address: { ...address, city: '' } }],
    [
      'adresse avec la rue seule',
      { ...empty, address: { street: 'x', postalCode: '', city: '' } },
    ],
    [
      'code postal invalide',
      { ...empty, address: { ...address, postalCode: '640' } },
    ],
    [
      'contact au nom seul',
      { ...empty, enteredContacts: [{ name: 'A', phone: '' }] },
    ],
    [
      'contact au téléphone seul',
      { ...empty, enteredContacts: [{ name: '', phone: '0600000000' }] },
    ],
    [
      'trois contacts',
      {
        ...empty,
        enteredContacts: [1, 2, 3].map((n) => ({
          name: `A${n}`,
          phone: '0600000000',
        })),
      },
    ],
    [
      'trois contacts dont un vide',
      {
        ...empty,
        enteredContacts: [
          { name: 'A1', phone: '0600000000' },
          { name: '', phone: '' },
          { name: 'A2', phone: '0600000000' },
        ],
      },
    ],
    [
      'rue de 121 caractères',
      { ...empty, address: { ...address, street: 'x'.repeat(121) } },
    ],
    [
      'ville de 81 caractères',
      { ...empty, address: { ...address, city: 'x'.repeat(81) } },
    ],
    [
      'nom de 81 caractères',
      {
        ...empty,
        enteredContacts: [{ name: 'x'.repeat(81), phone: '0600000000' }],
      },
    ],
    [
      'caractère de contrôle',
      { ...empty, address: { ...address, city: 'Pa\u0007u' } },
    ],
    ['contacts absents', { phone: null, address: null }],
    ['contacts non tableau', { ...empty, enteredContacts: 'x' }],
    ['adresse ni nulle ni objet', { ...empty, address: 'x' }],
    ['téléphone non chaîne', { ...empty, phone: 645217890 }],
    ['valeur nulle', null],
    ['valeur chaîne', 'x'],
  ])('refuse : %s', (_label, value) => {
    expect(parseContactDetails(value)).toBeNull();
  });
});
