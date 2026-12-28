import {
  EMPTY_REQUIREMENT,
  type EventListItemDto,
  type MatchEventDto,
  type MatchOfficialsSummaryDto,
  type OverviewDiplomaDto,
  type OverviewPersonDto,
  plannedInvitation,
} from '@pumas/shared-contracts';
import {
  MY_STATUS_ICONS,
  eventStateIcon,
  formatLockedAt,
  matchesStaffing,
  openedLine,
  openingHint,
  openingLine,
  myStatus,
  myStatusLabel,
  myStatusShortLabel,
  officialsLine,
  requirementSummary,
  staffingLabel,
  STAFFING_FILTER_LABELS,
  STAFFING_FILTER_ORDER,
  levelCode,
  TRACK_LABELS,
  diplomasByTrack,
  VALIDITY_LABELS,
  formatIsoDate,
  validityDetail,
  activityLabel,
  needsOfficialRole,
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
  opened: true,
  opening: null,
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

  it.each([
    ['verrouillé', true],
    ['commencé', false],
  ])(
    'myStatus : null pour un match %s sans réponse, même avec des postes éligibles',
    (_case, locked) => {
      expect(
        myStatus(
          sum({
            locked,
            mine: {
              eligiblePosts: ['arbitre'],
              response: null,
              retained: false,
              canRespond: false,
            },
          }),
        ),
      ).toBeNull();
    },
  );

  it('myStatus : null tant que le volet officiels est à valider, même avec des postes éligibles', () => {
    expect(
      myStatus(
        sum({
          validated: false,
          opened: false,
          opening: null,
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
    expect(
      myStatusLabel(
        sum({
          locked: true,
          mine: {
            ...mine,
            retained: true,
            response: { response: 'present', post: 'scoreur' },
          },
        }),
      ),
    ).toBe('Retenu · Scoreur');
    expect(
      myStatusLabel(
        sum({
          locked: true,
          mine: {
            ...mine,
            response: { response: 'present', post: 'scoreur' },
          },
        }),
      ),
    ).toBe('Non retenu');
  });

  it('MY_STATUS_ICONS : une icône Material par statut personnel', () => {
    expect(MY_STATUS_ICONS).toEqual({
      'to-answer': 'schedule',
      present: 'check',
      absent: 'close',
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

  it('formatLockedAt : « 22/09 à 18:42 » en heure de Paris (été, UTC+2)', () => {
    expect(formatLockedAt('2026-09-22T16:42:00.000Z')).toBe('22/09 à 18:42');
  });

  it('formatLockedAt : le jour bascule à Paris en hiver (UTC+1)', () => {
    expect(formatLockedAt('2026-12-31T23:42:00.000Z')).toBe('01/01 à 00:42');
  });

  it('formatLockedAt : le jour bascule à Paris en été (UTC+2)', () => {
    expect(formatLockedAt('2026-09-23T22:42:00.000Z')).toBe('24/09 à 00:42');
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
    isPrivate: false,
    seriesId: null,
    invitation: plannedInvitation('2026-09-26T13:00'),
    createdAt: '',
    updatedAt: '',
    officials: REQ,
    locked: false,
    lockedAt: null,
    officialsValidatedAt: validatedAt,
    officialsOpening: { leadDays: 0, openAt: null, openedAt: validatedAt },
  });
  const row = (
    event: EventListItemDto['event'],
    officials: MatchOfficialsSummaryDto | null,
  ): EventListItemDto => ({
    event,
    editable: false,
    officials,
    attendance: null,
  });
  const VALIDATED = '2026-09-01T10:00:00.000Z';
  const answered = {
    eligiblePosts: ['arbitre' as const],
    response: { response: 'present' as const, post: 'arbitre' as const },
    retained: false,
    canRespond: true,
  };

  it('officiel avant l’ouverture : pas de triangle ; admin officiels et éditeur le gardent', () => {
    const mine = { ...answered, response: null, canRespond: false };
    const official = sum({ opened: false, mine });
    expect(eventStateIcon(row(match(VALIDATED), official))).toBeNull();
    expect(
      eventStateIcon({
        ...row(match(VALIDATED), official),
        editable: true,
      }),
    ).toBe('warning');
    expect(
      eventStateIcon(
        row(
          match(VALIDATED),
          sum({
            opened: false,
            opening: { leadDays: 15, openAt: null, openedAt: null },
            mine,
          }),
        ),
      ),
    ).toBe('warning');
  });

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
      isPrivate: false,
      seriesId: null,
      invitation: plannedInvitation('2026-09-26T18:00'),
      createdAt: '',
      updatedAt: '',
    };
    expect(eventStateIcon(row(training, null))).toBeNull();
  });
});

const od = (p: Partial<OverviewDiplomaDto>): OverviewDiplomaDto => ({
  code: 'AF1',
  obtainedAt: '2020-03-01',
  active: null,
  validity: 'valid',
  expiresAt: null,
  ...p,
});

describe('officials administration labels', () => {
  it('labels the tracks', () => {
    expect(TRACK_LABELS).toEqual({
      core: 'Socle',
      umpire: 'Arbitrage',
      scorer: 'Scorage',
      coaching: 'Encadrement',
    });
  });

  it('groups diplomas by track in contract order, omitting empty tracks', () => {
    const groups = diplomasByTrack();
    expect(groups.map((g) => g.track)).toEqual([
      'core',
      'umpire',
      'scorer',
      'coaching',
    ]);
    expect(groups[0].label).toBe('Socle');
    expect(groups.every((g) => g.diplomas.length > 0)).toBe(true);
    expect(groups.flatMap((g) => g.diplomas.map((d) => d.code))).toContain(
      'AF2_B',
    );
  });

  it('labels the validity states', () => {
    expect(VALIDITY_LABELS).toEqual({
      valid: 'Valide',
      invalid: 'Non valide',
      'missing-date': 'Date manquante',
    });
  });

  it('formats an ISO date as dd/MM/yyyy', () => {
    expect(formatIsoDate('2026-03-07')).toBe('07/03/2026');
  });

  it('details the validity', () => {
    expect(
      validityDetail(od({ validity: 'invalid', expiresAt: '2025-01-31' }), 5),
    ).toBe('expiré le 31/01/2025');
    expect(
      validityDetail(od({ validity: 'missing-date', obtainedAt: null }), 3),
    ).toBe('durée 3 ans');
    expect(
      validityDetail(od({ validity: 'missing-date', obtainedAt: null }), 1),
    ).toBe('durée 1 an');
    expect(validityDetail(od({ expiresAt: '2030-03-01' }), 10)).toBe(
      'jusqu’au 01/03/2030',
    );
    expect(validityDetail(od({}), null)).toBe('sans péremption');
    expect(
      validityDetail(od({ validity: 'missing-date', obtainedAt: null }), null),
    ).toBe('');
  });

  it('labels the activity', () => {
    expect(activityLabel(null, false)).toBe('');
    expect(activityLabel(true, false)).toBe('Actif');
    expect(activityLabel(true, true)).toBe('Oui');
    expect(activityLabel(false, false)).toBe('Inactif');
    expect(activityLabel(false, true)).toBe('Non');
  });

  it('flags people with a post diploma but no official role', () => {
    const person = (
      isOfficial: boolean,
      code: OverviewDiplomaDto['code'],
    ): OverviewPersonDto => ({
      id: 'u',
      firstName: 'A',
      lastName: 'B',
      isOfficial,
      diplomas: [od({ code })],
    });
    expect(needsOfficialRole(person(false, 'AF1'))).toBe(true);
    expect(needsOfficialRole(person(true, 'AF1'))).toBe(false);
    expect(needsOfficialRole(person(false, 'DFA'))).toBe(false);
  });
});

describe('myStatusLabel avec qualificatif', () => {
  const mine = {
    eligiblePosts: ['arbitre' as const],
    retained: false,
    canRespond: true,
  };
  it('le qualificatif suit le statut, sauf quand le poste est donné', () => {
    expect(
      myStatusLabel(
        sum({
          mine: { ...mine, response: { response: 'absent' } },
        }),
        'Officiel',
      ),
    ).toBe('Absent · Officiel');
    expect(
      myStatusLabel(sum({ mine: { ...mine, response: null } }), 'Officiel'),
    ).toBe('À répondre · Officiel');
    expect(
      myStatusLabel(
        sum({
          locked: true,
          mine: { ...mine, response: { response: 'present', post: 'arbitre' } },
        }),
        'Officiel',
      ),
    ).toBe('Non retenu · Officiel');
    expect(
      myStatusLabel(
        sum({
          mine: { ...mine, response: { response: 'present', post: 'arbitre' } },
        }),
        'Officiel',
      ),
    ).toBe('Présent · Arbitre');
    expect(
      myStatusLabel(
        sum({
          locked: true,
          mine: {
            ...mine,
            eligiblePosts: ['scoreur'],
            retained: true,
            response: { response: 'present', post: 'scoreur' },
          },
        }),
        'Officiel',
      ),
    ).toBe('Retenu · Scoreur');
    expect(
      myStatusLabel(
        sum({
          mine: { ...mine, response: { response: 'absent' } },
        }),
      ),
    ).toBe('Absent');
  });
});

describe('myStatusShortLabel', () => {
  const mine = {
    eligiblePosts: ['scoreur' as const],
    retained: false,
    canRespond: true,
  };
  const present = { response: 'present' as const, post: 'scoreur' as const };
  it.each([
    ['présent', 'Scoreur', sum({ mine: { ...mine, response: present } })],
    [
      'présent arbitre',
      'Arbitre',
      sum({
        mine: {
          ...mine,
          eligiblePosts: ['arbitre'],
          response: { response: 'present', post: 'arbitre' },
        },
      }),
    ],
    [
      'retenu',
      'Scoreur',
      sum({
        locked: true,
        mine: { ...mine, response: present, retained: true },
      }),
    ],
    [
      'verrouillé non retenu',
      'Officiel',
      sum({ locked: true, mine: { ...mine, response: present } }),
    ],
    [
      'absent',
      'Officiel',
      sum({ mine: { ...mine, response: { response: 'absent' } } }),
    ],
    ['sans réponse', 'Officiel', sum({ mine: { ...mine, response: null } })],
  ] as const)('%s → %s', (_state, expected, summary) => {
    expect(myStatusShortLabel(summary, 'Officiel')).toBe(expected);
  });
  it('null sans statut', () => {
    expect(myStatusShortLabel(sum({ mine: null }), 'Officiel')).toBeNull();
  });
});

describe('textes de l’ouverture aux officiels', () => {
  const NOW = '2026-12-28T10:00';
  const START = '2027-02-20T14:00';

  it('openingHint : date calculée, ou dès l’enregistrement', () => {
    expect(openingHint(START, 15, NOW)).toBe(
      'Ouverture le ven. 5 févr. à 14:00',
    );
    expect(openingHint(START, 0, NOW)).toBe('Ouverture dès l’enregistrement');
    expect(openingHint(START, 90, NOW)).toBe('Ouverture dès l’enregistrement');
  });

  it('openingLine : date à venir et délai, rien une fois passée ou sans date', () => {
    const planned = {
      leadDays: 15,
      openAt: '2027-02-05T14:00',
      openedAt: null,
    };
    expect(openingLine(planned, NOW)).toBe(
      'Ouverture le ven. 5 févr. à 14:00 · 15 jours avant',
    );
    expect(openingLine(planned, '2027-02-05T14:00')).toBeNull();
    expect(
      openingLine({ leadDays: 0, openAt: null, openedAt: null }, NOW),
    ).toBeNull();
  });

  it('openedLine : l’instant UTC en heure du club', () => {
    expect(openedLine('2026-12-28T09:00:00.000Z')).toBe(
      'Ouvert aux officiels depuis le lun. 28 déc. à 10:00',
    );
  });
});
