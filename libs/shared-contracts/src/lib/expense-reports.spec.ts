import { describe, expect, it } from 'vitest';
import {
  EXPENSE_AMOUNT_MAX_CENTS,
  EXPENSE_ERROR_CODES,
  EXPENSE_LINES_MAX,
  EXPENSE_TYPE_LABELS,
  euroInputValue,
  expenseArchiveBaseName,
  expenseLineLabel,
  expenseReportLabel,
  expenseTeamName,
  expenseTicketFormatOf,
  expenseTotal,
  expenseTypeTotals,
  formatAmount,
  formatEuros,
  formatStorage,
  isClubReport,
  isExpenseScope,
  isExpenseState,
  normalizeTicketName,
  parseEuroAmount,
  parseExpenseReportInput,
  storageLevel,
  type ExpenseLineDto,
} from './expense-reports';

const plain = (s: string) => s.replace(/\s/g, ' ');

const MOCKUP_LINES = [
  { type: 'toll', otherLabel: null, amountCents: 1240, comment: null },
  { type: 'fuel', otherLabel: null, amountCents: 3850, comment: null },
  { type: 'rental', otherLabel: null, amountCents: 9500, comment: null },
  { type: 'fuel', otherLabel: null, amountCents: 2230, comment: null },
  { type: 'other', otherLabel: 'Goûter', amountCents: 810, comment: null },
] as const;

const validBody = () => ({
  teamId: 't1',
  place: 'Stade municipal',
  tripDate: '2026-11-22',
  eventId: null,
  payeeUserId: 'u1',
  payeeName: null,
  lines: MOCKUP_LINES.map((l): ExpenseLineDto => ({ ...l })),
});

describe('constantes', () => {
  it('libelle les totaux par type', () => {
    expect(EXPENSE_TYPE_LABELS).toEqual({
      toll: 'Autoroute',
      rental: 'Location',
      fuel: 'Essence',
      hotel: 'Hôtel',
      other: 'Autres',
    });
  });

  it('porte des codes d’erreur égaux à leur clé', () => {
    for (const [key, value] of Object.entries(EXPENSE_ERROR_CODES)) {
      expect(value).toBe(key);
    }
    expect(Object.keys(EXPENSE_ERROR_CODES)).toHaveLength(11);
  });
});

describe('parseEuroAmount', () => {
  it.each([
    ['', 0],
    ['12,5', 1250],
    ['12.50', 1250],
    ['1 234,56', 123456],
    ['1\u00a0234,56', 123456],
    ['1\u202f234,56', 123456],
    [',5', 50],
    ['12,', 1200],
    ['99999,99', 9999999],
    ['0,29', 29],
    ['1,15', 115],
  ])('accepte %j', (text, cents) => {
    expect(parseEuroAmount(text)).toBe(cents);
  });

  it.each(['100000', '-5', '12,345', 'abc', '12,3,4', ',', '1e3'])(
    'refuse %j',
    (text) => {
      expect(parseEuroAmount(text)).toBeNull();
    },
  );
});

describe('formatEuros / formatAmount / euroInputValue', () => {
  it('formate avec le signe euro', () => {
    expect(plain(formatEuros(17630))).toBe('176,30 €');
  });

  it('formate sans le signe euro', () => {
    expect(plain(formatAmount(123456))).toBe('1 234,56');
  });

  it('prépare la valeur d’un champ de saisie', () => {
    expect(euroInputValue(1240)).toBe('12,40');
    expect(euroInputValue(0)).toBe('');
  });
});

describe('totaux', () => {
  it('somme par type et au total', () => {
    expect(expenseTypeTotals(MOCKUP_LINES)).toEqual({
      toll: 1240,
      rental: 9500,
      fuel: 6080,
      hotel: 0,
      other: 810,
    });
    expect(expenseTotal(MOCKUP_LINES)).toBe(17630);
  });

  it('additionne les types saisis à la main sous « other »', () => {
    const lines = [
      { type: 'other', amountCents: 810 },
      { type: 'other', amountCents: 500 },
    ] as const;
    expect(expenseTypeTotals(lines).other).toBe(1310);
  });
});

describe('expenseLineLabel', () => {
  it('libelle un type fixe', () => {
    expect(expenseLineLabel({ type: 'fuel', otherLabel: null })).toBe(
      'Essence',
    );
  });

  it('reprend le libellé saisi pour « other »', () => {
    expect(expenseLineLabel({ type: 'other', otherLabel: 'Goûter' })).toBe(
      'Goûter',
    );
  });
});

