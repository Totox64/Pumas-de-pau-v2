import { plannedInvitation, type EventDto } from '@pumas/shared-contracts';
import { eventChangeNotes } from './event-change-notes';

const NAMES: Record<string, string> = { u9: 'U9', u11: 'U11', u13: 'U13' };
const teamName = (id: string) => NAMES[id] ?? id;

const base = {
  id: 'e1',
  startsAt: '2027-01-30T10:00',
  endsAt: '2027-01-30T11:00',
  meetingAt: null,
  location: null,
  notes: null,
  isPrivate: false,
  seriesId: null,
  invitation: plannedInvitation('2027-01-30T10:00'),
  createdAt: '',
  updatedAt: '',
};
const OTHER: EventDto = {
  ...base,
  type: 'autre',
  title: 'Assemblée',
  teams: [
    { id: 'u11', name: 'U11', inviteesMode: 'team' },
    { id: 'u13', name: 'U13', inviteesMode: 'team' },
  ],
  roles: ['bureau-admin'],
};
const MATCH: EventDto = {
  ...base,
  type: 'match',
  teamId: 'u11',
  title: null,
  officials: {
    arbitre: { count: 0, minLevel: null },
    scoreur: { count: 0, minLevel: null },
  },
  locked: false,
  lockedAt: null,
  officialsValidatedAt: null,
  officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
};

const same = {
  type: 'autre' as const,
  teamIds: ['u11', 'u13'],
  roles: ['bureau-admin' as const],
};

describe('eventChangeNotes', () => {
  it('rien à annoncer sans changement', () => {
    expect(eventChangeNotes(OTHER, same, teamName, true)).toEqual([]);
  });

  it('équipe ajoutée et retirée, invitation lancée', () => {
    expect(
      eventChangeNotes(
        OTHER,
        { ...same, teamIds: ['u13', 'u9'] },
        teamName,
        true,
      ),
    ).toEqual([
      'U9 : ses joueurs seront invités et recevront la convocation.',
      'U11 : ses joueurs sortent de la liste, leurs réponses sont effacées et ils sont prévenus. Ceux encore invités par une équipe ou un rôle sont gardés.',
    ]);
  });

  it('invités choisis en sélection : seuls les joueurs cochés d’une équipe ajoutée', () => {
    const next = { ...same, teamIds: ['u11', 'u13', 'u9'], selection: true };
    expect(eventChangeNotes(OTHER, next, teamName, true)).toEqual([
      'U9 : seuls ses joueurs cochés seront invités et recevront la convocation.',
    ]);
    expect(eventChangeNotes(OTHER, next, teamName, false)).toEqual([
      'U9 : seuls ses joueurs cochés seront invités.',
    ]);
  });

  it('rôle ajouté et retiré', () => {
    expect(
      eventChangeNotes(OTHER, { ...same, roles: ['officiel'] }, teamName, true),
    ).toEqual([
      'Officiel : tous les comptes de ce rôle seront invités et recevront la convocation.',
      'Bureau : ses comptes sortent de la liste, leurs réponses sont effacées et ils sont prévenus. Ceux encore invités par une équipe ou un rôle sont gardés.',
    ]);
  });

  it('sans envoi (invitation non lancée ou évènement passé), ni convocation ni avis annoncés', () => {
    expect(
      eventChangeNotes(
        OTHER,
        { ...same, teamIds: ['u13', 'u9'] },
        teamName,
        false,
      ),
    ).toEqual([
      'U9 : ses joueurs seront invités.',
      'U11 : ses joueurs sortent de la liste, leurs réponses sont effacées. Ceux encore invités par une équipe ou un rôle sont gardés.',
    ]);
  });

  it('un match changé en « Autre » perd ses officiels', () => {
    expect(
      eventChangeNotes(
        MATCH,
        { type: 'autre', teamIds: ['u11'], roles: [] },
        teamName,
        true,
      ),
    ).toEqual([
      'Le besoin en officiels et les réponses d’officiat seront effacés.',
    ]);
  });

  it('rien pour un match qui change d’équipe', () => {
    expect(
      eventChangeNotes(
        MATCH,
        { type: 'entrainement', teamIds: ['u13'], roles: [] },
        teamName,
        true,
      ),
    ).toEqual([]);
  });
});
