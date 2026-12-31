import { plannedInvitation } from '@pumas/shared-contracts';
import type { MatchEventDto, TrainingEventDto } from '@pumas/shared-contracts';
import {
  buildDetail,
  buildSummary,
  canSee,
  countsFor,
  eventForReader,
  indexOfficials,
  isEditable,
  isEligiblePresent,
  isRetainable,
  seesOfficials,
} from './access';
import type { StoredMatch } from './events';
import type { OfficialResponseRow } from './official-responses';
import type { CallerAccess } from './scope';

const REQ = {
  arbitre: { count: 2, minLevel: 1 },
  scoreur: { count: 1, minLevel: 2 },
};
const MATCH: StoredMatch = {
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
  officials: REQ,
  locked: false,
  lockedAt: null,
  officialsValidatedAt: '2026-09-01T10:00:00.000Z',
  officialsOpening: {
    leadDays: 15,
    openAt: '2026-09-11T13:00',
    openedAt: '2026-09-11T11:00:00.000Z',
  },
  createdAt: '',
  updatedAt: '',
};
const TRAINING: TrainingEventDto = {
  ...MATCH,
  id: 'e2',
  type: 'entrainement',
} as TrainingEventDto;
const NOW = '2026-09-20T10:00';
const officials = indexOfficials([
  {
    id: 'helene',
    firstName: 'Hélène',
    lastName: 'Bidart',
    diplomas: ['AF2_B'],
  },
  {
    id: 'jm',
    firstName: 'Jean-Marc',
    lastName: 'Etchegaray',
    diplomas: ['AF1', 'SF1'],
  },
  { id: 'claire', firstName: 'Claire', lastName: 'Moreau', diplomas: ['SF2'] },
  {
    id: 'thomas',
    firstName: 'Thomas',
    lastName: 'Sallenave',
    diplomas: ['SF1'],
  },
]);
const row = (
  user_id: string,
  post: string | null,
  response: string,
  retained = 0,
): OfficialResponseRow => ({
  event_id: 'e1',
  user_id,
  post,
  response,
  retained,
  updated_at: '',
});
const access = (p: Partial<CallerAccess>): CallerAccess => ({
  userId: 'jm',
  teamScope: new Set(),
  coachedTeamIds: new Set(),
  playedTeamIds: new Set(),
  children: [],
  officialsAdmin: false,
  official: null,
  ...p,
});

describe('canSee / isEditable', () => {
  it('coach : ses équipes, entraînements compris, éditables', () => {
    const a = access({ teamScope: new Set(['t1']) });
    expect(canSee(a, MATCH, undefined)).toBe(true);
    expect(canSee(a, TRAINING, undefined)).toBe(true);
    expect(isEditable(a, MATCH)).toBe(true);
    expect(
      canSee(access({ teamScope: new Set(['t9']) }), MATCH, undefined),
    ).toBe(false);
  });
  it('admin officiels : tous les matchs, jamais les entraînements, non éditables', () => {
    const a = access({ officialsAdmin: true });
    expect(canSee(a, MATCH, undefined)).toBe(true);
    expect(canSee(a, TRAINING, undefined)).toBe(false);
    expect(isEditable(a, MATCH)).toBe(false);
  });
  it('officiel : matchs où il est éligible OU a répondu ; niveau insuffisant sans réponse → invisible', () => {
    expect(
      canSee(
        access({ official: { arbitre: 1, scoreur: null } }),
        MATCH,
        undefined,
      ),
    ).toBe(true);
    expect(
      canSee(
        access({ official: { arbitre: null, scoreur: 1 } }),
        MATCH,
        undefined,
      ),
    ).toBe(false);
    expect(
      canSee(
        access({ official: { arbitre: null, scoreur: 1 } }),
        MATCH,
        row('jm', 'scoreur', 'present'),
      ),
    ).toBe(true);
    expect(
      canSee(
        access({ official: { arbitre: 2, scoreur: 2 } }),
        TRAINING,
        undefined,
      ),
    ).toBe(false);
    expect(
      canSee(
        access({ official: { arbitre: 2, scoreur: 2 } }),
        {
          ...MATCH,
          officials: {
            arbitre: { count: 0, minLevel: null },
            scoreur: { count: 0, minLevel: null },
          },
        },
        undefined,
      ),
    ).toBe(false);
  });
});

