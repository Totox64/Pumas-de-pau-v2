import type { PublicEventDto } from '@pumas/shared-contracts';
import { formatPeriod, groupByDay, showTeam, timeRange } from './week-days';

function event(
  startsAt: string,
  endsAt: string,
  title = 'Entraînement',
): PublicEventDto {
  return {
    id: startsAt,
    type: 'entrainement',
    title,
    teamName: 'Pumas',
    startsAt,
    endsAt,
    location: null,
  };
}

describe('week-days', () => {
  it('groupe par jour de début, étiquettes Aujourd’hui / Demain / jour de semaine, numéro sans zéro', () => {
    const groups = groupByDay(
      [
        event('2026-10-31T18:00', '2026-10-31T20:00'),
        event('2026-11-01T10:00', '2026-11-01T12:00'),
        event('2026-11-01T14:00', '2026-11-01T16:00'),
        event('2026-11-03T18:00', '2026-11-03T20:00'),
      ],
      '2026-10-31',
    );
    expect(groups.map((g) => g.label)).toEqual([
      "Aujourd'hui",
      'Demain',
      'Mardi',
    ]);
    expect(groups.map((g) => g.dayNumber)).toEqual(['31', '1', '3']);
    expect(groups.map((g) => g.month)).toEqual([
      'octobre',
      'novembre',
      'novembre',
    ]);
    expect(groups.map((g) => g.events.length)).toEqual([1, 2, 1]);
    expect(groups.map((g) => g.isToday)).toEqual([true, false, false]);
  });

  it('sans événement aujourd’hui, aucun groupe isToday et le premier groupe est « Demain »', () => {
    const groups = groupByDay(
      [event('2026-11-01T10:00', '2026-11-01T12:00')],
      '2026-10-31',
    );
    expect(groups.some((g) => g.isToday)).toBe(false);
    expect(groups[0].label).toBe('Demain');
  });

  it('un événement qui enjambe minuit reste sur son jour de début et sa plage n’affiche que les heures', () => {
    const e = event('2026-11-01T22:00', '2026-11-02T01:00');
    const groups = groupByDay([e], '2026-10-31');
    expect(groups[0].date).toBe('2026-11-01');
    expect(timeRange(e.startsAt, e.endsAt)).toBe('22:00 – 01:00');
  });

  it('formatPeriod : mois différents, même mois et changement d’année', () => {
    expect(formatPeriod('2026-10-31T14:05', '2026-11-06T23:59')).toBe(
      '31 octobre – 6 novembre',
    );
    expect(formatPeriod('2026-11-03T08:00', '2026-11-09T23:59')).toBe(
      '3 – 9 novembre',
    );
    expect(formatPeriod('2026-12-29T08:00', '2027-01-04T23:59')).toBe(
      '29 décembre – 4 janvier',
    );
  });

  it('showTeam est faux quand le titre contient le nom de l’équipe', () => {
    const withTeam = event(
      '2026-11-01T10:00',
      '2026-11-01T12:00',
      'Match Pumas',
    );
    expect(showTeam(withTeam)).toBe(false);
    expect(showTeam(event('2026-11-01T10:00', '2026-11-01T12:00'))).toBe(true);
  });
});
