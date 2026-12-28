import { plannedInvitation } from './attendance';
import {
  EVENT_ERROR_CODES,
  EVENT_WINDOW_MAX_DAYS,
  EVENTS_QUERY_PARAMS,
  EVENT_TYPES,
  INVITABLE_ROLES,
  checkEventTimes,
  eventLabel,
  eventTeamIds,
  eventsUrl,
  isEventType,
  parseOfficialsRequirementInput,
  pendingFacets,
  typeLabel,
  validLocalDate,
  validLocalDateTime,
  windowDays,
  type MatchEventDto,
  type OtherEventDto,
  type TrainingEventDto,
} from './events';
import { OFFICIALS_LEAD_DAYS } from './officials';
import { REFERENTIEL_ERROR_CODES } from './referentiel';

describe('EVENT_TYPES / isEventType', () => {
  it('connaît exactement match, entrainement et autre', () => {
    expect(EVENT_TYPES).toEqual(['match', 'entrainement', 'autre']);
    expect(isEventType('autre')).toBe(true);
    expect(isEventType('match')).toBe(true);
    expect(isEventType('entrainement')).toBe(true);
    expect(isEventType('tournoi')).toBe(false);
    expect(isEventType(null)).toBe(false);
  });
});

describe('validLocalDate', () => {
  it('accepte une date calendaire réelle', () => {
    expect(validLocalDate('2026-09-21')).toBe('2026-09-21');
    expect(validLocalDate('2028-02-29')).toBe('2028-02-29');
  });
  it('refuse format, jour inexistant et non-string', () => {
    expect(validLocalDate('2026-9-21')).toBeNull();
    expect(validLocalDate('2026-02-30')).toBeNull();
    expect(validLocalDate('2026-13-01')).toBeNull();
    expect(validLocalDate(20260921)).toBeNull();
    expect(validLocalDate('2026-09-21T18:00')).toBeNull();
  });
});

describe('validLocalDateTime', () => {
  it('accepte YYYY-MM-DDTHH:mm réel', () => {
    expect(validLocalDateTime('2026-09-21T18:00')).toBe('2026-09-21T18:00');
    expect(validLocalDateTime('2026-09-21T00:00')).toBe('2026-09-21T00:00');
    expect(validLocalDateTime('2026-09-21T23:59')).toBe('2026-09-21T23:59');
  });
  it('refuse 31 février, 24:00, secondes, suffixe Z, non-string', () => {
    expect(validLocalDateTime('2026-02-31T18:00')).toBeNull();
    expect(validLocalDateTime('2026-09-21T24:00')).toBeNull();
    expect(validLocalDateTime('2026-09-21T18:60')).toBeNull();
    expect(validLocalDateTime('2026-09-21T18:00:00')).toBeNull();
    expect(validLocalDateTime('2026-09-21T18:00Z')).toBeNull();
    expect(validLocalDateTime(undefined)).toBeNull();
  });
});

describe('checkEventTimes', () => {
  it('fin = début refusée, fin le lendemain acceptée', () => {
    expect(checkEventTimes('2026-09-21T18:00', '2026-09-21T18:00', null)).toBe(
      'END_NOT_AFTER_START',
    );
    expect(checkEventTimes('2026-09-21T18:00', '2026-09-21T17:00', null)).toBe(
      'END_NOT_AFTER_START',
    );
    expect(
      checkEventTimes('2026-09-21T18:00', '2026-09-22T01:00', null),
    ).toBeNull();
  });
  it('rdv = début accepté, rdv après début refusé, rdv null accepté', () => {
    expect(
      checkEventTimes(
        '2026-09-21T18:00',
        '2026-09-21T19:30',
        '2026-09-21T18:00',
      ),
    ).toBeNull();
    expect(
      checkEventTimes(
        '2026-09-21T18:00',
        '2026-09-21T19:30',
        '2026-09-21T17:40',
      ),
    ).toBeNull();
    expect(
      checkEventTimes(
        '2026-09-21T18:00',
        '2026-09-21T19:30',
        '2026-09-21T18:01',
      ),
    ).toBe('MEETING_AFTER_START');
    expect(
      checkEventTimes('2026-09-21T18:00', '2026-09-21T19:30', null),
    ).toBeNull();
  });
  it('signale la fin avant le rendez-vous', () => {
    expect(
      checkEventTimes(
        '2026-09-21T18:00',
        '2026-09-21T18:00',
        '2026-09-21T19:00',
      ),
    ).toBe('END_NOT_AFTER_START');
  });
});

