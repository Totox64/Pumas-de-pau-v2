import {
  EMPTY_CONTACT_DETAILS,
  type AccountDto,
  type ContactDetailsDto,
} from '@pumas/shared-contracts';
import { readXlsx } from '../../shared/spreadsheet/testing';
import { accountsXlsx } from './accounts-xlsx';

const account = (
  p: Partial<AccountDto>,
  contactDetails: Partial<ContactDetailsDto> = {},
): AccountDto => ({
  id: 'a',
  email: null,
  firstName: '',
  lastName: '',
  birthDate: '2000-01-01',
  age: 26,
  licenceNumber: null,
  teamIds: [],
  playedTeamIds: [],
  roles: [],
  diplomas: [],
  createdAt: '',
  updatedAt: '',
  passwordResetRequestedAt: null,
  passwordResetLinkExpiresAt: null,
  contactDetails: { ...EMPTY_CONTACT_DETAILS, ...contactDetails },
  parentIds: [],
  childIds: [],
  ...p,
});

const CORDELIERS = {
  street: '12 rue des Cordeliers',
  postalCode: '64000',
  city: 'Pau',
};

/** The five accounts of design screen 05 C, in a shuffled order. */
const MOCKUP_ACCOUNTS: readonly AccountDto[] = [
  account(
    {
      id: 'peio',
      firstName: 'Peio',
      lastName: 'Lasserre',
      birthDate: '1992-09-21',
      age: 34,
    },
    {
      phone: '0698765432',
      address: {
        street: '4 chemin de Bordeneuve, bât. B',
        postalCode: '64230',
        city: 'Lescar',
      },
      enteredContacts: [{ name: 'Amaia Lasserre', phone: '0611223344' }],
      emergencyContacts: [
        { name: 'Amaia Lasserre', phone: '0611223344', parentId: null },
      ],
    },
  ),
  account(
    {
      id: 'leo',
      firstName: 'Léo',
      lastName: 'Etcheverry',
      birthDate: '2010-02-03',
      age: 16,
    },
    { phone: '0645217890', address: CORDELIERS },
  ),
  account({
    id: 'noe',
    firstName: 'Noé',
    lastName: 'Castets',
    birthDate: '2011-04-18',
    age: 15,
  }),
  account(
    {
      id: 'ane',
      firstName: 'Ane',
      lastName: 'Etcheverry',
      birthDate: '2015-05-14',
      age: 11,
    },
    {
      address: CORDELIERS,
      emergencyContacts: [
        { name: 'Marie Etcheverry', phone: '0655443322', parentId: 'marie' },
      ],
    },
  ),
  account(
    {
      id: 'iban',
      firstName: 'Iban',
      lastName: 'Duhalde',
      birthDate: '2011-07-09',
      age: 15,
    },
    { phone: '0712345678' },
  ),
];

/** jsdom's Blob has no `arrayBuffer()`. */
const bytes = (blob: Blob) =>
  new Promise<Uint8Array>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(blob);
  });

const read = async (accounts: readonly AccountDto[]) =>
  readXlsx(await bytes(accountsXlsx(accounts, '2026-12-02').blob));

const HEADER = [
  'Prénom',
  'Nom',
  'Date de naissance',
  'Mineur',
  'Téléphone',
  'Adresse',
  'Code postal',
  'Ville',
];

describe('accountsXlsx', () => {
  it('nomme le fichier avec la date du club, au type Excel', () => {
    const { fileName, blob } = accountsXlsx([], '2026-12-02');
    expect(fileName).toBe('comptes-2026-12-02.xlsx');
    expect(blob.type).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  });

  it('donne les lignes de la maquette (écran 05 C), triées par nom puis prénom', async () => {
    const workbook = await read(MOCKUP_ACCOUNTS);
    expect(workbook.sheetName).toBe('Comptes');
    expect(workbook.boldRows).toEqual([0]);
    expect(workbook.rows).toEqual([
      HEADER,
      ['Noé', 'Castets', { date: '2011-04-18' }, 'oui', '', '', '', ''],
      [
        'Iban',
        'Duhalde',
        { date: '2011-07-09' },
        'oui',
        '07 12 34 56 78',
        '',
        '',
        '',
      ],
      [
        'Ane',
        'Etcheverry',
        { date: '2015-05-14' },
        'oui',
        '',
        '12 rue des Cordeliers',
        '64000',
        'Pau',
      ],
      [
        'Léo',
        'Etcheverry',
        { date: '2010-02-03' },
        'oui',
        '06 45 21 78 90',
        '12 rue des Cordeliers',
        '64000',
        'Pau',
      ],
      [
        'Peio',
        'Lasserre',
        { date: '1992-09-21' },
        'non',
        '06 98 76 54 32',
        '4 chemin de Bordeneuve, bât. B',
        '64230',
        'Lescar',
      ],
    ]);
  });

  it('ne contient aucun contact d’urgence', async () => {
    const content = Object.values((await read(MOCKUP_ACCOUNTS)).files).join('');
    expect(content).not.toContain('Amaia');
    expect(content).not.toContain('06 11 22 33 44');
    expect(content).not.toContain('Marie');
  });

  it('mineur : « oui » sous 18 ans, « non » à 18 ans', async () => {
    const { rows } = await read([
      account({ lastName: 'A', birthDate: '2008-12-03', age: 17 }),
      account({ lastName: 'B', birthDate: '2008-12-02', age: 18 }),
    ]);
    expect(rows[1]).toEqual([
      '',
      'A',
      { date: '2008-12-03' },
      'oui',
      '',
      '',
      '',
      '',
    ]);
    expect(rows[2]).toEqual([
      '',
      'B',
      { date: '2008-12-02' },
      'non',
      '',
      '',
      '',
      '',
    ]);
  });

  it('écrit la date de naissance comme une date, triable et filtrable', async () => {
    const { files } = await read([account({ birthDate: '1992-09-21' })]);
    expect(files['xl/worksheets/sheet1.xml']).toContain(
      '<c r="C2" s="3"><v>33868</v></c>',
    );
  });

  it('garde le code postal en texte avec son zéro de tête', async () => {
    const workbook = await read([
      account(
        { lastName: 'Ariège' },
        { address: { street: '1 rue', postalCode: '09000', city: 'Foix' } },
      ),
    ]);
    expect(workbook.rows[1]).toEqual([
      '',
      'Ariège',
      { date: '2000-01-01' },
      'non',
      '',
      '1 rue',
      '09000',
      'Foix',
    ]);
    const sheet = workbook.files['xl/worksheets/sheet1.xml'];
    expect(sheet).not.toContain('<f>');
    expect(workbook.files['xl/sharedStrings.xml']).toContain(
      '<t xml:space="preserve">09000</t>',
    );
  });

  it('écrit une valeur de formule comme du texte, sans apostrophe', async () => {
    const { rows } = await read([
      account(
        { firstName: '=HYPERLINK("x")', lastName: '@Nom' },
        {
          phone: '+447700900123',
          address: { street: '-1; "rue"', postalCode: '64000', city: 'Pau' },
        },
      ),
    ]);
    expect(rows[1]).toEqual([
      '=HYPERLINK("x")',
      '@Nom',
      { date: '2000-01-01' },
      'non',
      '+447700900123',
      '-1; "rue"',
      '64000',
      'Pau',
    ]);
  });

  it('sans compte : la ligne d’en-tête seule', async () => {
    expect((await read([])).rows).toEqual([HEADER]);
  });
});
