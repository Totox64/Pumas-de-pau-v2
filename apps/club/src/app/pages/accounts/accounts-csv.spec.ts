import {
  EMPTY_CONTACT_DETAILS,
  type AccountDto,
  type ContactDetailsDto,
} from '@pumas/shared-contracts';
import { accountsCsv, accountsCsvFileName, csvCell } from './accounts-csv';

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

describe('accountsCsv', () => {
  it('donne exactement le fichier de la maquette (écran 05 C), trié par nom puis prénom', () => {
    expect(accountsCsv(MOCKUP_ACCOUNTS)).toBe(
      '﻿' +
        [
          'Prénom;Nom;Date de naissance;Mineur;Téléphone;Adresse;Code postal;Ville',
          'Noé;Castets;18/04/2011;oui;;;;',
          'Iban;Duhalde;09/07/2011;oui;07 12 34 56 78;;;',
          'Ane;Etcheverry;14/05/2015;oui;;12 rue des Cordeliers;"=""64000""";Pau',
          'Léo;Etcheverry;03/02/2010;oui;06 45 21 78 90;12 rue des Cordeliers;"=""64000""";Pau',
          'Peio;Lasserre;21/09/1992;non;06 98 76 54 32;4 chemin de Bordeneuve, bât. B;"=""64230""";Lescar',
        ]
          .map((line) => `${line}\r\n`)
          .join(''),
    );
  });

  it('ne contient aucun contact d’urgence', () => {
    const csv = accountsCsv(MOCKUP_ACCOUNTS);
    expect(csv).not.toContain('Amaia');
    expect(csv).not.toContain('06 11 22 33 44');
    expect(csv).not.toContain('Marie');
  });

  it('mineur : « oui » sous 18 ans, « non » à 18 ans', () => {
    const lines = accountsCsv([
      account({ lastName: 'A', birthDate: '2008-12-03', age: 17 }),
      account({ lastName: 'B', birthDate: '2008-12-02', age: 18 }),
    ]).split('\r\n');
    expect(lines[1]).toBe(';A;03/12/2008;oui;;;;');
    expect(lines[2]).toBe(';B;02/12/2008;non;;;;');
  });

  it('neutralise les formules et garde les colonnes en place', () => {
    const [, line] = accountsCsv([
      account(
        { firstName: '=HYPERLINK("x")', lastName: '@Nom' },
        {
          phone: '+447700900123',
          address: { street: '-1; "rue"\nB', postalCode: '64000', city: 'Pau' },
        },
      ),
    ]).split('\r\n');
    expect(line).toBe(
      `"'=HYPERLINK(""x"")";'@Nom;01/01/2000;non;'+447700900123;"'-1; ""rue""\nB";"=""64000""";Pau`,
    );
  });

  it('écrit le code postal comme un texte pour qu’Excel garde le zéro de tête', () => {
    const [, line] = accountsCsv([
      account(
        { lastName: 'Ariège' },
        { address: { street: '1 rue', postalCode: '09000', city: 'Foix' } },
      ),
    ]).split('\r\n');
    expect(line).toBe(';Ariège;01/01/2000;non;;1 rue;"=""09000""";Foix');
  });
});

describe('csvCell', () => {
  it('préfixe d’une apostrophe une valeur lue comme formule', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+447700900123')).toBe(`'+447700900123`);
    expect(csvCell('-2')).toBe(`'-2`);
    expect(csvCell('@SUM(A1)')).toBe(`'@SUM(A1)`);
    expect(csvCell('\tx')).toBe(`'\tx`);
    expect(csvCell('\rx')).toBe(`"'\rx"`);
  });

  it('entoure de guillemets une valeur qui contient ;, ", ou un retour à la ligne', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('a "b"')).toBe('"a ""b"""');
    expect(csvCell('ligne1\nligne2')).toBe('"ligne1\nligne2"');
    expect(csvCell('ligne1\r\nligne2')).toBe('"ligne1\r\nligne2"');
  });

  it('laisse une valeur ordinaire telle quelle', () => {
    expect(csvCell('4 chemin de Bordeneuve, bât. B')).toBe(
      '4 chemin de Bordeneuve, bât. B',
    );
    expect(csvCell('')).toBe('');
  });
});

describe('accountsCsvFileName', () => {
  it('nomme le fichier avec la date du jour', () => {
    expect(accountsCsvFileName('2026-12-02')).toBe('comptes-2026-12-02.csv');
  });
});