describe('isRetainable', () => {
  const retainable = (
    userId: string,
    post: 'arbitre' | 'scoreur',
    r?: OfficialResponseRow,
    event: StoredMatch = MATCH,
  ) => isRetainable(userId, post, r, event, officials);

  it('présent : retenable sur son poste seulement, s’il y est encore éligible', () => {
    const present = row('jm', 'arbitre', 'present');
    expect(retainable('jm', 'arbitre', present)).toBe(true);
    expect(retainable('jm', 'scoreur', present)).toBe(false);
    expect(
      retainable('thomas', 'scoreur', row('thomas', 'scoreur', 'present')),
    ).toBe(false); // SF1 < SF2 required
  });

  it('absent : jamais retenable', () => {
    const absent = row('jm', null, 'absent');
    expect(retainable('jm', 'arbitre', absent)).toBe(false);
    expect(retainable('jm', 'scoreur', absent)).toBe(false);
  });

  it('sans réponse : retenable sur un poste demandé où il est éligible', () => {
    expect(retainable('jm', 'arbitre')).toBe(true);
    expect(retainable('claire', 'scoreur')).toBe(true);
    expect(retainable('thomas', 'scoreur')).toBe(false); // ineligible
    expect(retainable('claire', 'arbitre')).toBe(false); // no umpire diploma
    expect(retainable('inconnu', 'arbitre')).toBe(false); // not an official
    const noUmpire: StoredMatch = {
      ...MATCH,
      officials: { ...REQ, arbitre: { count: 0, minLevel: null } },
    };
    expect(retainable('jm', 'arbitre', undefined, noUmpire)).toBe(false);
  });
});

describe('countsFor / isEligiblePresent', () => {
  it('ne compte que les présents encore éligibles sur leur poste ; aucun retenu hors verrou', () => {
    const rows = [
      row('helene', 'arbitre', 'present', 1),
      row('jm', 'arbitre', 'present'),
      row('thomas', 'scoreur', 'present'),
      row('claire', null, 'absent'),
      row('inconnu', 'arbitre', 'present'),
    ];
    expect(isEligiblePresent(rows[2], MATCH, officials)).toBe(false); // SF1 < SF2 required
    expect(isEligiblePresent(rows[4], MATCH, officials)).toBe(false); // no longer an official
    expect(countsFor(MATCH, rows, officials)).toEqual({
      arbitre: { present: 2, retained: 0 }, // `retained` only makes sense once locked
      scoreur: { present: 0, retained: 0 },
    });
  });

  it('verrouillé : les retenus comptent tels que figés (diplôme retiré depuis compris), comme la liste nominative', () => {
    const locked = { ...MATCH, locked: true, lockedAt: 'x' };
    const rows = [
      row('helene', 'arbitre', 'present', 1),
      row('thomas', 'scoreur', 'present', 1), // SF1 < SF2: no longer eligible since the lock
      row('inconnu', 'arbitre', 'present', 1), // no longer an official: off the list
    ];
    const counts = countsFor(locked, rows, officials);
    expect(counts).toEqual({
      arbitre: { present: 1, retained: 1 },
      scoreur: { present: 0, retained: 1 },
    });
    const detail = buildDetail(access({}), locked, rows, officials, NOW);
    expect(detail.retained.arbitre).toHaveLength(counts.arbitre.retained);
    expect(detail.retained.scoreur).toHaveLength(counts.scoreur.retained);
  });
});

describe('buildSummary', () => {
  it('résumé non nominatif avec mine pour un officiel, mine null sinon', () => {
    const rows = [
      row('helene', 'arbitre', 'present'),
      row('jm', 'arbitre', 'present'),
    ];
    const s = buildSummary(
      access({ official: { arbitre: 1, scoreur: 1 } }),
      MATCH,
      rows,
      officials,
      NOW,
    );
    expect(s).toEqual({
      validated: true,
      opened: true,
      opening: null,
      requirement: REQ,
      locked: false,
      lockedAt: null,
      staffing: 'insufficient',
      counts: {
        arbitre: { present: 2, retained: 0 },
        scoreur: { present: 0, retained: 0 },
      },
      mine: {
        eligiblePosts: ['arbitre'],
        response: { response: 'present', post: 'arbitre' },
        retained: false,
        canRespond: true,
      },
    });
    expect(
      buildSummary(
        access({ officialsAdmin: true }),
        MATCH,
        rows,
        officials,
        NOW,
      ).mine,
    ).toBeNull();
  });
  it('canRespond faux si verrouillé, commencé, ou aucun poste éligible', () => {
    const me = access({ official: { arbitre: 1, scoreur: 1 } });
    expect(
      buildSummary(
        me,
        { ...MATCH, locked: true, lockedAt: 'x' },
        [],
        officials,
        NOW,
      ).mine?.canRespond,
    ).toBe(false);
    expect(
      buildSummary(me, MATCH, [], officials, '2026-09-26T13:00').mine
        ?.canRespond,
    ).toBe(false);
    expect(
      buildSummary(
        access({ official: { arbitre: null, scoreur: 1 } }),
        MATCH,
        [],
        officials,
        NOW,
      ).mine?.canRespond,
    ).toBe(false);
  });
});

