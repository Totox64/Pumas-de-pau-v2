import {
  addMonths,
  dateOf,
  formatDayFull,
  formatDayLong,
  formatDayMonth,
  formatDayMonthYear,
  formatDayPhrase,
  formatDayRange,
  formatDayShort,
  formatDayShortYear,
  formatDayTitle,
  formatMonthTitle,
  monthBounds,
  monthCells,
  monthOf,
  timeOf,
} from './calendar';

describe('calendrier — arithmétique en texte', () => {
  it('dateOf / timeOf / monthOf découpent sans parser', () => {
    expect(dateOf('2026-09-26T13:00')).toBe('2026-09-26');
    expect(timeOf('2026-09-26T13:00')).toBe('13:00');
    expect(monthOf('2026-09-26')).toBe('2026-09');
  });
  it('addMonths traverse la fin et le début d’année', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
});

describe('calendrier — mois', () => {
  it('monthBounds', () => {
    expect(monthBounds('2026-09')).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
    });
    expect(monthBounds('2028-02')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
  });
  it('monthCells : septembre 2026 commence un mardi → 35 cases du lundi 31/08 au dimanche 04/10', () => {
    const cells = monthCells('2026-09');
    expect(cells).toHaveLength(35);
    expect(cells[0]).toEqual({ date: '2026-08-31', inMonth: false });
    expect(cells[1]).toEqual({ date: '2026-09-01', inMonth: true });
    expect(cells[34]).toEqual({ date: '2026-10-04', inMonth: false });
  });
  it('monthCells : un mois commençant un dimanche (nov. 2026) → 42 cases', () => {
    const cells = monthCells('2026-11');
    expect(cells).toHaveLength(42);
    expect(cells[0].date).toBe('2026-10-26');
    expect(cells[6]).toEqual({ date: '2026-11-01', inMonth: true });
  });
  it('monthCells : février 2027 commence un lundi et fait 28 jours → 28 cases', () => {
    expect(monthCells('2027-02')).toHaveLength(28);
  });
  it('monthCells : le mois du passage à l’heure d’été n’a ni jour perdu ni doublé', () => {
    const dates = monthCells('2026-03')
      .filter((c) => c.inMonth)
      .map((c) => c.date);
    expect(dates).toHaveLength(31);
    expect(new Set(dates).size).toBe(31);
    expect(dates).toContain('2026-03-29');
  });
});

describe('calendrier — libellés', () => {
  it('formats français, indépendants du fuseau', () => {
    expect(formatDayLong('2026-09-21')).toBe('Lundi 21 septembre');
    expect(formatDayShort('2026-09-21')).toBe('Lun. 21 sept.');
    expect(formatDayFull('2026-09-26')).toBe('Samedi 26 septembre 2026');
    expect(formatDayShortYear('2026-09-02')).toBe('mer. 2 sept. 2026');
    expect(formatDayMonth('2027-01-13')).toBe('13 janvier');
    expect(formatDayMonthYear('2027-06-30')).toBe('30 juin 2027');
    expect(formatDayRange('2027-01-13', '2027-06-30')).toBe(
      'du 13 janvier au 30 juin 2027',
    );
    expect(formatDayRange('2026-09-02', '2027-06-30')).toBe(
      'du 2 septembre 2026 au 30 juin 2027',
    );
    expect(formatMonthTitle('2026-09')).toEqual({
      name: 'Septembre',
      year: '2026',
    });
  });
});

describe('formatDayTitle / formatDayPhrase', () => {
  it('formatDayTitle : jour capitalisé, sans année', () => {
    expect(formatDayTitle('2026-11-12')).toBe('Jeudi 12 novembre');
  });

  it('formatDayTitle : le 1er du mois prend son ordinal, pas les 11 et 21', () => {
    expect(formatDayTitle('2026-12-01')).toBe('Mardi 1er décembre');
    expect(formatDayTitle('2026-12-11')).toBe('Vendredi 11 décembre');
    expect(formatDayTitle('2026-12-21')).toBe('Lundi 21 décembre');
  });

  it('formatDayPhrase : en minuscule, avec l’année', () => {
    expect(formatDayPhrase('2026-11-08')).toBe('dimanche 8 novembre 2026');
    expect(formatDayPhrase('2026-12-01')).toBe('mardi 1er décembre 2026');
  });
});
