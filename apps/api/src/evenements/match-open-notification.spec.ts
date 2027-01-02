import { plannedInvitation } from '@pumas/shared-contracts';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import type { Bindings } from '../bindings';
import type { MatchEventDto } from '@pumas/shared-contracts';
import { answerKey, verifyAnswerToken } from '../push/answer-token';
import { enqueuePersonalDeliveries } from '../push/outbox';
import { drainOutbox } from '../push/send';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import { UserRepository } from '../auth/users';
import {
  formatMatchStart,
  matchOpenNotification,
  notifyEligibleOfficialsOfOpenMatch,
} from './match-open-notification';

vi.mock('../push/outbox', () => ({ enqueuePersonalDeliveries: vi.fn() }));
vi.mock('../push/send', () => ({ drainOutbox: vi.fn() }));

const PASSWORD = { hash: 'h', salt: 's', iterations: 100 };
const MATCH: MatchEventDto = {
  id: 'e1',
  teamId: 't1',
  type: 'match',
  title: 'Pumas – Stade Nayais (Jean Dupont capitaine)',
  startsAt: '2026-09-26T14:00',
  endsAt: '2026-09-26T16:00',
  meetingAt: null,
  location: null,
  notes: null,
  isPrivate: false,
  seriesId: null,
  invitation: plannedInvitation('2026-09-26T14:00'),
  officials: {
    arbitre: { count: 1, minLevel: 2 },
    scoreur: { count: 0, minLevel: null },
  },
  locked: false,
  lockedAt: null,
  officialsValidatedAt: '2026-09-20T10:00:00.000Z',
  officialsOpening: {
    leadDays: 0,
    openAt: null,
    openedAt: '2026-09-20T10:00:00.000Z',
  },
  createdAt: '',
  updatedAt: '',
};
const NOW = '2026-09-20T10:00';

describe('formatMatchStart / matchOpenNotification', () => {
  it('formate la date locale en français sans dépendre du fuseau du runtime', () => {
    expect(formatMatchStart('2026-09-26T14:00')).toBe(
      'samedi 26 septembre à 14:00',
    );
    expect(formatMatchStart('2026-01-01T09:05')).toBe(
      'jeudi 1 janvier à 09:05',
    );
  });
  it('Match à pourvoir ouvre l’évènement : équipe, date, sans titre libre', () => {
    expect(matchOpenNotification(MATCH, 'U15')).toEqual({
      type: 'match-a-pourvoir',
      title: 'Match à pourvoir',
      body: 'Match U15 · samedi 26 septembre à 14:00 — répondez présent ou absent.',
      url: '/evenements?evenement=e1',
    });
    expect(JSON.stringify(matchOpenNotification(MATCH, 'U15'))).not.toContain(
      'Dupont',
    );
  });
});

