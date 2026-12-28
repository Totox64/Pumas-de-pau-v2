import type { PublicEventDto } from '@pumas/shared-contracts';
import { showTeam, timeRange, titleBesideTeam } from './event-format';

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

  it.each([
    ['Entraînement 15U', 'entrainement', '15U', 'Entraînement'],
    ['Match R1 Baseball', 'match', 'R1 Baseball', 'Match'],
    ['Autre 12U, 15U', 'autre', '12U, 15U', 'Autre'],
    ['Pumas - Toulouse', 'match', 'R1 Baseball', 'Pumas - Toulouse'],
    [
      'Entraînement 15U au gymnase',
      'entrainement',
      '15U',
      'Entraînement 15U au gymnase',
    ],
  ] as const)(
    'titleBesideTeam : « %s » sous l’équipe',
    (title, type, teamName, expected) => {
      expect(titleBesideTeam({ ...event(title), type, teamName })).toBe(
        expected,
      );
    },
  );
});
