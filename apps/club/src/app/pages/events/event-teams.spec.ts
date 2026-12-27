import { plannedInvitation, type EventDto } from '@pumas/shared-contracts';
import { eventTeamNames } from './event-teams';

const base = {
  id: 'e1',
  startsAt: '2027-01-30T10:00',
  endsAt: '2027-01-30T12:00',
  meetingAt: null,
  location: null,
  notes: null,
  isPrivate: false,
  seriesId: null,
  invitation: plannedInvitation('2027-01-30T10:00'),
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
};

describe('eventTeamNames', () => {
  const teamName = (id: string) => `Équipe ${id}`;

  it('nomme l’équipe d’un entraînement d’après le référentiel', () => {
    const training: EventDto = {
      ...base,
      type: 'entrainement',
      teamId: 't1',
      title: null,
    };
    expect(eventTeamNames(training, teamName)).toBe('Équipe t1');
  });

  it('reprend les noms portés par un « Autre », aucun sans équipe', () => {
    const other: EventDto = {
      ...base,
      type: 'autre',
      title: 'Repas',
      roles: [],
      teams: [
        { id: 'a', name: 'U11', inviteesMode: 'team' },
        { id: 'b', name: 'U13', inviteesMode: 'team' },
      ],
    };
    expect(eventTeamNames(other, teamName)).toBe('U11, U13');
    expect(eventTeamNames({ ...other, teams: [] }, teamName)).toBe('');
  });
});
