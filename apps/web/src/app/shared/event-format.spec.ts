import type { PublicEventDto } from '@pumas/shared-contracts';
import { showTeam, timeRange } from './event-format';

function event(title: string): PublicEventDto {
  return {
    id: 'e1',
    type: 'entrainement',
    title,
    teamName: 'Pumas',
    startsAt: '2026-11-01T10:00',
    endsAt: '2026-11-01T12:00',
    location: null,
  };
}

describe('event-format', () => {
  it('timeRange n’affiche que les heures, même au-delà de minuit', () => {
    expect(timeRange('2026-11-01T22:00', '2026-11-02T01:00')).toBe(
      '22:00 – 01:00',
    );
  });

  it('showTeam est faux quand le titre contient le nom de l’équipe', () => {
    expect(showTeam(event('Match Pumas'))).toBe(false);
    expect(showTeam(event('Entraînement'))).toBe(true);
  });
});
