import type { PublicEventDto } from '@pumas/shared-contracts';
import { timeRange } from '../../shared/event-format';
import {
  defaultSelectedDay,
  eventsByDate,
  filterByTeam,
  monthNavigation,
  teamOptions,
  visibleInCell,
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

  it('eventsByDate : un événement qui enjambe minuit reste sur son jour de début', () => {
    const late = ev({
      startsAt: '2026-11-05T23:00',
      endsAt: '2026-11-06T01:00',
    });
    expect([...eventsByDate([late]).keys()]).toEqual(['2026-11-05']);
    expect(timeRange(late.startsAt, late.endsAt)).toBe('23:00 – 01:00');
  });

  it('eventsByDate : conserve l’ordre d’entrée dans chaque jour', () => {
    const a = ev();
    const b = ev({ startsAt: '2026-11-06T10:00' });
    const c = ev();
    const map = eventsByDate([a, b, c]);
    expect(map.get('2026-11-05')).toEqual([a, c]);
    expect(map.get('2026-11-06')).toEqual([b]);
  });

  it('visibleInCell : 3 affichés, au-delà 2 et +N', () => {
    const [a, b, c, d] = [ev(), ev(), ev(), ev()];
    expect(visibleInCell([a, b, c])).toEqual({ shown: [a, b, c], more: 0 });
    expect(visibleInCell([a, b, c, d])).toEqual({ shown: [a, b], more: 2 });
  });

  it('defaultSelectedDay : aujourd’hui dans le mois courant, sinon premier jour avec événement, sinon null', () => {
    expect(defaultSelectedDay('2026-10', '2026-10-31', [])).toBe('2026-10-31');
    expect(
      defaultSelectedDay('2026-11', '2026-10-31', ['2026-11-12', '2026-11-03']),
    ).toBe('2026-11-03');
    expect(defaultSelectedDay('2026-11', '2026-10-31', [])).toBeNull();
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
