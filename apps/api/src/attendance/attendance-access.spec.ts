import { plannedInvitation } from '@pumas/shared-contracts';
import type { MatchEventDto } from '@pumas/shared-contracts';
import type { CallerAccess } from '../evenements/scope';
import {
  answerRefusal,
  attendanceSubjects,
  buildAttendance,
  buildAttendanceSummary,
  buildTeamPlayers,
  canAnswer,
  seesAttendance,
} from './attendance-access';
import type { StatusRows } from './attendance-access';
import type { InviteeRecord } from './invitees';

const NOW = '2026-12-01T10:00';
const LAUNCHED = {
  ...plannedInvitation('2026-12-12T14:00'),
  launchedAt: '2026-11-20T10:00',
};
const EVENT: MatchEventDto = {
  id: 'e1',
  teamId: 'T1',
  type: 'match',
  title: null,
  startsAt: '2026-12-12T14:00',
  endsAt: '2026-12-12T16:00',
  meetingAt: null,
  location: null,
  notes: null,
  isPrivate: false,
  seriesId: null,
  invitation: LAUNCHED,
  officials: {},
  locked: false,
  lockedAt: null,
  officialsValidatedAt: null,
  officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
  createdAt: '',
  updatedAt: '',
} as MatchEventDto;
const NOT_LAUNCHED: MatchEventDto = {
  ...EVENT,
  invitation: plannedInvitation(EVENT.startsAt),
};

function access(over: Partial<CallerAccess> = {}): CallerAccess {
  return {
    userId: 'me',
    teamScope: new Set(),
    coachedTeamIds: new Set(),
    playedTeamIds: new Set(['T1']),
    children: [],
    officialsAdmin: false,
    official: null,
    ...over,
  };
}
const NO_ROWS: StatusRows = new Map();

describe('onglet Présences', () => {
  it('avant le lancement, un joueur invité n’a ni onglet ni réponse ; le coach de l’équipe a l’onglet', () => {
    const player = access();
    const subjects = attendanceSubjects(player, NOT_LAUNCHED, NO_ROWS);
    expect(seesAttendance(player, NOT_LAUNCHED, subjects, NOW)).toBe(false);
    expect(canAnswer(NOT_LAUNCHED, subjects[0], NOW)).toBe(false);
    const coach = access({
      coachedTeamIds: new Set(['T1']),
      playedTeamIds: new Set(),
    });
    expect(seesAttendance(coach, NOT_LAUNCHED, [], NOW)).toBe(true);
  });

  it('un bureau admin non coach et un coach d’une autre équipe n’ont pas l’onglet', () => {
    for (const a of [
      access({ teamScope: 'all', playedTeamIds: new Set() }),
      access({
        coachedTeamIds: new Set(['T2']),
        teamScope: new Set(['T2']),
        playedTeamIds: new Set(),
      }),
    ]) {
      expect(seesAttendance(a, EVENT, [], NOW)).toBe(false);
      expect(
        buildAttendanceSummary(a, EVENT, NO_ROWS, false, false, NOW),
      ).toBeNull();
    }
  });

  it('un joueur de l’équipe non sélectionné n’a pas l’onglet', () => {
    const event = {
      ...EVENT,
      invitation: { ...LAUNCHED, mode: 'selection' as const },
    };
    const player = access();
    const subjects = attendanceSubjects(player, event, NO_ROWS);
    expect(seesAttendance(player, event, subjects, NOW)).toBe(false);
  });

  it('un évènement jamais lancé montre l’onglet à ses invités dès son début', () => {
    const player = access();
    const subjects = attendanceSubjects(player, NOT_LAUNCHED, NO_ROWS);
    expect(
      seesAttendance(player, NOT_LAUNCHED, subjects, '2026-12-12T13:59'),
    ).toBe(false);
    expect(
      seesAttendance(player, NOT_LAUNCHED, subjects, '2026-12-12T14:00'),
    ).toBe(true);
  });
});

