import { dateOf } from '@pumas/shared-contracts';
import { addMinutes, groupByDay, pastWindow, upcomingWindow } from './calendar';

describe('calendrier — arithmétique en texte', () => {
  it('addMinutes : +90 min, passage de minuit, et jour du changement d’heure sans décalage', () => {
    expect(addMinutes('2026-09-26T13:00', 90)).toBe('2026-09-26T14:30');
    expect(addMinutes('2026-09-26T23:30', 90)).toBe('2026-09-27T01:00');
    expect(addMinutes('2026-10-25T01:30', 90)).toBe('2026-10-25T03:00');
    expect(addMinutes('2026-03-29T01:30', 90)).toBe('2026-03-29T03:00');
  });
});

describe('calendrier — fenêtres', () => {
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