describe('notifyEligibleOfficialsOfOpenMatch (DF-010)', () => {
  let db: FakeD1Database;
  let env: Bindings;
  let errorSpy: MockInstance;
  const enqueueMock = vi.mocked(enqueuePersonalDeliveries);
  const drainMock = vi.mocked(drainOutbox);

  beforeEach(() => {
    db = new FakeD1Database();
    env = {
      DB: db as unknown as D1Database,
      CACHE: new FakeKVNamespace() as unknown as KVNamespace,
      SESSION_SECRET: 'test-secret',
    } as unknown as Bindings;
    enqueueMock.mockReset().mockResolvedValue(1);
    drainMock.mockReset().mockResolvedValue(undefined as never);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  async function official(
    email: string,
    diplomas: string[],
    roles: string[] = ['officiel'],
  ): Promise<string> {
    const user = await new UserRepository(db as unknown as D1Database).create({
      email,
      password: PASSWORD,
      firstName: 'A',
      lastName: 'B',
      birthDate: '1990-01-01',
    });
    for (const role of roles) db.userRoles.push({ user_id: user.id, role });
    for (const diploma of diplomas)
      db.userDiplomas.push({ user_id: user.id, diploma, obtained_at: null });
    return user.id;
  }

  it('cible les officiels éligibles sur un poste du besoin, un officiel-admin compris ; ignore les autres', async () => {
    const af2 = await official('af2@x.fr', ['AF2_B']);
    await official('af1@x.fr', ['AF1']); // insufficient level
    await official('sf2@x.fr', ['SF2']); // post not requested
    const admin = await official(
      'admin@x.fr',
      ['AF2_B'],
      ['officiel', 'officiel-admin'],
    );
    await official('nodiploma@x.fr', []);

    await notifyEligibleOfficialsOfOpenMatch(env, MATCH, 'U15', NOW);

    expect(enqueueMock).toHaveBeenCalledTimes(1);
    const [, items] = enqueueMock.mock.calls[0];
    expect(items.map((i) => i.userId).sort()).toEqual([af2, admin].sort());
    expect(items[0].notification).toMatchObject(
      matchOpenNotification(MATCH, 'U15'),
    );
    expect((await actionsFor(items, admin)).titles).toEqual([
      'Présent (arbitre)',
      'Absent',
    ]);
  });

  it('éligibilité sur les diplômes effectifs à la date du jour : un périmé n’est plus destinataire, une date manquante l’est', async () => {
    db.setValidityYears('AF2_B', 2);
    const expired = await official('expired@x.fr', []);
    db.userDiplomas.push({
      user_id: expired,
      diploma: 'AF2_B',
      obtained_at: '2024-09-19',
    });
    const fresh = await official('fresh@x.fr', []);
    db.userDiplomas.push({
      user_id: fresh,
      diploma: 'AF2_B',
      obtained_at: '2024-09-20',
    });
    const undated = await official('undated@x.fr', ['AF2_B']);

    await notifyEligibleOfficialsOfOpenMatch(env, MATCH, 'U15', NOW);

    const [, items] = enqueueMock.mock.calls[0];
    expect(items.map((i) => i.userId).sort()).toEqual([fresh, undated].sort());
  });

  it('aucun envoi : besoin 0 × 0, match déjà commencé, aucun éligible', async () => {
    await official('af2@x.fr', ['AF2_B']);
    const empty = {
      ...MATCH,
      officials: {
        arbitre: { count: 0, minLevel: null },
        scoreur: { count: 0, minLevel: null },
      },
    };
    await notifyEligibleOfficialsOfOpenMatch(env, empty, 'U15', NOW);
    await notifyEligibleOfficialsOfOpenMatch(
      env,
      MATCH,
      'U15',
      '2026-09-26T14:00',
    );
    await notifyEligibleOfficialsOfOpenMatch(
      env,
      {
        ...MATCH,
        officials: { ...MATCH.officials, arbitre: { count: 1, minLevel: 3 } },
      },
      'U15',
      NOW,
    );
    expect(enqueueMock).not.toHaveBeenCalled();
    expect(drainMock).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('ne rejette jamais (D1 en échec, envoi en échec)', async () => {
    await official('af2@x.fr', ['AF2_B']);
    enqueueMock.mockRejectedValueOnce(new Error('boom'));
    await expect(
      notifyEligibleOfficialsOfOpenMatch(env, MATCH, 'U15', NOW),
    ).resolves.toBeUndefined();
    const broken = {
      ...env,
      DB: {
        prepare: () => {
          throw new Error('db down');
        },
      },
    } as unknown as Bindings;
    await expect(
      notifyEligibleOfficialsOfOpenMatch(broken, MATCH, 'U15', NOW),
    ).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  const BOTH = {
    arbitre: { count: 1, minLevel: 2 },
    scoreur: { count: 1, minLevel: 2 },
  };

  async function actionsFor(
    items: readonly { userId: string; notification: { actions?: unknown } }[],
    userId: string,
  ) {
    const notification = items.find((i) => i.userId === userId)
      ?.notification as { actions?: { title: string; url: string }[] };
    const key = await answerKey('test-secret');
    return {
      titles: notification.actions?.map((a) => a.title),
      claims: await Promise.all(
        (notification.actions ?? []).map((a) =>
          verifyAnswerToken(
            key,
            a.url.slice('/api/notifications/reponse/'.length),
            '2026-09-20',
          ),
        ),
      ),
    };
  }

  it('éligible sur un seul poste : Présent (arbitre) / Absent signés pour lui', async () => {
    const af2 = await official('af2@x.fr', ['AF2_B']);
    await notifyEligibleOfficialsOfOpenMatch(env, MATCH, 'U15', NOW);
    const [, items] = enqueueMock.mock.calls[0];
    const { titles, claims } = await actionsFor(items, af2);
    expect(titles).toEqual(['Présent (arbitre)', 'Absent']);
    expect(claims).toEqual([
      {
        kind: 'officiel',
        eventId: 'e1',
        recipientId: af2,
        response: { response: 'present', post: 'arbitre' },
        generation: 0,
        expiresOn: '2026-10-27',
      },
      {
        kind: 'officiel',
        eventId: 'e1',
        recipientId: af2,
        response: { response: 'absent' },
        generation: 0,
        expiresOn: '2026-10-27',
      },
    ]);
  });

  it('seul poste scoreur : Présent (scoreur)', async () => {
    const sf2 = await official('sf2@x.fr', ['SF2']);
    const event = {
      ...MATCH,
      officials: {
        arbitre: { count: 0, minLevel: null },
        scoreur: { count: 1, minLevel: 2 },
      },
    };
    await notifyEligibleOfficialsOfOpenMatch(env, event, 'U15', NOW);
    const [, items] = enqueueMock.mock.calls[0];
    expect((await actionsFor(items, sf2)).titles).toEqual([
      'Présent (scoreur)',
      'Absent',
    ]);
  });

  it('éligible sur les deux postes : sans boutons, texte identique', async () => {
    const both = await official('both@x.fr', ['AF2_B', 'SF2']);
    const event = { ...MATCH, officials: BOTH };
    await notifyEligibleOfficialsOfOpenMatch(env, event, 'U15', NOW);
    const [, items] = enqueueMock.mock.calls[0];
    expect(items).toEqual([
      {
        userId: both,
        notification: matchOpenNotification(event, 'U15'),
      },
    ]);
  });

  it('un seul dépôt quel que soit le nombre d’officiels, puis un drain', async () => {
    await official('a@x.fr', ['AF2_B']);
    await official('b@x.fr', ['AF2_B']);
    await official('c@x.fr', ['AF2_B']);
    await notifyEligibleOfficialsOfOpenMatch(env, MATCH, 'U15', NOW);
    expect(enqueueMock).toHaveBeenCalledTimes(1);
    expect(enqueueMock.mock.calls[0][1]).toHaveLength(3);
    expect(drainMock).toHaveBeenCalledTimes(1);
  });

  it('aucune ligne déposée : pas de drain', async () => {
    await official('a@x.fr', ['AF2_B']);
    enqueueMock.mockResolvedValue(0);
    await notifyEligibleOfficialsOfOpenMatch(env, MATCH, 'U15', NOW);
    expect(drainMock).not.toHaveBeenCalled();
  });

  it('clé de signature impossible : les notifications partent sans boutons, sans fuite dans le log', async () => {
    const af2 = await official('af2@x.fr', ['AF2_B']);
    const noSecret = {
      ...env,
      SESSION_SECRET: undefined,
    } as unknown as Bindings;
    await notifyEligibleOfficialsOfOpenMatch(noSecret, MATCH, 'U15', NOW);
    const [, items] = enqueueMock.mock.calls[0];
    expect(items).toEqual([
      { userId: af2, notification: matchOpenNotification(MATCH, 'U15') },
    ]);
    expect(drainMock).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).not.toContain('/api/');
  });

  it('signature en échec : le log ne porte que la classe d’erreur, ni id ni lien', async () => {
    const af2 = await official('af2@x.fr', ['AF2_B']);
    const event = { ...MATCH, id: 'evt-secret-42' };
    vi.spyOn(crypto.subtle, 'sign').mockRejectedValue(
      new Error(`boom ${af2} ${event.id} /api/notifications/reponse/x`),
    );
    await notifyEligibleOfficialsOfOpenMatch(env, event, 'U15', NOW);
    const [, items] = enqueueMock.mock.calls[0];
    expect(items).toEqual([
      { userId: af2, notification: matchOpenNotification(event, 'U15') },
    ]);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][1]).toBe('Error');
    const logged = errorSpy.mock.calls[0].map(String).join(' ');
    expect(logged).not.toContain(af2);
    expect(logged).not.toContain(event.id);
    expect(logged).not.toContain('/api/');
  });

  it('payload avec ids UUID : moins de 2 500 octets', async () => {
    const af2 = await official('af2@x.fr', ['AF2_B']);
    const event = { ...MATCH, id: crypto.randomUUID() };
    await notifyEligibleOfficialsOfOpenMatch(env, event, 'U15', NOW);
    const [, items] = enqueueMock.mock.calls[0];
    expect(items.map((i) => i.userId)).toEqual([af2]);
    const notification = items[0].notification;
    expect(notification.actions).toHaveLength(2);
    expect(
      new TextEncoder().encode(JSON.stringify(notification)).length,
    ).toBeLessThan(2500);
  });
});
