import type { PublicEventDto } from '@pumas/shared-contracts';
import { dayPhrase, dayTitle, showTeam, timeRange } from './event-format';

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

describe('dayTitle / dayPhrase', () => {
  it('dayTitle : jour capitalisé, sans année', () => {
    expect(dayTitle('2026-11-12')).toBe('Jeudi 12 novembre');
  });

  it('dayTitle : le 1er du mois prend son ordinal, pas les 11 et 21', () => {
    expect(dayTitle('2026-12-01')).toBe('Mardi 1er décembre');
    expect(dayTitle('2026-12-11')).toBe('Vendredi 11 décembre');
    expect(dayTitle('2026-12-21')).toBe('Lundi 21 décembre');
  });

  it('dayPhrase : en minuscule, avec l’année', () => {
    expect(dayPhrase('2026-11-08')).toBe('dimanche 8 novembre 2026');
    expect(dayPhrase('2026-12-01')).toBe('mardi 1er décembre 2026');
  });
});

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