describe('réponse', () => {
  const parent = access({
    children: [
      {
        id: 'kid',
        firstName: 'Kid',
        hasAccess: false,
        playedTeamIds: new Set(['T1']),
      },
      {
        id: 'teen',
        firstName: 'Teen',
        hasAccess: true,
        playedTeamIds: new Set(['T1']),
      },
    ],
  });

  it('un parent invité, avec un enfant sans accès et un enfant avec accès invités', () => {
    const summary = buildAttendanceSummary(
      parent,
      EVENT,
      new Map([['kid', 'absent' as const]]),
      false,
      false,
      NOW,
    );
    expect(summary).toEqual({
      tab: true,
      answers: [
        { userId: 'me', childFirstName: null, status: null, canAnswer: true },
        {
          userId: 'kid',
          childFirstName: 'Kid',
          status: 'absent',
          canAnswer: true,
        },
      ],
      hasStatuses: false,
    });
    const subjects = attendanceSubjects(parent, EVENT, NO_ROWS);
    expect(answerRefusal(EVENT, 'teen', subjects, NOW)).toBe('FORBIDDEN');
  });

  it('le résumé donne le prénom de l’enfant et null pour l’appelant', () => {
    const caller = access({
      children: [
        {
          id: 'kid',
          firstName: 'Léo',
          hasAccess: false,
          playedTeamIds: new Set(['T1']),
        },
      ],
    });
    const summary = buildAttendanceSummary(
      caller,
      EVENT,
      NO_ROWS,
      false,
      false,
      NOW,
    );
    expect(summary?.answers).toEqual([
      { userId: 'me', childFirstName: null, status: null, canAnswer: true },
      { userId: 'kid', childFirstName: 'Léo', status: null, canAnswer: true },
    ]);
  });

  it('ordre des refus de réponse', () => {
    const subjects = attendanceSubjects(parent, EVENT, NO_ROWS);
    expect(answerRefusal(EVENT, 'stranger', subjects, NOW)).toBe('FORBIDDEN');
    const notLaunched = attendanceSubjects(parent, NOT_LAUNCHED, NO_ROWS);
    expect(answerRefusal(NOT_LAUNCHED, 'me', notLaunched, NOW)).toBe(
      'ATTENDANCE_NOT_LAUNCHED',
    );
    expect(answerRefusal(EVENT, 'me', subjects, '2026-12-12T14:00')).toBe(
      'EVENT_STARTED',
    );
    const other = { ...EVENT, teamId: 'T9' };
    const outside = attendanceSubjects(parent, other, NO_ROWS);
    expect(answerRefusal(other, 'me', outside, NOW)).toBe('NOT_INVITED');
    expect(answerRefusal(EVENT, 'kid', subjects, NOW)).toBeNull();
  });
});

describe('parent non joueur', () => {
  const nonPlayer = (hasAccess: boolean) =>
    access({
      playedTeamIds: new Set(),
      children: [
        {
          id: 'kid',
          firstName: 'Kid',
          hasAccess,
          playedTeamIds: new Set(['T1']),
        },
      ],
    });

  it('a l’onglet par un enfant invité : sans bloc de réponse si l’enfant a un accès, un bloc sinon', () => {
    const withAccess = buildAttendanceSummary(
      nonPlayer(true),
      EVENT,
      NO_ROWS,
      false,
      false,
      NOW,
    );
    expect(withAccess).toEqual({ tab: true, answers: [], hasStatuses: false });
    const without = buildAttendanceSummary(
      nonPlayer(false),
      EVENT,
      NO_ROWS,
      false,
      false,
      NOW,
    );
    expect(without).toEqual({
      tab: true,
      answers: [
        {
          userId: 'kid',
          childFirstName: 'Kid',
          status: null,
          canAnswer: true,
        },
      ],
      hasStatuses: false,
    });
  });

  it('avant le lancement, ni onglet ni réponse', () => {
    expect(
      buildAttendanceSummary(
        nonPlayer(false),
        NOT_LAUNCHED,
        NO_ROWS,
        false,
        true,
        NOW,
      ),
    ).toEqual({ tab: false, answers: [], hasStatuses: false });
  });
});

