import {
  EMPTY_REQUIREMENT,
  type EventListItemDto,
  type MatchEventDto,
  type MatchOfficialsSummaryDto,
} from '@pumas/shared-contracts';
import {
  MY_STATUS_ICONS,
  eventStateIcon,
  formatLockedAt,
  matchesStaffing,
  myStatus,
  myStatusLabel,
  officialsLine,
  requirementSummary,
  staffingLabel,
  STAFFING_FILTER_LABELS,
  STAFFING_FILTER_ORDER,
  levelCode,
} from './officials-display';

const REQ = {
  arbitre: { count: 2, minLevel: 1 },
  scoreur: { count: 1, minLevel: 2 },
};
const sum = (
  p: Partial<MatchOfficialsSummaryDto>,
): MatchOfficialsSummaryDto => ({
  requirement: REQ,
  locked: false,
  lockedAt: null,
  validated: true,
  staffing: 'insufficient',
  counts: {
    arbitre: { present: 1, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  },
  mine: null,
  ...p,
});

describe('officials-display', () => {
  it('levelCode : AF1/AF2 et SF1/SF2 pour les niveaux de besoin, niveau brut sinon', () => {
    expect(levelCode('arbitre', 1)).toBe('AF1');
    expect(levelCode('arbitre', 2)).toBe('AF2');
    expect(levelCode('scoreur', 1)).toBe('SF1');
    expect(levelCode('scoreur', 2)).toBe('SF2');
    expect(levelCode('arbitre', 3)).toBe('3');
  });

  it('requirementSummary : codes de niveau, postes à 0 omis, tiret sans besoin', () => {
    expect(requirementSummary(REQ)).toBe('2 AF1 · 1 SF2');
    expect(
      requirementSummary({ ...REQ, scoreur: { count: 0, minLevel: null } }),
    ).toBe('2 AF1');
    expect(requirementSummary(EMPTY_REQUIREMENT)).toBe('—');
  });

  it('officialsLine : présents / besoin, puis « Liste arrêtée » une fois verrouillé', () => {
    expect(officialsLine(sum({}))).toBe('1/2 arbitres · 0/1 scoreur');
    expect(
      officialsLine(
        sum({
          locked: true,
          counts: {
            arbitre: { present: 3, retained: 2 },
            scoreur: { present: 1, retained: 1 },
          },
        }),
      ),
    ).toBe('Liste arrêtée · 2 arbitres, 1 scoreur');
    expect(
      officialsLine(sum({ requirement: EMPTY_REQUIREMENT, staffing: 'none' })),
    ).toBe('');
  });

  it('myStatus : à répondre / présent / absent / retenu / non retenu, null sans rôle ou sans poste éligible', () => {
    expect(myStatus(sum({}))).toBeNull();
    expect(
      myStatus(
        sum({
          mine: {
            eligiblePosts: ['arbitre'],
            response: null,
            retained: false,
            canRespond: true,
          },
        }),
      ),
    ).toBe('to-answer');
    expect(
      myStatus(
        sum({
          mine: {
            eligiblePosts: [],
            response: null,
            retained: false,
            canRespond: false,
          },
        }),
      ),
    ).toBeNull();
    expect(
      myStatus(
        sum({
          mine: {
            eligiblePosts: ['arbitre'],
            response: { response: 'present', post: 'arbitre' },
            retained: false,
            canRespond: true,
          },
        }),
      ),
    ).toBe('present');
    expect(
      myStatus(
        sum({
          mine: {
            eligiblePosts: ['arbitre'],
            response: { response: 'absent' },
            retained: false,
            canRespond: true,
          },
        }),
      ),
    ).toBe('absent');
    expect(
      myStatus(
        sum({
          locked: true,
          mine: {
            eligiblePosts: ['arbitre'],
            response: { response: 'present', post: 'arbitre' },
            retained: true,
            canRespond: false,
          },
        }),
      ),
    ).toBe('retained');
    expect(
      myStatus(
        sum({
          locked: true,
          mine: {
            eligiblePosts: ['arbitre'],
            response: { response: 'present', post: 'arbitre' },
            retained: false,
            canRespond: false,
          },
        }),
      ),
    ).toBe('not-retained');
  });

  it('myStatus : null tant que le volet officiels est à valider, même avec des postes éligibles', () => {
    expect(
      myStatus(
        sum({
          validated: false,
          mine: {
            eligiblePosts: ['arbitre'],
            response: null,
            retained: false,
            canRespond: false,
          },
        }),
      ),
    ).toBeNull();
  });

  it('myStatusLabel : libellé du statut, poste précisé une fois présent ; null sans statut', () => {
    const mine = {
      eligiblePosts: ['arbitre' as const],
      retained: false,
      canRespond: true,
    };
    expect(myStatusLabel(sum({}))).toBeNull();
    expect(myStatusLabel(sum({ mine: { ...mine, response: null } }))).toBe(
      'À répondre',
    );
    expect(
      myStatusLabel(
        sum({
          mine: {
            ...mine,
            response: { response: 'present', post: 'arbitre' },
          },
        }),
      ),
    ).toBe('Présent · Arbitre');
    expect(
      myStatusLabel(
        sum({
          mine: { ...mine, response: { response: 'absent' } },
        }),
      ),
    ).toBe('Absent');
  });

  it('MY_STATUS_ICONS : une icône Material par statut personnel', () => {
    expect(MY_STATUS_ICONS).toEqual({
      'to-answer': 'help',
      present: 'check_circle',
      absent: 'cancel',
      retained: 'verified',
      'not-retained': 'remove_circle',
    });
  });

  it('staffingLabel et matchesStaffing', () => {
    expect(staffingLabel(sum({}))).toBe('Effectif insuffisant');
    expect(staffingLabel(sum({ staffing: 'complete' }))).toBe(
      'Effectif complet',
    );
    expect(staffingLabel(sum({ staffing: 'none' }))).toBeNull();
    expect(matchesStaffing(sum({}), 'insufficient')).toBe(true);
    expect(matchesStaffing(sum({ locked: true }), 'locked')).toBe(true);
    expect(matchesStaffing(sum({}), 'unlocked')).toBe(true);
    expect(matchesStaffing(sum({ staffing: 'none' }), 'complete')).toBe(false);
  });

  it('formatLockedAt : « 22/09 à 18:42 » en heure locale du navigateur', () => {
    expect(formatLockedAt('2026-09-22T16:42:00.000Z')).toMatch(
      /^22\/09 à \d{2}:\d{2}$/,
    );
  });
});

describe('volet à valider', () => {
  const pending = sum({ validated: false, staffing: 'insufficient' });
  it('officialsLine et staffingLabel', () => {
    expect(officialsLine(pending)).toBe('À valider');
    expect(staffingLabel(pending)).toBeNull();
    expect(staffingLabel(sum({ validated: true }))).toBe(
      'Effectif insuffisant',
    );
  });
  it('filtre Effectif : a-valider en tête, insuffisant/complet exigent la validation', () => {
    expect(STAFFING_FILTER_ORDER[0]).toBe('a-valider');
    expect(STAFFING_FILTER_LABELS['a-valider']).toBe('À valider');
    expect(matchesStaffing(pending, 'a-valider')).toBe(true);
    expect(matchesStaffing(pending, 'insufficient')).toBe(false);
    expect(matchesStaffing(sum({ validated: true }), 'a-valider')).toBe(false);
  });
});

describe('eventStateIcon : statut personnel > état global « à valider » > verrou > effectif insuffisant', () => {
  const match = (validatedAt: string | null): MatchEventDto => ({
    id: 'm',
    teamId: 't',
    type: 'match',
    title: null,
    startsAt: '2026-09-26T13:00',
    endsAt: '2026-09-26T15:00',
    meetingAt: null,
    location: null,
    notes: null,
    createdAt: '',
    updatedAt: '',
    officials: REQ,
    locked: false,
    lockedAt: null,
    officialsValidatedAt: validatedAt,
  });
  const row = (
    event: EventListItemDto['event'],
    officials: MatchOfficialsSummaryDto | null,
  ): EventListItemDto => ({ event, editable: false, officials });
  const VALIDATED = '2026-09-01T10:00:00.000Z';
  const answered = {
    eligiblePosts: ['arbitre' as const],
    response: { response: 'present' as const, post: 'arbitre' as const },
    retained: false,
    canRespond: true,
  };

  it('un statut personnel l’emporte (aucune icône d’état), même verrouillé', () => {
    expect(
      eventStateIcon(
        row(match(VALIDATED), sum({ mine: answered, locked: true })),
      ),
    ).toBeNull();
  });

  it('état global « à valider » (pendingFacets) avant verrou et effectif', () => {
    expect(
      eventStateIcon(row(match(null), sum({ validated: false, locked: true }))),
    ).toBe('pending_actions');
  });

  it('puis verrou, puis effectif insuffisant, sinon rien', () => {
    expect(eventStateIcon(row(match(VALIDATED), sum({ locked: true })))).toBe(
      'lock',
    );
    expect(eventStateIcon(row(match(VALIDATED), sum({})))).toBe('warning');
    expect(
      eventStateIcon(row(match(VALIDATED), sum({ staffing: 'complete' }))),
    ).toBeNull();
  });

  it('entraînement : aucune icône', () => {
    const training: EventListItemDto['event'] = {
      id: 'e',
      teamId: 't',
      type: 'entrainement',
      title: null,
      startsAt: '2026-09-26T18:00',
      endsAt: '2026-09-26T19:30',
      meetingAt: null,
      location: null,
      notes: null,
      createdAt: '',
      updatedAt: '',
    };
    expect(eventStateIcon(row(training, null))).toBeNull();
  });
});
