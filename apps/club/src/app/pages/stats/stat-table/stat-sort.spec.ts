import { nextSort, sortRows, type SortDir, type SortKind } from './stat-sort';

function sorted(values: readonly string[], kind: SortKind, dir: SortDir) {
  return sortRows(values, (value) => [value], kind, dir);
}

describe('nextSort', () => {
  it('chiffres : décroissant, croissant, puis ordre d’origine', () => {
    const first = nextSort(null, 2, 'number');
    expect(first).toEqual({ column: 2, dir: 'desc' });
    const second = nextSort(first, 2, 'number');
    expect(second).toEqual({ column: 2, dir: 'asc' });
    expect(nextSort(second, 2, 'number')).toBeNull();
  });

  it('texte : croissant, décroissant, puis ordre d’origine', () => {
    const first = nextSort(null, 0, 'text');
    expect(first).toEqual({ column: 0, dir: 'asc' });
    const second = nextSort(first, 0, 'text');
    expect(second).toEqual({ column: 0, dir: 'desc' });
    expect(nextSort(second, 0, 'text')).toBeNull();
  });

  it('une autre colonne repart dans son premier sens', () => {
    expect(nextSort({ column: 2, dir: 'asc' }, 3, 'number')).toEqual({
      column: 3,
      dir: 'desc',
    });
    expect(nextSort({ column: 2, dir: 'desc' }, 0, 'text')).toEqual({
      column: 0,
      dir: 'asc',
    });
  });
});

describe('sortRows', () => {
  it('compare des nombres et non du texte', () => {
    expect(sorted(['20.13', '119.00'], 'number', 'desc')).toEqual([
      '119.00',
      '20.13',
    ]);
    expect(sorted(['.818', '1.000'], 'number', 'desc')).toEqual([
      '1.000',
      '.818',
    ]);
    expect(sorted(['10', '9'], 'number', 'asc')).toEqual(['9', '10']);
  });

  it('ignore la casse et les accents du texte', () => {
    const names = ['Zoé', 'emma', 'Éric', 'Adam'];
    expect(sorted(names, 'text', 'asc')).toEqual([
      'Adam',
      'emma',
      'Éric',
      'Zoé',
    ]);
    expect(sorted(['b', 'É', 'e', 'a'], 'text', 'asc')).toEqual([
      'a',
      'b',
      'É',
      'e',
    ]);
  });

  it('place les cases vides, « - » et illisibles en bas dans les deux sens', () => {
    const values = ['', '2', '-', '0', 'n/a'];
    expect(sorted(values, 'number', 'asc')).toEqual(['0', '2', '', '-', 'n/a']);
    expect(sorted(values, 'number', 'desc')).toEqual([
      '2',
      '0',
      '',
      '-',
      'n/a',
    ]);
    expect(sorted(['-', 'SS', '', 'C'], 'text', 'asc')).toEqual([
      'C',
      'SS',
      '-',
      '',
    ]);
    expect(sorted(['-', 'SS', '', 'C'], 'text', 'desc')).toEqual([
      'SS',
      'C',
      '-',
      '',
    ]);
  });

  it('garde l’ordre d’origine des égalités dans les deux sens', () => {
    const rows = [
      { id: 'a', value: '1' },
      { id: 'b', value: '2' },
      { id: 'c', value: '1' },
      { id: 'd', value: '2' },
    ];
    const ids = (dir: SortDir) =>
      sortRows(rows, (row) => [row.value], 'number', dir).map((row) => row.id);
    expect(ids('asc')).toEqual(['a', 'c', 'b', 'd']);
    expect(ids('desc')).toEqual(['b', 'd', 'a', 'c']);
  });

  it('compare une clé élément par élément : nom puis prénom', () => {
    const rows = [
      ['Le Gall', 'Ana'],
      ['Legal', 'Bob'],
      ['Le Gall', 'Zoé'],
      ['Le', 'Zoé'],
    ];
    const names = sortRows(rows, (row) => row, 'text', 'asc').map((row) =>
      row.join(' '),
    );
    expect(names).toEqual([
      'Le Zoé',
      'Le Gall Ana',
      'Le Gall Zoé',
      'Legal Bob',
    ]);
  });

  it('ne modifie pas le tableau reçu', () => {
    const values = ['1', '2'];
    sorted(values, 'number', 'desc');
    expect(values).toEqual(['1', '2']);
  });
});
