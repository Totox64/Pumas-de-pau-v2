import type { PublicEventDto } from '@pumas/shared-contracts';
import {
  defaultSelectedDay,
  filterByTeam,
  monthNavigation,
  teamOptions,
} from './calendar-state';

let seq = 0;
function ev(over: Partial<PublicEventDto> = {}): PublicEventDto {
  seq += 1;
  return {
    id: `e${seq}`,
    type: 'entrainement',
    title: 'Entraînement',
    teamName: 'Seniors',
    startsAt: '2026-11-05T18:00',
    endsAt: '2026-11-05T20:00',
    location: null,
    ...over,
  };
}

describe('calendar-state', () => {
  it('teamOptions : noms distincts triés en français, équipe sélectionnée absente ajoutée', () => {
    const events = [
      ev({ teamName: 'Seniors' }),
      ev({ teamName: '12U' }),
      ev({ teamName: 'Seniors' }),
      ev({ teamName: 'Élite' }),
    ];
    expect(teamOptions(events, null)).toEqual(['12U', 'Élite', 'Seniors']);
    expect(teamOptions(events, 'Softball')).toEqual([
      '12U',
      'Élite',
      'Seniors',
      'Softball',
    ]);
  });

  it('filterByTeam : égalité stricte sur le nom, null = toutes', () => {
    const events = [
      ev({ teamName: 'Seniors' }),
      ev({ teamName: '12U' }),
      ev({ teamName: 'Seniors' }),
      ev({ teamName: 'Élite' }),
    ];
    expect(filterByTeam(events, 'Seniors')).toHaveLength(2);
    expect(filterByTeam(events, null)).toHaveLength(4);
    expect(filterByTeam(events, 'seniors')).toHaveLength(0);
  });

  it('defaultSelectedDay : aujourd’hui dans le mois courant, sinon premier jour avec événement, sinon le 1er du mois', () => {
    expect(defaultSelectedDay('2026-10', '2026-10-31', [])).toBe('2026-10-31');
    expect(
      defaultSelectedDay('2026-11', '2026-10-31', ['2026-11-12', '2026-11-03']),
    ).toBe('2026-11-03');
    expect(defaultSelectedDay('2026-11', '2026-10-31', [])).toBe('2026-11-01');
  });

  it('monthNavigation : précédent désactivé sur le mois courant, suivant désactivé à +12', () => {
    expect(monthNavigation('2026-10', '2026-10-31')).toEqual({
      previous: null,
      next: '2026-11',
      isCurrent: true,
    });
    expect(monthNavigation('2027-10', '2026-10-31')).toEqual({
      previous: '2027-09',
      next: null,
      isCurrent: false,
    });
  });
});
