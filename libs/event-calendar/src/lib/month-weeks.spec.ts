import { monthWeeks } from './month-weeks';

describe('monthWeeks', () => {
  it('découpe le mois en semaines complètes, du lundi au dimanche', () => {
    const weeks = monthWeeks('2026-11', '2026-11-12', null);
    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0][0].date).toBe('2026-10-26');
    expect(weeks[0][6]).toMatchObject({
      date: '2026-11-01',
      day: 1,
      inMonth: true,
    });
    expect(weeks[5][6].date).toBe('2026-12-06');
  });

  it('marque aujourd’hui, le passé et le jour sélectionné', () => {
    const days = monthWeeks('2026-11', '2026-11-12', '2026-11-20').flat();
    const day = (date: string) => days.find((d) => d.date === date);
    expect(day('2026-11-12')).toMatchObject({
      isToday: true,
      isPast: false,
      isSelected: false,
    });
    expect(day('2026-11-11')?.isPast).toBe(true);
    expect(day('2026-11-13')?.isPast).toBe(false);
    expect(day('2026-11-20')?.isSelected).toBe(true);
  });

  const tabbable = (selected: string | null, today: string) =>
    monthWeeks('2026-11', today, selected)
      .flat()
      .filter((d) => d.tabbable)
      .map((d) => d.date);

  it('une seule case entre dans l’ordre de tabulation : le jour sélectionné', () => {
    expect(tabbable('2026-11-20', '2026-11-12')).toEqual(['2026-11-20']);
  });

  it('sans sélection : aujourd’hui s’il est dans le mois', () => {
    expect(tabbable(null, '2026-11-12')).toEqual(['2026-11-12']);
  });

  it('sans sélection ni aujourd’hui dans le mois : le premier jour', () => {
    expect(tabbable(null, '2026-09-30')).toEqual(['2026-11-01']);
  });

  it('une sélection ou un aujourd’hui hors du mois ne capte pas la tabulation', () => {
    expect(tabbable('2026-10-30', '2026-10-30')).toEqual(['2026-11-01']);
  });
});