describe('expenseReportLabel', () => {
  it('joint équipe et lieu tel quel', () => {
    expect(
      expenseReportLabel({
        teamName: 'U15',
        purpose: null,
        teamId: 't1',
        place: 'Stade municipal, Oloron-Sainte-Marie',
      }),
    ).toBe('U15 · Stade municipal, Oloron-Sainte-Marie');
  });
});

describe('notes Club : libellés', () => {
  it('libelle une note Club avec son motif', () => {
    const club = {
      teamId: null,
      teamName: null,
      place: 'CREPS',
      purpose: 'AG de ligue',
    };
    expect(expenseReportLabel(club)).toBe('Club · AG de ligue');
    expect(isClubReport(club)).toBe(true);
    expect(isClubReport({ teamId: 't1' })).toBe(false);
  });

  it('libelle une note d’équipe avec son lieu', () => {
    expect(
      expenseReportLabel({
        teamId: 't1',
        teamName: 'U15',
        place: 'Pau',
        purpose: null,
      }),
    ).toBe('U15 · Pau');
  });

  it('nomme Club une note sans équipe', () => {
    expect(expenseTeamName({ teamName: null })).toBe('Club');
    expect(expenseTeamName({ teamName: 'U15' })).toBe('U15');
  });

  it('nomme l’archive d’une note Club', () => {
    expect(
      expenseArchiveBaseName({
        tripDate: '2026-12-05',
        teamName: null,
        payeeName: 'Laurent Etcheverry',
      }),
    ).toBe('2026-12-05_Club_Etcheverry-Laurent');
  });
});

describe('expenseTicketFormatOf', () => {
  it.each([
    ['IMG_2041.JPG', 'jpg'],
    ['a.jpeg', 'jpg'],
    ['f.pdf', 'pdf'],
    ['x.webp', 'webp'],
    ['x.png', 'png'],
    ['x.heic', null],
    ['x.svg', null],
    ['pdf', null],
    ['.pdf', null],
  ])('%j -> %j', (name, format) => {
    expect(expenseTicketFormatOf(name)).toBe(format);
  });
});

describe('normalizeTicketName', () => {
  it('retire les espaces de bord', () => {
    expect(normalizeTicketName('  facture minibus.pdf ')).toBe(
      'facture minibus.pdf',
    );
  });

  it('garde le dernier segment d’un chemin', () => {
    expect(normalizeTicketName('../../etc/passwd.jpg')).toBe('passwd.jpg');
    expect(normalizeTicketName('C:\\tmp\\scan.png')).toBe('scan.png');
  });

  it('retire les caractères de contrôle', () => {
    expect(normalizeTicketName('a\u0000b\u001f.pdf')).toBe('ab.pdf');
  });

  it('coupe à 100 caractères en gardant l’extension', () => {
    const name = normalizeTicketName(`${'a'.repeat(296)}.pdf`);
    expect(name).toHaveLength(100);
    expect(name.endsWith('.pdf')).toBe(true);
  });

  it('coupe sans scinder un emoji (résultat bien formé)', () => {
    const name = normalizeTicketName(`${'a'.repeat(95)}😀😀😀.jpg`);
    expect(() => encodeURIComponent(name)).not.toThrow();
    expect([...name].length).toBeLessThanOrEqual(100);
    expect(name.endsWith('.jpg')).toBe(true);
  });

  it('vaut « ticket » quand il ne reste rien', () => {
    expect(normalizeTicketName('')).toBe('ticket');
    expect(normalizeTicketName('  /  ')).toBe('ticket');
  });
});

describe('storageLevel', () => {
  it.each([
    [1_200_000_000, 8_000_000_000, 'normal'],
    [6_400_000_000, 8_000_000_000, 'normal'],
    [6_900_000_000, 8_000_000_000, 'alert'],
    [8_000_000_000, 8_000_000_000, 'full'],
    [9_000_000_000, 8_000_000_000, 'full'],
    [0, 0, 'full'],
  ])('(%i, %i) -> %s', (used, limit, level) => {
    expect(storageLevel(used, limit)).toBe(level);
  });
});

describe('formatStorage', () => {
  it.each([
    [1_200_000_000, '1,2 Go'],
    [8_000_000_000, '8 Go'],
    [6_900_000_000, '6,9 Go'],
    [350_000_000, '350 Mo'],
    [0, '0 Mo'],
    [999_499_999, '999 Mo'],
    [999_500_000, '1 Go'],
    [999_999_900, '1 Go'],
    [999_999_999, '1 Go'],
    [1_000_000_000, '1 Go'],
  ])('%i -> %s', (bytes, text) => {
    expect(plain(formatStorage(bytes))).toBe(text);
  });
});

