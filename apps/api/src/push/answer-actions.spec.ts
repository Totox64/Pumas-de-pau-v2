import { describe, expect, it } from 'vitest';
import { officialAnswerActions, presenceAnswerActions } from './answer-actions';
import { answerKey, verifyAnswerToken } from './answer-token';

const PREFIX = '/api/notifications/reponse/';
const TODAY = '2026-09-01';

describe('boutons de réponse des notifications', () => {
  const target = {
    eventId: 'e1',
    startsAt: '2026-09-26T14:00',
    recipientId: 'dad',
    generation: 3,
  };

  async function claimsOf(actions: { url: string }[]) {
    const key = await answerKey('secret');
    return Promise.all(
      actions.map((a) => {
        expect(a.url.startsWith(PREFIX)).toBe(true);
        return verifyAnswerToken(key, a.url.slice(PREFIX.length), TODAY);
      }),
    );
  }

  it('présences : Présent puis Absent, jetons du destinataire et de l’invité', async () => {
    const key = await answerKey('secret');

    const actions = await presenceAnswerActions(key, {
      ...target,
      inviteeId: 'kid',
    });

    expect(actions.map((a) => a.title)).toEqual(['Présent', 'Absent']);
    expect(actions.map((a) => a.action)).toEqual(['present', 'absent']);
    expect(await claimsOf(actions)).toEqual(
      (['present', 'absent'] as const).map((status) => ({
        kind: 'presence',
        eventId: 'e1',
        recipientId: 'dad',
        inviteeId: 'kid',
        status,
        generation: 3,
        expiresOn: '2026-10-27',
      })),
    );
  });

  it.each([
    ['arbitre', 'Présent (arbitre)'],
    ['scoreur', 'Présent (scoreur)'],
  ] as const)('officiels : Présent (%s) puis Absent', async (post, label) => {
    const key = await answerKey('secret');

    const actions = await officialAnswerActions(key, { ...target, post });

    expect(actions.map((a) => a.title)).toEqual([label, 'Absent']);
    expect(actions.map((a) => a.action)).toEqual(['present', 'absent']);
    const claims = await claimsOf(actions);
    expect(claims.map((c) => c && c.kind === 'officiel' && c.response)).toEqual(
      [{ response: 'present', post }, { response: 'absent' }],
    );
  });
});
