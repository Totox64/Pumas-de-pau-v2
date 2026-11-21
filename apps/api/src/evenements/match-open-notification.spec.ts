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
import { sendPush } from '../push/send';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import { UserRepository } from '../auth/users';
import {
  formatMatchStart,
  matchOpenNotification,
  notifyEligibleOfficialsOfOpenMatch,
} from './match-open-notification';

vi.mock('../push/send', () => ({ sendPush: vi.fn() }));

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
  it('Match à pourvoir ouvre l’onglet Officiels : équipe, date, sans titre libre', () => {
    expect(matchOpenNotification(MATCH, 'U15')).toEqual({
      type: 'match-a-pourvoir',
      title: 'Match à pourvoir',
      body: 'Match U15 · samedi 26 septembre à 14:00 — répondez présent ou absent.',
      url: '/evenements?evenement=e1&onglet=officiels',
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
  const sendPushMock = vi.mocked(sendPush);

  beforeEach(() => {
    db = new FakeD1Database();
    env = {
      DB: db as unknown as D1Database,
      CACHE: new FakeKVNamespace() as unknown as KVNamespace,
    } as unknown as Bindings;
    sendPushMock.mockReset().mockResolvedValue(undefined);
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

  it('cible les officiels éligibles sur un poste du besoin, sauf l’appelant ; ignore les autres', async () => {
    const af2 = await official('af2@x.fr', ['AF2_B']);
    await official('af1@x.fr', ['AF1']); // insufficient level
    await official('sf2@x.fr', ['SF2']); // post not requested
    const self = await official(
      'self@x.fr',
      ['AF2_B'],
      ['officiel', 'officiel-admin'],
    );
    await official('nodiploma@x.fr', []);

    await notifyEligibleOfficialsOfOpenMatch(env, MATCH, 'U15', self, NOW);

    expect(sendPushMock).toHaveBeenCalledTimes(1);
    const [, ids, notification] = sendPushMock.mock.calls[0];
    expect([...ids]).toEqual([af2]);
    expect(notification).toEqual(matchOpenNotification(MATCH, 'U15'));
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

    await notifyEligibleOfficialsOfOpenMatch(env, MATCH, 'U15', 'x', NOW);

    const [, ids] = sendPushMock.mock.calls[0];
    expect([...ids].sort()).toEqual([fresh, undated].sort());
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
    await notifyEligibleOfficialsOfOpenMatch(env, empty, 'U15', 'x', NOW);
    await notifyEligibleOfficialsOfOpenMatch(
      env,
      MATCH,
      'U15',
      'x',
      '2026-09-26T14:00',
    );
    await notifyEligibleOfficialsOfOpenMatch(
      env,
      {
        ...MATCH,
        officials: { ...MATCH.officials, arbitre: { count: 1, minLevel: 3 } },
      },
      'U15',
      'x',
      NOW,
    );
    expect(sendPushMock).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('ne rejette jamais (D1 en échec, envoi en échec)', async () => {
    await official('af2@x.fr', ['AF2_B']);
    sendPushMock.mockRejectedValueOnce(new Error('boom'));
    await expect(
      notifyEligibleOfficialsOfOpenMatch(env, MATCH, 'U15', 'x', NOW),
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
      notifyEligibleOfficialsOfOpenMatch(broken, MATCH, 'U15', 'x', NOW),
    ).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });
});