describe('détail', () => {
  const people: InviteeRecord[] = [
    {
      userId: 'b',
      firstName: 'Élodie',
      lastName: 'Zed',
      hasAccess: true,
      status: 'present',
      setByCoach: true,
    },
    {
      userId: 'a',
      firstName: 'Élodie',
      lastName: 'Abel',
      hasAccess: true,
      status: null,
      setByCoach: false,
    },
    {
      userId: 'c',
      firstName: 'Anne',
      lastName: 'Moreau',
      hasAccess: true,
      status: 'absent',
      setByCoach: false,
    },
  ];
  const teamPlayers = [{ userId: 'a', firstName: 'Élodie', lastName: 'Abel' }];

  it('seuls les coachs de l’équipe lisent la marque saisi par le coach et les joueurs à inviter', () => {
    const coach = access({
      userId: 'coach',
      coachedTeamIds: new Set(['T1']),
      playedTeamIds: new Set(),
    });
    const asCoach = buildAttendance(coach, EVENT, people, teamPlayers, NOW);
    expect(asCoach.coach).toEqual({ teamPlayers });
    expect(asCoach.invitees.find((i) => i.userId === 'b')?.setByCoach).toBe(
      true,
    );
    const asPlayer = buildAttendance(
      access({ userId: 'a' }),
      EVENT,
      people,
      teamPlayers,
      NOW,
    );
    expect(asPlayer.coach).toBeNull();
    for (const i of asPlayer.invitees)
      expect(i).not.toHaveProperty('setByCoach');
    expect(asPlayer.answers).toEqual([
      {
        userId: 'a',
        firstName: 'Élodie',
        lastName: 'Abel',
        self: true,
        status: null,
        canAnswer: true,
      },
    ]);
  });

  it('les invités sortent triés par prénom puis nom', () => {
    const out = buildAttendance(
      access({ userId: 'a' }),
      EVENT,
      people,
      [],
      NOW,
    );
    expect(out.invitees.map((i) => i.userId)).toEqual(['c', 'a', 'b']);
  });

  it('un éditeur sans onglet reçoit le seul indicateur d’états', () => {
    const admin = access({ teamScope: 'all', playedTeamIds: new Set() });
    expect(
      buildAttendanceSummary(admin, EVENT, NO_ROWS, true, true, NOW),
    ).toEqual({ tab: false, answers: [], hasStatuses: true });
    expect(
      buildAttendanceSummary(
        access({ playedTeamIds: new Set() }),
        EVENT,
        NO_ROWS,
        false,
        false,
        NOW,
      ),
    ).toBeNull();
  });
});

describe('joueurs d’une équipe', () => {
  const PLAYERS = [
    { userId: 'p1', firstName: 'Ana', lastName: 'Ruiz' },
    { userId: 'p2', firstName: 'Léo', lastName: 'Durand' },
  ];

  it('le coach de l’équipe reçoit les seuls identifiant, prénom et nom', () => {
    const coach = access({ coachedTeamIds: new Set(['T1']) });
    const rows = PLAYERS.map((p) => ({ ...p, birthDate: '2010-01-01' }));

    expect(buildTeamPlayers(coach, 'T1', rows)).toEqual(PLAYERS);
  });

  it('un joueur, un bureau admin ou le coach d’une autre équipe ne reçoit rien', () => {
    expect(buildTeamPlayers(access(), 'T1', PLAYERS)).toBeNull();
    expect(
      buildTeamPlayers(access({ teamScope: new Set(['T1']) }), 'T1', PLAYERS),
    ).toBeNull();
    expect(
      buildTeamPlayers(
        access({ coachedTeamIds: new Set(['T2']) }),
        'T1',
        PLAYERS,
      ),
    ).toBeNull();
  });
});