describe('buildDetail', () => {
  const rows = [
    row('helene', 'arbitre', 'present', 1),
    row('jm', 'arbitre', 'present'),
    row('claire', 'scoreur', 'present', 1),
  ];
  it('retenus vides tant que non verrouillé ; nominatifs, triés, une fois verrouillé ; admin null hors officiel-admin', () => {
    const d = buildDetail(
      access({ official: { arbitre: 1, scoreur: 1 } }),
      MATCH,
      rows,
      officials,
      NOW,
    );
    expect(d.retained).toEqual({ arbitre: [], scoreur: [] });
    expect(d.admin).toBeNull();
    const locked = buildDetail(
      access({ teamScope: new Set(['t1']) }),
      { ...MATCH, locked: true, lockedAt: '2026-09-22T16:42:00.000Z' },
      rows,
      officials,
      NOW,
    );
    expect(locked.retained.arbitre.map((p) => p.lastName)).toEqual(['Bidart']);
    expect(locked.retained.scoreur).toEqual([
      { userId: 'claire', firstName: 'Claire', lastName: 'Moreau' },
    ]);
  });
  it('admin : candidats éligibles ou ayant répondu, triés nom puis prénom, avec diplômes, réponse, retenu', () => {
    const d = buildDetail(
      access({ officialsAdmin: true }),
      MATCH,
      [...rows, row('thomas', null, 'absent')],
      officials,
      NOW,
    );
    expect(d.admin?.candidates.map((c) => c.lastName)).toEqual([
      'Bidart',
      'Etchegaray',
      'Moreau',
      'Sallenave',
    ]);
    expect(d.admin?.candidates[1]).toEqual({
      userId: 'jm',
      firstName: 'Jean-Marc',
      lastName: 'Etchegaray',
      diplomas: ['AF1', 'SF1'],
      eligiblePosts: ['arbitre'],
      response: { response: 'present', post: 'arbitre' },
      retained: false,
    });
    expect(d.admin?.candidates[3]).toMatchObject({
      eligiblePosts: [],
      response: { response: 'absent' },
    });
  });
});

const PENDING: StoredMatch = { ...MATCH, officialsValidatedAt: null };

describe('canSee — volet officiels à valider', () => {
  const official: CallerAccess = {
    userId: 'helene',
    teamScope: new Set(),
    coachedTeamIds: new Set(),
    playedTeamIds: new Set(),
    children: [],
    officialsAdmin: false,
    official: { arbitre: 2, scoreur: null },
  };
  const admin: CallerAccess = {
    ...official,
    userId: 'oa',
    officialsAdmin: true,
    official: null,
  };
  const editor: CallerAccess = {
    ...official,
    userId: 'coach',
    teamScope: new Set(['t1']),
    official: null,
  };

  it('officiel éligible : invisible tant que le volet est à valider, visible une fois validé', () => {
    expect(canSee(official, PENDING, undefined)).toBe(false);
    expect(canSee(official, MATCH, undefined)).toBe(true);
  });
  it('officiel-admin et éditeur voient le match à valider', () => {
    expect(canSee(admin, PENDING, undefined)).toBe(true);
    expect(canSee(editor, PENDING, undefined)).toBe(true);
  });
  it('officiel ayant répondu sur un match redevenu à valider : invisible (le volet prime)', () => {
    expect(canSee(official, PENDING, row('helene', 'arbitre', 'present'))).toBe(
      false,
    );
  });
});

describe('buildSummary / buildMine — validated', () => {
  const both: CallerAccess = {
    userId: 'helene',
    teamScope: new Set(),
    officialsAdmin: true,
    official: { arbitre: 2, scoreur: null },
    coachedTeamIds: new Set(),
    playedTeamIds: new Set(),
    children: [],
  };
  it('validated reflète le volet ; canRespond est faux tant que non validé', () => {
    const pending = buildSummary(both, PENDING, [], officials, NOW);
    expect(pending.validated).toBe(false);
    expect(pending.mine?.canRespond).toBe(false);
    expect(pending.mine?.eligiblePosts).toEqual(['arbitre']);
    const ok = buildSummary(both, MATCH, [], officials, NOW);
    expect(ok.validated).toBe(true);
    expect(ok.mine?.canRespond).toBe(true);
  });
});

