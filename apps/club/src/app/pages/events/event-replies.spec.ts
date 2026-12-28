import { describe, expect, it } from 'vitest';
import type {
  EventAttendanceSummaryDto,
  MatchOfficialsSummaryDto,
  MyOfficialStatusDto,
  OfficialPost,
} from '@pumas/shared-contracts';
import {
  awaitsAnswer,
  eventReplies,
  officialAnswer,
  spokenAnswer,
} from './event-replies';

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
    opened: true,
    opening: null,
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

const choices = (current: string | null) => [
  {
    id: 'present',
    label: 'Présent',
    tone: 'present',
    on: current === 'present',
  },
  { id: 'absent', label: 'Absent', tone: 'absent', on: current === 'absent' },
];

describe('eventReplies', () => {
  it('joueur invité : une carte « Ma présence », deux choix, délai du match sans point final, à répondre', () => {
    expect(eventReplies(attendance(answer()), null, 'match')).toMatchObject([
      {
        kind: 'attendance',
        key: 'attendance',
        title: 'Ma présence',
        until: 'Modifiable jusqu’au début du match',
        rows: [
          {
            key: 'attendance-me',
            userId: 'me',
            who: 'Moi',
            label: 'Ma présence',
            toAnswer: true,
            choices: choices(null),
          },
        ],
      },
    ]);
  });

  it('entraînement : délai de l’entraînement', () => {
    expect(
      eventReplies(attendance(answer()), null, 'entrainement')[0],
    ).toMatchObject({ until: 'Modifiable jusqu’au début de l’entraînement' });
  });

  it('réponse saisie par le coach : le choix courant est marqué', () => {
    const [card] = eventReplies(
      attendance(answer({ status: 'absent' })),
      null,
      'match',
    );
    expect(card.rows[0]).toMatchObject({
      choices: choices('absent'),
      toAnswer: false,
    });
  });

  it('joueur parent d’un enfant sans accès : une carte « Présences », Moi puis l’enfant', () => {
    const [card] = eventReplies(
      attendance(
        answer({ userId: 'me' }),
        answer({ userId: 'kid', childFirstName: 'Jade' }),
      ),
      null,
      'match',
    );
    expect(card.title).toBe('Présences');
    expect(card.rows.map((r) => r.who)).toEqual(['Moi', 'Jade']);
    expect(card.rows.map((r) => r.label)).toEqual([
      'Ma présence',
      'Présence de Jade',
    ]);
  });

  it('parent de deux enfants sans accès : une ligne par enfant, dans l’ordre du serveur', () => {
    const cards = eventReplies(
      attendance(
        answer({ userId: 'a', childFirstName: 'Léo', status: 'present' }),
        answer({ userId: 'b', childFirstName: 'Jade' }),
      ),
      null,
      'match',
    );
    expect(cards).toHaveLength(1);
    expect(cards[0].rows.map((r) => r.who)).toEqual(['Léo', 'Jade']);
    expect(cards[0].rows.map((r) => r.toAnswer)).toEqual([false, true]);
  });

  it('enfant seul : la carte le nomme', () => {
    const [card] = eventReplies(
      attendance(answer({ userId: 'kid', childFirstName: 'Jade' })),
      null,
      'match',
    );
    expect(card.title).toBe('Présence de Jade');
  });

  it('après le début : ligne en lecture seule, pas de ligne sans réponse, pas de délai', () => {
    const cards = eventReplies(
      attendance(
        answer({ userId: 'a', canAnswer: false, status: 'present' }),
        answer({ userId: 'b', canAnswer: false }),
      ),
      null,
      'match',
    );
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ title: 'Ma présence', until: null });
    expect(cards[0].rows).toHaveLength(1);
    expect(cards[0].rows[0].choices).toEqual([]);
  });

  it('carte mixte : délai affiché dès qu’une ligne est ouverte', () => {
    const [card] = eventReplies(
      attendance(
        answer({ userId: 'me', canAnswer: false, status: 'present' }),
        answer({ userId: 'kid', childFirstName: 'Jade' }),
      ),
      null,
      'match',
    );
    expect(card.until).toBe('Modifiable jusqu’au début du match');
    expect(card.rows[0].choices).toEqual([]);
    expect(card.rows[1].choices).toHaveLength(2);
  });

  it('coach invité avant le lancement : aucune carte', () => {
    expect(
      eventReplies(attendance(answer({ canAnswer: false })), null, 'match'),
    ).toEqual([]);
  });

  it('officiel éligible aux deux postes : trois choix', () => {
    const [card] = eventReplies(null, officials({}), 'match');
    expect(card.rows[0].choices.map((c) => c.id)).toEqual([
      'present:arbitre',
      'present:scoreur',
      'absent',
    ]);
    expect(card.rows[0].choices.map((c) => c.label)).toEqual([
      'Présent · Arbitre',
      'Présent · Scoreur',
      'Absent',
    ]);
    expect(card).toMatchObject({
      kind: 'officials',
      key: 'officials',
      title: 'Mon officiat',
      until: 'Modifiable jusqu’au verrouillage',
      rows: [
        { key: 'officials', who: '', label: 'Mon officiat', toAnswer: true },
      ],
    });
  });

  it('officiel éligible à un poste : « Présent » et « Absent »', () => {
    const [card] = eventReplies(
      null,
      officials({
        eligiblePosts: ['scoreur'],
        response: { response: 'present', post: 'scoreur' },
      }),
      'match',
    );
    expect(card.rows[0].choices).toEqual([
      { id: 'present:scoreur', label: 'Présent', tone: 'present', on: true },
      { id: 'absent', label: 'Absent', tone: 'absent', on: false },
    ]);
  });

  it('pas de carte « Mon officiat » : volet à valider, aucun poste, ou verrouillé sans réponse', () => {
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

  it('liste verrouillée avec réponse : lecture seule, pas de délai', () => {
    const summary = officials(
      {
        canRespond: false,
        response: { response: 'present', post: 'arbitre' },
      },
      { locked: true },
    );
    const [card] = eventReplies(null, summary, 'match');
    expect(card).toMatchObject({ until: null, badge: summary });
    expect(card.rows[0]).toMatchObject({ choices: [], toAnswer: false });
  });

  it('présent sur un poste devenu non éligible : aucun choix courant, poste restant nommé', () => {
    const [card] = eventReplies(
      null,
      officials({
        eligiblePosts: ['arbitre'],
        response: { response: 'present', post: 'scoreur' },
        canRespond: true,
      }),
      'match',
    );
    expect(card.rows[0].choices).toEqual([
      {
        id: 'present:arbitre',
        label: 'Présent · Arbitre',
        tone: 'present',
        on: false,
      },
      { id: 'absent', label: 'Absent', tone: 'absent', on: false },
    ]);
  });

  it('ordre : carte présence puis carte officiat', () => {
    const cards = eventReplies(
      attendance(
        answer({ userId: 'me' }),
        answer({ userId: 'kid', childFirstName: 'Léo' }),
      ),
      officials({}),
      'match',
    );
    expect(cards.map((c) => c.key)).toEqual(['attendance', 'officials']);
    expect(cards[0].rows.map((r) => r.key)).toEqual([
      'attendance-me',
      'attendance-kid',
    ]);
  });

  it('badge de présence : résumé à une seule réponse', () => {
    const a = answer({ status: 'present' });
    const [card] = eventReplies(attendance(a), null, 'match');
    expect(card.kind === 'attendance' && card.rows[0].badge).toEqual({
      tab: true,
      answers: [a],
      hasStatuses: false,
    });
  });
});

describe('awaitsAnswer', () => {
  it('vrai dès qu’une ligne attend une réponse, présence ou officiat', () => {
    expect(awaitsAnswer([])).toBe(false);
    expect(
      awaitsAnswer(
        eventReplies(attendance(answer({ status: 'present' })), null, 'match'),
      ),
    ).toBe(false);
    expect(
      awaitsAnswer(
        eventReplies(
          attendance(answer({ status: 'present' })),
          officials({}),
          'match',
        ),
      ),
    ).toBe(true);
    expect(
      awaitsAnswer(
        eventReplies(
          attendance(
            answer({ status: 'present' }),
            answer({ userId: 'kid', childFirstName: 'Jade' }),
          ),
          null,
          'match',
        ),
      ),
    ).toBe(true);
  });
});

describe('spokenAnswer', () => {
  it('réponse dite au lecteur d’écran, poste compris', () => {
    expect(spokenAnswer('present')).toBe('présent');
    expect(spokenAnswer('absent')).toBe('absent');
    expect(spokenAnswer('present:arbitre')).toBe('présent · arbitre');
    expect(spokenAnswer('present:scoreur')).toBe('présent · scoreur');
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
