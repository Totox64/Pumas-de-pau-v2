import type {
  AttendanceStatus,
  EventAttendanceSummaryDto,
  EventDto,
  EventListItemDto,
  MatchOfficialsSummaryDto,
} from '@pumas/shared-contracts';
import {
  awaitsValidation,
  badgeQualifiers,
  needsAnswer,
} from './reader-statuses';

type Answer = EventAttendanceSummaryDto['answers'][number];

const selfAnswer = (status: AttendanceStatus | null): Answer => ({
  userId: 'me',
  childFirstName: null,
  status,
  canAnswer: true,
});
const childAnswer = (
  firstName: string,
  status: AttendanceStatus | null,
): Answer => ({
  userId: `child-${firstName}`,
  childFirstName: firstName,
  status,
  canAnswer: true,
});
const attendance = (answers: Answer[]): EventAttendanceSummaryDto => ({
  tab: true,
  answers,
  hasStatuses: false,
});
const official = (
  response: 'present' | 'absent' | null,
): MatchOfficialsSummaryDto => ({
  requirement: {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  },
  locked: false,
  lockedAt: null,
  validated: true,
  staffing: 'insufficient',
  counts: {
    arbitre: { present: 0, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  },
  mine: {
    eligiblePosts: ['arbitre'],
    response:
      response === 'present'
        ? { response, post: 'arbitre' }
        : response === 'absent'
          ? { response }
          : null,
    retained: false,
    canRespond: true,
  },
});
const item = (
  type: 'match' | 'entrainement',
  officials: MatchOfficialsSummaryDto | null,
  answers: Answer[] | null,
): EventListItemDto => ({
  event: { id: 'e', teamId: 't1', type } as EventDto,
  editable: false,
  officials,
  attendance: answers ? attendance(answers) : null,
});

describe('badgeQualifiers', () => {
  it('présence seule (entraînement) : aucun qualificatif', () => {
    expect(
      badgeQualifiers(item('entrainement', null, [selfAnswer('present')])),
    ).toEqual({ attendance: null, official: null });
  });

  it('officiel seul : aucun qualificatif', () => {
    expect(badgeQualifiers(item('match', official('absent'), null))).toEqual({
      attendance: null,
      official: null,
    });
  });

  it('joueur et officiel : « Joueur » et « Officiel »', () => {
    expect(
      badgeQualifiers(
        item('match', official('absent'), [selfAnswer('absent')]),
      ),
    ).toEqual({ attendance: 'Joueur', official: 'Officiel' });
  });

  it('parent d’un seul enfant et officiel : prénom de l’enfant', () => {
    expect(
      badgeQualifiers(
        item('match', official(null), [childAnswer('Léo', 'present')]),
      ),
    ).toEqual({ attendance: 'Léo', official: 'Officiel' });
  });

  it('plusieurs personnes et officiel : pas de qualificatif de présence', () => {
    expect(
      badgeQualifiers(
        item('match', official(null), [
          selfAnswer(null),
          childAnswer('Léo', null),
        ]),
      ),
    ).toEqual({ attendance: null, official: 'Officiel' });
  });

  it('volet officiels à valider : un seul badge, aucun qualificatif', () => {
    expect(
      badgeQualifiers(
        item('match', { ...official(null), validated: false }, [
          selfAnswer(null),
        ]),
      ),
    ).toEqual({ attendance: null, official: null });
  });
});

describe('needsAnswer', () => {
  it('vrai pour une présence à répondre', () => {
    expect(needsAnswer(item('entrainement', null, [selfAnswer(null)]))).toBe(
      true,
    );
  });

  it('vrai pour un statut officiel à répondre', () => {
    expect(needsAnswer(item('match', official(null), null))).toBe(true);
  });

  it('faux une fois répondu, ou sans rien à répondre', () => {
    expect(
      needsAnswer(item('match', official('absent'), [selfAnswer('present')])),
    ).toBe(false);
    expect(needsAnswer(item('entrainement', null, null))).toBe(false);
  });
});

describe('awaitsValidation', () => {
  it('vrai pour un volet officiels à valider', () => {
    expect(
      awaitsValidation(
        item('match', { ...official(null), validated: false }, null),
      ),
    ).toBe(true);
  });

  it('faux pour un volet validé ou un entraînement sans officiels', () => {
    expect(awaitsValidation(item('match', official(null), null))).toBe(false);
    expect(
      awaitsValidation(item('entrainement', null, [selfAnswer(null)])),
    ).toBe(false);
  });
});
