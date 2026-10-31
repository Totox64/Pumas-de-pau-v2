import { PUBLIC_EVENTS_WINDOW_DAYS, publicEventsWindow } from './public-events';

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
