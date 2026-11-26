import { describe, expect, it } from 'vitest';
import type {
  EventAttendanceSummaryDto,
  MatchOfficialsSummaryDto,
  MyOfficialStatusDto,
  OfficialPost,
} from '@pumas/shared-contracts';
import { eventReplies, officialAnswer } from './event-replies';

type Answer = EventAttendanceSummaryDto['answers'][number];

function answer(over: Partial<Answer> = {}): Answer {
  return {
    userId: 'me',
    childFirstName: null,
    status: null,
    canAnswer: true,
    ...over,
  };
}

function attendance(...answers: Answer[]): EventAttendanceSummaryDto {
  return { tab: true, answers, hasStatuses: false };
}

function officials(
  mine: Partial<MyOfficialStatusDto> | null,
  over: Partial<MatchOfficialsSummaryDto> = {},
): MatchOfficialsSummaryDto {
  const none = { count: 0, minLevel: null };
  return {
    requirement: { arbitre: none, scoreur: none },
    locked: false,
    lockedAt: null,
    validated: true,
    staffing: 'insufficient',
    counts: {
      arbitre: { present: 0, retained: 0 },
      scoreur: { present: 0, retained: 0 },
    },
    mine: mine && {
      eligiblePosts: ['arbitre', 'scoreur'] as OfficialPost[],
      response: null,
      retained: false,
      canRespond: true,
      ...mine,
    },
    ...over,
  } as MatchOfficialsSummaryDto;
}

describe('eventReplies', () => {
  it('joueur invité à répondre : « Ma présence », deux choix, note du match, à répondre', () => {
    expect(eventReplies(attendance(answer()), null, 'match')).toMatchObject([
      {
        kind: 'attendance',
        title: 'Ma présence',
        choices: [
          { id: 'present', label: 'Présent', on: false },
          { id: 'absent', label: 'Absent', on: false },
        ],
        note: 'Modifiable jusqu’au début du match.',
        toAnswer: true,
      },
    ]);
  });

  it('entraînement : note de l’entraînement', () => {
    expect(
      eventReplies(attendance(answer()), null, 'entrainement')[0],
    ).toMatchObject({ note: 'Modifiable jusqu’au début de l’entraînement.' });
  });

  it('réponse saisie par le coach : le choix courant est marqué', () => {
    const [block] = eventReplies(
      attendance(answer({ status: 'absent' })),
      null,
      'match',
    );
    expect(block.choices[1].on).toBe(true);
    expect(block).toMatchObject({ toAnswer: false });
  });

  it('parent de deux enfants sans accès : un bloc par enfant, dans l’ordre du serveur', () => {
    const blocks = eventReplies(
      attendance(
        answer({ userId: 'a', childFirstName: 'Léo', status: 'present' }),
        answer({ userId: 'b', childFirstName: 'Jade' }),
      ),
      null,
      'match',
    );
    expect(blocks.map((b) => b.title)).toEqual([
      'Présence de Léo',
      'Présence de Jade',
    ]);
    expect(blocks.map((b) => b.toAnswer)).toEqual([false, true]);
  });

  it('après le début : badge seul, pas de bloc sans réponse', () => {
    const blocks = eventReplies(
      attendance(
        answer({ userId: 'a', canAnswer: false, status: 'present' }),
        answer({ userId: 'b', canAnswer: false }),
      ),
      null,
      'match',
    );
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ choices: [], note: null });
  });

  it('coach invité avant le lancement : aucun bloc', () => {
    expect(
      eventReplies(attendance(answer({ canAnswer: false })), null, 'match'),
    ).toEqual([]);
  });

  it('officiel éligible aux deux postes : trois choix', () => {
    const [block] = eventReplies(null, officials({}), 'match');
    expect(block.choices.map((c) => c.id)).toEqual([
      'present:arbitre',
      'present:scoreur',
      'absent',
    ]);
    expect(block.choices.map((c) => c.label)).toEqual([
      'Présent · Arbitre',
      'Présent · Scoreur',
      'Absent',
    ]);
    expect(block).toMatchObject({
      title: 'Mon officiat',
      note: 'Modifiable jusqu’au verrouillage.',
      toAnswer: true,
    });
  });

  it('officiel éligible à un poste : « Présent » et « Absent »', () => {
    const [block] = eventReplies(
      null,
      officials({
        eligiblePosts: ['scoreur'],
        response: { response: 'present', post: 'scoreur' },
      }),
      'match',
    );
    expect(block.choices).toEqual([
      { id: 'present:scoreur', label: 'Présent', on: true },
      { id: 'absent', label: 'Absent', on: false },
    ]);
  });

  it('pas de bloc « Mon officiat » : volet à valider, aucun poste, ou verrouillé sans réponse', () => {
    expect(
      eventReplies(null, officials({}, { validated: false }), 'match'),
    ).toEqual([]);
    expect(
      eventReplies(
        null,
        officials({ eligiblePosts: [], response: null, canRespond: false }),
        'match',
      ),
    ).toEqual([]);
    expect(eventReplies(null, officials(null), 'match')).toEqual([]);
    expect(
      eventReplies(
        null,
        officials({ canRespond: false, response: null }, { locked: true }),
        'match',
      ),
    ).toEqual([]);
  });

  it('liste verrouillée avec réponse : badge seul', () => {
    const [block] = eventReplies(
      null,
      officials(
        {
          canRespond: false,
          response: { response: 'present', post: 'arbitre' },
        },
        { locked: true },
      ),
      'match',
    );
    expect(block).toMatchObject({ choices: [], note: null });
  });

  it('présent sur un poste devenu non éligible : aucun choix courant, poste restant nommé', () => {
    const [block] = eventReplies(
      null,
      officials({
        eligiblePosts: ['arbitre'],
        response: { response: 'present', post: 'scoreur' },
        canRespond: true,
      }),
      'match',
    );
    expect(block.choices).toEqual([
      { id: 'present:arbitre', label: 'Présent · Arbitre', on: false },
      { id: 'absent', label: 'Absent', on: false },
    ]);
  });

  it('ordre : Ma présence, les enfants, puis Mon officiat', () => {
    const blocks = eventReplies(
      attendance(
        answer({ userId: 'me' }),
        answer({ userId: 'kid', childFirstName: 'Léo' }),
      ),
      officials({}),
      'match',
    );
    expect(blocks.map((b) => b.key)).toEqual([
      'attendance-me',
      'attendance-kid',
      'officials',
    ]);
  });

  it('badge de présence : résumé à une seule réponse', () => {
    const a = answer({ status: 'present' });
    const [block] = eventReplies(attendance(a), null, 'match');
    expect(block.badge).toEqual({
      tab: true,
      answers: [a],
      hasStatuses: false,
    });
  });
});

describe('officialAnswer', () => {
  it('traduit l’identifiant d’un choix en réponse', () => {
    expect(officialAnswer('absent')).toEqual({ response: 'absent' });
    expect(officialAnswer('present:arbitre')).toEqual({
      response: 'present',
      post: 'arbitre',
    });
    expect(officialAnswer('present:x')).toBeNull();
    expect(officialAnswer('present')).toBeNull();
  });
});
