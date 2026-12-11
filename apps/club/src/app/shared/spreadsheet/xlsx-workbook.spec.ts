import { readXlsx } from './testing';
import { xlsxWorkbook, xmlText } from './xlsx-workbook';

const SHEET = {
  name: 'Comptes',
  rows: [
    ['Prénom', 'Code postal'],
    ['Raphaël', '09000'],
    ['Łucja', ''],
  ],
};

describe('xlsxWorkbook', () => {
  it('produit les parties d’un classeur minimal, bien formées', () => {
    const { files } = readXlsx(xlsxWorkbook(SHEET));
    expect(Object.keys(files)).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/worksheets/sheet1.xml',
      'xl/styles.xml',
      'xl/sharedStrings.xml',
    ]);
  });

  it('nomme la feuille et met la première ligne en gras', () => {
    const workbook = readXlsx(xlsxWorkbook(SHEET));
    expect(workbook.sheetName).toBe('Comptes');
    expect(workbook.boldRows).toEqual([0]);
  });

  it('écrit chaque valeur comme chaîne partagée, sans formule, et saute les cellules vides', () => {
    const workbook = readXlsx(xlsxWorkbook(SHEET));
    expect(workbook.rows).toEqual([
      ['Prénom', 'Code postal'],
      ['Raphaël', '09000'],
      ['Łucja', ''],
    ]);
    const sheet = workbook.files['xl/worksheets/sheet1.xml'];
    expect(sheet).not.toContain('<f>');
    expect(sheet.match(/<c /g)).toHaveLength(5);
    expect(sheet.match(/t="s"/g)).toHaveLength(5);
  });

  it('garde le texte d’une valeur qui ressemble à une formule', () => {
    const values = ['=HYPERLINK("x")', '+447700900123', '@A1', '-2'];
    expect(readXlsx(xlsxWorkbook({ name: 'S', rows: [values] })).rows).toEqual([
      values,
    ]);
  });

  it('échappe le XML et retire les caractères interdits', () => {
    expect(
      readXlsx(xlsxWorkbook({ name: 'S', rows: [['<x> & y', 'a\u0001b']] }))
        .rows,
    ).toEqual([['<x> & y', 'ab']]);
  });

  it('préserve espaces de bord, retour à la ligne et caractères non latins', () => {
    const values = ['  rue  ', 'ligne 1\nligne 2', 'Łódź ăő 😀'];
    expect(readXlsx(xlsxWorkbook({ name: 'S', rows: [values] })).rows).toEqual([
      values,
    ]);
  });

  it('garde tel quel un texte qui ressemble à un échappement _xHHHH_', () => {
    const values = ['_x0041_', 'a_x00e9_b', '_x_', '__x0041__'];
    expect(readXlsx(xlsxWorkbook({ name: 'S', rows: [values] })).rows).toEqual([
      values,
    ]);
  });

  it('ajuste la largeur des colonnes au contenu, bornée', () => {
    const workbook = readXlsx(
      xlsxWorkbook({
        name: 'S',
        rows: [['a', 'x'.repeat(20), 'y'.repeat(200)]],
      }),
    );
    expect(workbook.widths).toEqual([10, 22, 50]);
  });

  it('déduplique les chaînes partagées', () => {
    const sharedStrings = readXlsx(
      xlsxWorkbook({
        name: 'S',
        rows: [
          ['Pau', 'Pau'],
          ['Pau', 'Lescar'],
        ],
      }),
    ).files['xl/sharedStrings.xml'];
    expect(sharedStrings).toContain('count="4"');
    expect(sharedStrings).toContain('uniqueCount="2"');
  });

  it('écrit une date comme une date, affichée jj/mm/aaaa', () => {
    const workbook = readXlsx(
      xlsxWorkbook({
        name: 'S',
        rows: [['Date de naissance'], [{ date: '2011-04-18' }], ['']],
      }),
    );
    expect(workbook.rows).toEqual([
      ['Date de naissance'],
      [{ date: '2011-04-18' }],
      [''],
    ]);
    expect(workbook.files['xl/worksheets/sheet1.xml']).toContain(
      '<v>40651</v>',
    );
  });

  it.each(['', '18/04/2011', '2011-02-30', '2011-4-18'])(
    'refuse une date invalide (%j) plutôt que d’écrire un fichier corrompu',
    (date) => {
      expect(() => xlsxWorkbook({ name: 'S', rows: [[{ date }]] })).toThrow(
        `invalid date: ${date}`,
      );
    },
  );

  it('met les textes au format texte (@), le style par défaut restant standard', () => {
    // readXlsx refuses a string cell whose style is not the text format.
    expect(readXlsx(xlsxWorkbook(SHEET)).files['xl/styles.xml']).toMatch(
      /<cellXfs count="\d+"><xf numFmtId="0" /,
    );
  });

  it('masque l’alerte « nombre stocké en texte » sur la plage écrite', () => {
    expect(
      readXlsx(xlsxWorkbook(SHEET)).files['xl/worksheets/sheet1.xml'],
    ).toContain(
      '</sheetData><ignoredErrors><ignoredError sqref="A1:B3" numberStoredAsText="1"/></ignoredErrors></worksheet>',
    );
  });

  it('nomme les colonnes au-delà de Z', () => {
    const row = Array.from({ length: 28 }, (_, i) => `v${i}`);
    const sheet = readXlsx(xlsxWorkbook({ name: 'S', rows: [row] })).files[
      'xl/worksheets/sheet1.xml'
    ];
    expect(sheet).toContain('r="Z1"');
    expect(sheet).toContain('r="AA1"');
    expect(sheet).toContain('r="AB1"');
  });
});

describe('xmlText', () => {
  it('échappe les caractères réservés du XML', () => {
    expect(xmlText(`a & <b> "c" 'd'`)).toBe(
      'a &amp; &lt;b&gt; &quot;c&quot; &apos;d&apos;',
    );
  });

  it('retire les caractères interdits en XML 1.0, surrogates isolés compris', () => {
    expect(
      xmlText('a\u0000b\u0008c\u000Bd\u001Fe\uFFFEf\uFFFFg\uD800h\uDC00i'),
    ).toBe('abcdefghi');
  });

  it('garde tabulation, retours à la ligne et paires de surrogates', () => {
    expect(xmlText('a\tb\nc\rd😀')).toBe('a\tb\nc\rd😀');
  });
});
