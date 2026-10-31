import {
  addMonths,
  dateOf,
  formatDayFull,
  formatDayLong,
  formatDayShort,
  formatMonthTitle,
  groupByDay,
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

describe('calendrier — groupement', () => {
  it('groupByDay conserve l’ordre et regroupe par date', () => {
    const a = { id: 'a', startsAt: '2026-09-21T19:00' };
    const b = { id: 'b', startsAt: '2026-09-23T18:00' };
    const c = { id: 'c', startsAt: '2026-09-23T19:00' };
    const byStart = (e: { startsAt: string }) => dateOf(e.startsAt);
    expect(groupByDay([a, b, c], byStart)).toEqual([
      { date: '2026-09-21', events: [a] },
      { date: '2026-09-23', events: [b, c] },
    ]);
    expect(groupByDay([], byStart)).toEqual([]);
  });
});

describe('calendrier — libellés', () => {
  it('formats français, indépendants du fuseau', () => {
    expect(formatDayLong('2026-09-21')).toBe('Lundi 21 septembre');
    expect(formatDayShort('2026-09-21')).toBe('Lun. 21 sept.');
    expect(formatDayFull('2026-09-26')).toBe('Samedi 26 septembre 2026');
    expect(formatMonthTitle('2026-09')).toEqual({
      name: 'Septembre',
      year: '2026',
    });
  });
});