describe('joueurs et parents : lecture seule', () => {
  it('un joueur voit les évènements de son équipe, privés compris, sans les éditer', () => {
    const a = access({ playedTeamIds: new Set(['t1']) });
    const privateTraining = { ...TRAINING, isPrivate: true };
    expect(canSee(a, MATCH, undefined)).toBe(true);
    expect(canSee(a, privateTraining, undefined)).toBe(true);
    expect(isEditable(a, MATCH)).toBe(false);
    expect(
      canSee(access({ playedTeamIds: new Set(['t9']) }), MATCH, undefined),
    ).toBe(false);
  });
  it('un parent voit les évènements de l’équipe de son enfant joueur', () => {
    const a = access({
      children: [
        {
          id: 'kid',
          firstName: 'Kid',
          hasAccess: false,
          playedTeamIds: new Set(['t1']),
        },
      ],
    });
    expect(canSee(a, TRAINING, undefined)).toBe(true);
    expect(isEditable(a, TRAINING)).toBe(false);
  });
  it('un joueur ne voit pas les officiels d’un match de son équipe', () => {
    const a = access({ playedTeamIds: new Set(['t1']) });
    expect(seesOfficials(a, MATCH, undefined)).toBe(false);
  });
  it('un joueur aussi officiel éligible voit les deux', () => {
    const a = access({
      playedTeamIds: new Set(['t1']),
      official: { arbitre: 1, scoreur: null },
    });
    expect(canSee(a, MATCH, undefined)).toBe(true);
    expect(seesOfficials(a, MATCH, undefined)).toBe(true);
  });
  it('un entraînement n’a jamais d’officiels, même éditable', () => {
    expect(
      seesOfficials(
        access({ teamScope: new Set(['t1']) }),
        TRAINING,
        undefined,
      ),
    ).toBe(false);
  });
});

describe('volet validé, pas encore ouvert', () => {
  const notOpen: StoredMatch = {
    ...MATCH,
    officialsOpening: {
      leadDays: 2,
      openAt: '2026-09-24T13:00',
      openedAt: null,
    },
  };
  const eligible = access({ official: { arbitre: 1, scoreur: null } });
  const admin = access({ userId: 'oa', officialsAdmin: true });

  it('l’officiel éligible voit le match, sans pouvoir répondre', () => {
    expect(canSee(eligible, notOpen, undefined)).toBe(true);
    expect(seesOfficials(eligible, notOpen, undefined)).toBe(true);
    const summary = buildSummary(eligible, notOpen, [], officials, NOW);
    expect(summary.opened).toBe(false);
    expect(summary.mine?.eligiblePosts).toEqual(['arbitre']);
    expect(summary.mine?.canRespond).toBe(false);
  });

  it('ouvert : il peut répondre', () => {
    const summary = buildSummary(eligible, MATCH, [], officials, NOW);
    expect(summary.opened).toBe(true);
    expect(summary.mine?.canRespond).toBe(true);
  });

  it('le réglage de l’ouverture n’est servi qu’à l’officiel-admin', () => {
    expect(buildSummary(admin, notOpen, [], officials, NOW).opening).toEqual(
      notOpen.officialsOpening,
    );
    for (const other of [
      eligible,
      access({ teamScope: new Set(['t1']) }),
      access({ teamScope: 'all' }),
    ]) {
      expect(
        buildSummary(other, notOpen, [], officials, NOW).opening,
      ).toBeNull();
    }
  });

  it('besoin non validé : toujours invisible de l’officiel', () => {
    expect(
      canSee(eligible, { ...notOpen, officialsValidatedAt: null }, undefined),
    ).toBe(false);
  });
});

describe('eventForReader', () => {
  it('un match servi au lecteur ne repasse pas par les règles (contrôle de typage)', () => {
    const coach = access({ userId: 'coach', teamScope: new Set(['t1']) });
    const served = eventForReader(coach, MATCH) as MatchEventDto;
    // Never called: only `typecheck:specs` reads it.
    const readAgain = () =>
      // @ts-expect-error the served opening is nullable, the rules need the stored one
      buildSummary(coach, served, [], officials, NOW);
    expect(readAgain).toBeTypeOf('function');
    expect(served.officialsOpening).toBeNull();
  });
});