describe('REFERENTIEL_ERROR_CODES', () => {
  it('expose TEAM_HAS_EVENTS', () => {
    expect(REFERENTIEL_ERROR_CODES.TEAM_HAS_EVENTS).toBe('TEAM_HAS_EVENTS');
  });
});

describe('codes d’erreur officiels', () => {
  it('expose MATCH_LOCKED, MATCH_STARTED, NOT_ELIGIBLE, NOT_A_MATCH, NO_OFFICIALS_REQUIRED', () => {
    expect(EVENT_ERROR_CODES).toMatchObject({
      MATCH_LOCKED: 'MATCH_LOCKED',
      MATCH_STARTED: 'MATCH_STARTED',
      NOT_ELIGIBLE: 'NOT_ELIGIBLE',
      NOT_A_MATCH: 'NOT_A_MATCH',
      NO_OFFICIALS_REQUIRED: 'NO_OFFICIALS_REQUIRED',
    });
  });
});

const MATCH: MatchEventDto = {
  id: 'e1',
  teamId: 't1',
  type: 'match',
  title: null,
  startsAt: '2026-09-26T13:00',
  endsAt: '2026-09-26T15:00',
  meetingAt: null,
  location: null,
  notes: null,
  isPrivate: false,
  seriesId: null,
  invitation: plannedInvitation('2026-09-26T13:00'),
  officials: {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  },
  locked: false,
  lockedAt: null,
  officialsValidatedAt: null,
  officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
  createdAt: '',
  updatedAt: '',
};

describe('pendingFacets', () => {
  it('un match sans validation du besoin porte le volet officials en attente', () => {
    expect(pendingFacets(MATCH)).toEqual(['officials']);
  });
  it('un match validé et un entraînement ne portent aucun volet en attente', () => {
    expect(
      pendingFacets({
        ...MATCH,
        officialsValidatedAt: '2026-09-20T10:00:00.000Z',
        officialsOpening: {
          leadDays: 0,
          openAt: null,
          openedAt: '2026-09-20T10:00:00.000Z',
        },
      }),
    ).toEqual([]);
    const training: TrainingEventDto = {
      ...MATCH,
      type: 'entrainement',
    } as TrainingEventDto;
    expect(pendingFacets(training)).toEqual([]);
  });
});

describe('parseOfficialsRequirementInput', () => {
  it('accepte { officials } valide, refuse un corps sans officials ou invalide', () => {
    expect(
      parseOfficialsRequirementInput({ officials: MATCH.officials }),
    ).toEqual({ officials: MATCH.officials });
    expect(parseOfficialsRequirementInput({})).toBeNull();
    expect(parseOfficialsRequirementInput(null)).toBeNull();
    expect(
      parseOfficialsRequirementInput({
        officials: {
          arbitre: { count: 1, minLevel: null },
          scoreur: { count: 0, minLevel: null },
        },
      }),
    ).toBeNull();
  });
});

describe('eventsUrl', () => {
  it('lien vers un évènement et vers la liste filtrée « à valider »', () => {
    expect(eventsUrl({ eventId: 'abc' })).toBe('/evenements?evenement=abc');
    expect(eventsUrl({ staffing: 'a-valider' })).toBe(
      '/evenements?effectif=a-valider',
    );
    expect(EVENTS_QUERY_PARAMS).toEqual({
      event: 'evenement',
      staffing: 'effectif',
      answer: 'reponse',
    });
  });
  it('lien vers un évènement et vers les réponses attendues', () => {
    expect(eventsUrl({ eventId: 'e 1' })).toBe('/evenements?evenement=e%201');
    expect(eventsUrl({ toAnswer: true })).toBe(
      '/evenements?reponse=a-repondre',
    );
  });
  it('encode un id contenant des caractères réservés', () => {
    expect(eventsUrl({ eventId: 'a b&c' })).toBe(
      '/evenements?evenement=a%20b%26c',
    );
  });
});