describe('expenseArchiveBaseName', () => {
  const base = { tripDate: '2026-11-22', teamName: 'U15' };

  it('ordonne Nom-Prénom', () => {
    expect(
      expenseArchiveBaseName({ ...base, payeeName: 'Laurent Etcheverry' }),
    ).toBe('2026-11-22_U15_Etcheverry-Laurent');
  });

  it('retire les accents et garde les particules', () => {
    expect(
      expenseArchiveBaseName({ ...base, payeeName: 'Hélène de La Tour' }),
    ).toBe('2026-11-22_U15_de-La-Tour-Helene');
  });

  it('accepte un nom à un seul mot', () => {
    expect(expenseArchiveBaseName({ ...base, payeeName: 'Madonna' })).toBe(
      '2026-11-22_U15_Madonna',
    );
  });

  it('remplace les séparateurs de l’équipe', () => {
    expect(
      expenseArchiveBaseName({
        tripDate: '2026-11-22',
        teamName: 'U15/U18',
        payeeName: 'Madonna',
      }),
    ).toBe('2026-11-22_U15-U18_Madonna');
  });

  it('vaut « note » sans lettre latine', () => {
    const name = expenseArchiveBaseName({ ...base, payeeName: '李' });
    expect(name).toBe('2026-11-22_U15_note');
    expect(name).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('reste sûr pour des noms hostiles', () => {
    const name = expenseArchiveBaseName({
      tripDate: '2026-11-22',
      teamName: '../x\\y',
      payeeName: 'A/B ../C',
    });
    expect(name).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe('isExpenseState / isExpenseScope', () => {
  it('reconnaît les valeurs valides', () => {
    expect(isExpenseState('paid')).toBe(true);
    expect(isExpenseState('unpaid')).toBe(true);
    expect(isExpenseState('x')).toBe(false);
    expect(isExpenseScope('coach')).toBe(true);
    expect(isExpenseScope('bureau')).toBe(true);
    expect(isExpenseScope(undefined)).toBe(false);
  });
});

describe('parseExpenseReportInput', () => {
  it('normalise un corps valide', () => {
    const body = validBody();
    body.place = '  Stade municipal  ';
    body.lines[0] = { ...body.lines[0], comment: '   ' };
    body.lines[1] = { ...body.lines[1], comment: ' péage ' };
    body.lines[2] = { ...body.lines[2], otherLabel: 'ignoré' as never };
    body.lines[4] = { ...body.lines[4], otherLabel: '  Goûter ' };
    const parsed = parseExpenseReportInput(body);
    expect(parsed).toEqual({
      teamId: 't1',
      place: 'Stade municipal',
      purpose: null,
      tripDate: '2026-11-22',
      eventId: null,
      payeeUserId: 'u1',
      payeeName: null,
      lines: [
        { type: 'toll', otherLabel: null, amountCents: 1240, comment: null },
        { type: 'fuel', otherLabel: null, amountCents: 3850, comment: 'péage' },
        { type: 'rental', otherLabel: null, amountCents: 9500, comment: null },
        { type: 'fuel', otherLabel: null, amountCents: 2230, comment: null },
        {
          type: 'other',
          otherLabel: 'Goûter',
          amountCents: 810,
          comment: null,
        },
      ],
    });
  });

  it('accepte une personne saisie à la main et un match', () => {
    const parsed = parseExpenseReportInput({
      ...validBody(),
      eventId: 'e1',
      payeeUserId: null,
      payeeName: ' Jean Dupont ',
    });
    expect(parsed?.eventId).toBe('e1');
    expect(parsed?.payeeName).toBe('Jean Dupont');
    expect(parsed?.payeeUserId).toBeNull();
  });

  it('accepte 50 dépenses et le montant maximal', () => {
    const line = {
      type: 'fuel',
      otherLabel: null,
      amountCents: EXPENSE_AMOUNT_MAX_CENTS,
      comment: null,
    };
    const body = {
      ...validBody(),
      lines: Array.from({ length: EXPENSE_LINES_MAX }, () => ({ ...line })),
    };
    expect(parseExpenseReportInput(body)).not.toBeNull();
  });

  const line = (over: Record<string, unknown>) => ({
    type: 'fuel',
    otherLabel: null,
    amountCents: 100,
    comment: null,
    ...over,
  });
  const refused: [string, unknown][] = [
    ['teamId vide', { ...validBody(), teamId: '  ' }],
    ['place vide', { ...validBody(), place: ' ' }],
    ['place de 201 caractères', { ...validBody(), place: 'a'.repeat(201) }],
    ['date inexistante', { ...validBody(), tripDate: '2026-02-30' }],
    ['eventId non chaîne', { ...validBody(), eventId: 3 }],
    [
      'aucun bénéficiaire',
      { ...validBody(), payeeUserId: null, payeeName: null },
    ],
    [
      'deux bénéficiaires',
      { ...validBody(), payeeUserId: 'u1', payeeName: 'Jean' },
    ],
    [
      'payeeName de 101 caractères',
      { ...validBody(), payeeUserId: null, payeeName: 'a'.repeat(101) },
    ],
    [
      'payeeName à caractère de contrôle',
      { ...validBody(), payeeUserId: null, payeeName: 'a\u0007b' },
    ],
    ['aucune dépense', { ...validBody(), lines: [] }],
    [
      '51 dépenses',
      { ...validBody(), lines: Array.from({ length: 51 }, () => line({})) },
    ],
    ['lines non tableau', { ...validBody(), lines: 'x' }],
    ['type inconnu', { ...validBody(), lines: [line({ type: 'taxi' })] }],
    [
      'other sans libellé',
      { ...validBody(), lines: [line({ type: 'other' })] },
    ],
    [
      'other au libellé vide',
      { ...validBody(), lines: [line({ type: 'other', otherLabel: '  ' })] },
    ],
    [
      'other au libellé de 101 caractères',
      {
        ...validBody(),
        lines: [line({ type: 'other', otherLabel: 'a'.repeat(101) })],
      },
    ],
    [
      'other au libellé à caractère de contrôle',
      {
        ...validBody(),
        lines: [line({ type: 'other', otherLabel: 'a\nb' })],
      },
    ],
    ['montant nul', { ...validBody(), lines: [line({ amountCents: 0 })] }],
    ['montant négatif', { ...validBody(), lines: [line({ amountCents: -1 })] }],
    [
      'montant décimal',
      { ...validBody(), lines: [line({ amountCents: 12.5 })] },
    ],
    [
      'montant chaîne',
      { ...validBody(), lines: [line({ amountCents: '12' })] },
    ],
    [
      'montant trop grand',
      {
        ...validBody(),
        lines: [line({ amountCents: EXPENSE_AMOUNT_MAX_CENTS + 1 })],
      },
    ],
    [
      'commentaire de 201 caractères',
      { ...validBody(), lines: [line({ comment: 'a'.repeat(201) })] },
    ],
    ['ligne non objet', { ...validBody(), lines: [null] }],
    ['corps null', null],
    ['corps chaîne', 'x'],
    ['corps tableau', []],
  ];
  it.each(refused)('refuse : %s', (_label, body) => {
    expect(parseExpenseReportInput(body)).toBeNull();
  });
});

describe('parseExpenseReportInput : note Club', () => {
  const club = () => ({
    teamId: null,
    purpose: 'Formation arbitre N1',
    place: null,
    tripDate: '2026-12-05',
    eventId: null,
    payeeUserId: 'u1',
    payeeName: null,
    lines: [{ ...MOCKUP_LINES[1] }],
  });

  it('accepte une note Club sans lieu', () => {
    expect(parseExpenseReportInput(club())).toMatchObject({
      teamId: null,
      purpose: 'Formation arbitre N1',
      place: null,
    });
  });

  it('normalise le lieu facultatif', () => {
    expect(
      parseExpenseReportInput({ ...club(), place: '  CREPS de Talence ' })
        ?.place,
    ).toBe('CREPS de Talence');
    expect(parseExpenseReportInput({ ...club(), place: '' })?.place).toBeNull();
    const { place: _place, ...withoutPlace } = club();
    expect(parseExpenseReportInput(withoutPlace)?.place).toBeNull();
  });

  const refused: [string, unknown][] = [
    ['sans motif', { ...club(), purpose: undefined }],
    ['motif d’espaces', { ...club(), purpose: '   ' }],
    ['motif de 201 caractères', { ...club(), purpose: 'a'.repeat(201) }],
    ['motif avec caractère de contrôle', { ...club(), purpose: 'a\u0007b' }],
    ['avec un match', { ...club(), eventId: 'e1' }],
    ['équipe avec motif', { ...validBody(), purpose: 'AG' }],
    ['équipe sans lieu', { ...validBody(), place: null }],
    ['teamId absent', (({ teamId: _t, ...rest }) => rest)(club())],
    ['teamId numérique', { ...club(), teamId: 42 }],
  ];
  it.each(refused)('refuse : %s', (_label, body) => {
    expect(parseExpenseReportInput(body)).toBeNull();
  });

  it('accepte 200 caractères de motif', () => {
    expect(
      parseExpenseReportInput({ ...club(), purpose: 'a'.repeat(200) }),
    ).not.toBeNull();
  });

  it.each([null, '', '  ', undefined])(
    'une équipe avec motif %j donne purpose null',
    (purpose) => {
      expect(
        parseExpenseReportInput({ ...validBody(), purpose })?.purpose,
      ).toBeNull();
    },
  );
});
