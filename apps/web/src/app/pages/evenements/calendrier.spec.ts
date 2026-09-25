import type { EventDto } from '@pumas/shared-contracts';
import {
  addDays,
  addMinutes,
  addMonths,
  dateOf,
  eventLabel,
  formatDayFull,
  formatDayLong,
  formatDayShort,
  formatMonthTitle,
  groupByDay,
  monthBounds,
  monthCells,
  monthOf,
  pastWindow,
  timeOf,
  todayLocal,
  typeLabel,
  upcomingWindow,
} from './calendrier';

const ev = (p: Partial<EventDto>): EventDto =>
  ({
    id: 'e',
    teamId: 't1',
    type: 'entrainement',
    title: null,
    startsAt: '2026-09-21T19:00',
    endsAt: '2026-09-21T20:30',
    meetingAt: null,
    location: null,
    notes: null,
    createdAt: '',
    updatedAt: '',
    ...p,
  }) as EventDto;

describe('calendrier — arithmétique en texte', () => {
  it('dateOf / timeOf / monthOf découpent sans parser', () => {
    expect(dateOf('2026-09-26T13:00')).toBe('2026-09-26');
    expect(timeOf('2026-09-26T13:00')).toBe('13:00');
    expect(monthOf('2026-09-26')).toBe('2026-09');
  });
  it('addDays et addMonths traversent fin de mois, fin d’année et années bissextiles', () => {
    expect(addDays('2026-09-30', 1)).toBe('2026-10-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
  it('addMinutes : +90 min, passage de minuit, et jour du changement d’heure sans décalage', () => {
    expect(addMinutes('2026-09-26T13:00', 90)).toBe('2026-09-26T14:30');
    expect(addMinutes('2026-09-26T23:30', 90)).toBe('2026-09-27T01:00');
    expect(addMinutes('2026-10-25T01:30', 90)).toBe('2026-10-25T03:00');
    expect(addMinutes('2026-03-29T01:30', 90)).toBe('2026-03-29T03:00');
  });
  it('todayLocal renvoie la date du navigateur en YYYY-MM-DD', () => {
    expect(todayLocal(new Date(2026, 8, 21, 23, 30))).toBe('2026-09-21');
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

describe('calendrier — fenêtres et groupement', () => {
  it('upcomingWindow / pastWindow', () => {
    expect(upcomingWindow('2026-09-21')).toEqual({
      from: '2026-09-21',
      to: '2027-09-21',
    });
    expect(pastWindow('2026-09-21')).toEqual({
      from: '2025-09-21',
      to: '2026-09-20',
    });
  });
  it('groupByDay conserve l’ordre et regroupe par date', () => {
    const a = ev({ id: 'a', startsAt: '2026-09-21T19:00' });
    const b = ev({ id: 'b', startsAt: '2026-09-23T18:00' });
    const c = ev({ id: 'c', startsAt: '2026-09-23T19:00' });
    const byStart = (e: EventDto) => dateOf(e.startsAt);
    expect(groupByDay([a, b, c], byStart)).toEqual([
      { date: '2026-09-21', events: [a] },
      { date: '2026-09-23', events: [b, c] },
    ]);
    expect(groupByDay([], byStart)).toEqual([]);
  });
});

describe('calendrier — libellés', () => {
  it('eventLabel : titre sinon type + équipe', () => {
    expect(eventLabel({ type: 'entrainement', title: null }, 'U13')).toBe(
      'Entraînement U13',
    );
    expect(eventLabel({ type: 'match', title: null }, 'Séniors F')).toBe(
      'Match Séniors F',
    );
    expect(
      eventLabel({ type: 'match', title: 'Plateau U13 à Nay' }, 'U13'),
    ).toBe('Plateau U13 à Nay');
    expect(typeLabel('entrainement')).toBe('Entraînement');
  });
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