describe('libellés d’événement', () => {
  it('typeLabel et eventLabel : titre saisi, sinon « <Type> <équipe> »', () => {
    expect(typeLabel('match')).toBe('Match');
    expect(typeLabel('entrainement')).toBe('Entraînement');
    expect(
      eventLabel({ type: 'match', title: 'Pumas – Anglet' }, 'Seniors'),
    ).toBe('Pumas – Anglet');
    expect(eventLabel({ type: 'entrainement', title: null }, '12U')).toBe(
      'Entraînement 12U',
    );
    expect(eventLabel({ type: 'match', title: null }, 'Séniors F')).toBe(
      'Match Séniors F',
    );
  });
});

describe('windowDays', () => {
  it('compte les jours inclus, années bissextiles et changements d’heure compris', () => {
    expect(windowDays('2026-12-01', '2026-12-01')).toBe(1);
    expect(windowDays('2026-03-28', '2026-03-30')).toBe(3);
    expect(windowDays('2028-02-28', '2028-03-01')).toBe(3);
    expect(windowDays('2026-01-01', '2027-02-04')).toBe(EVENT_WINDOW_MAX_DAYS);
  });
});

describe('évènement « Autre »', () => {
  const other = (teamIds: string[]): OtherEventDto => ({
    id: 'e1',
    type: 'autre',
    teams: teamIds.map((id) => ({ id, name: id, inviteesMode: 'team' })),
    roles: [],
    title: 'Photo d’équipe',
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
  });

  it('se nomme « Autre » et s’affiche sous son titre', () => {
    expect(typeLabel('autre')).toBe('Autre');
    expect(eventLabel(other(['U11']), 'U11')).toBe('Photo d’équipe');
  });

  it('eventTeamIds : zéro, une ou trois équipes', () => {
    expect(eventTeamIds(other([]))).toEqual([]);
    expect(eventTeamIds(other(['a']))).toEqual(['a']);
    expect(eventTeamIds(other(['a', 'b', 'c']))).toEqual(['a', 'b', 'c']);
  });

  it('eventTeamIds : l’équipe unique d’un match ou d’un entraînement', () => {
    for (const type of ['match', 'entrainement'] as const)
      expect(eventTeamIds({ type, teamId: 't1' })).toEqual(['t1']);
  });

  it('n’a aucun volet à valider', () => {
    expect(pendingFacets(other(['a']))).toEqual([]);
  });

  it('les rôles invitables sont tous les rôles sauf joueur', () => {
    expect(INVITABLE_ROLES).toEqual([
      'coach',
      'officiel',
      'officiel-admin',
      'bureau-admin',
      'parent',
    ]);
  });
});

describe('parseOfficialsRequirementInput — délai d’ouverture', () => {
  const officials = {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  };

  it('délai absent : accepté et non renvoyé', () => {
    expect(parseOfficialsRequirementInput({ officials })).toEqual({
      officials,
    });
  });

  it.each([0, 1, 365])('délai %s accepté (0 = tout de suite)', (days) => {
    expect(
      parseOfficialsRequirementInput({ officials, officialsLeadDays: days }),
    ).toEqual({ officials, officialsLeadDays: days });
  });

  it.each([-1, 366, 1.5, '15', null])('délai %s refusé', (days) => {
    expect(
      parseOfficialsRequirementInput({ officials, officialsLeadDays: days }),
    ).toBeNull();
  });

  it('délai saisi borné de 1 à 365 jours, 15 par défaut', () => {
    expect(OFFICIALS_LEAD_DAYS).toEqual({ min: 1, max: 365, default: 15 });
  });
});
