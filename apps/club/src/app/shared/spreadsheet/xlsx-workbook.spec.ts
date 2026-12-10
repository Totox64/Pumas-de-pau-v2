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
    expect(xmlText('a\u0000b\u0008c\u000Bd\u001Fe￾f\uD800g\uDC00h')).toBe(
      'abcdefgh',
    );
  });

  it('garde tabulation, retours à la ligne et paires de surrogates', () => {
    expect(xmlText('a\tb\nc\rd😀')).toBe('a\tb\nc\rd😀');
  });
});
