import {
  PUBLIC_CALENDAR_MONTHS_AHEAD,
  PUBLIC_EVENTS_WINDOW_DAYS,
  parsePublicMonth,
  publicCalendarMonths,
  publicEventsWindow,
  publicMonthWindow,
  publicTeamNames,
} from './public-events';

describe('publicEventsWindow', () => {
  it('la fenêtre est de 7 jours', () => {
    expect(PUBLIC_EVENTS_WINDOW_DAYS).toBe(7);
  });

  it('va du début du jour à la fin du 7e jour inclus', () => {
    expect(publicEventsWindow('2026-10-31T14:05')).toEqual({
      from: '2026-10-31T00:00',
      to: '2026-11-06T23:59',
    });
  });

  it('enjambe la fin d’année', () => {
    expect(publicEventsWindow('2026-12-30T08:00').to).toBe('2027-01-05T23:59');
  });

  it('le jour du changement d’heure compte comme un jour', () => {
    expect(publicEventsWindow('2026-10-24T09:00').to).toBe('2026-10-30T23:59');
  });
});

describe('publicCalendarMonths', () => {
  it('va du mois courant au mois courant + 12, année traversée', () => {
    expect(publicCalendarMonths('2026-12-31')).toEqual({
      first: '2026-12',
      last: '2027-12',
    });
    expect(PUBLIC_CALENDAR_MONTHS_AHEAD).toBe(12);
  });
});

describe('publicMonthWindow', () => {
  it('couvre le mois entier, février bissextile compris', () => {
    expect(publicMonthWindow('2026-11')).toEqual({
      from: '2026-11-01T00:00',
      to: '2026-11-30T23:59',
    });
    expect(publicMonthWindow('2028-02').to).toBe('2028-02-29T23:59');
  });
});

describe('parsePublicMonth', () => {
  const today = '2026-10-31';
  it('absent → undefined ; mois courant et +12 acceptés', () => {
    expect(parsePublicMonth(undefined, today)).toBeUndefined();
    expect(parsePublicMonth('2026-10', today)).toBe('2026-10');
    expect(parsePublicMonth('2027-10', today)).toBe('2027-10');
  });
  it('passé, +13, mal formé → null', () => {
    for (const raw of [
      '2026-09',
      '2027-11',
      '2026-13',
      '2026-1',
      'novembre',
      '2026-10-01',
      '',
    ]) {
      expect(parsePublicMonth(raw, today)).toBeNull();
    }
  });
});

describe('publicTeamNames', () => {
  it('rend les équipes d’un « Autre », aucune s’il n’en a pas', () => {
    expect(
      publicTeamNames({ teamName: 'U11, U13', teamNames: ['U11', 'U13'] }),
    ).toEqual(['U11', 'U13']);
    expect(publicTeamNames({ teamName: '', teamNames: [] })).toEqual([]);
  });

  it('rend l’équipe unique d’un match ou d’un entraînement', () => {
    expect(publicTeamNames({ teamName: 'U13' })).toEqual(['U13']);
  });
});
