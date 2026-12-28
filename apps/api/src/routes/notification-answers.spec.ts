import { vi } from 'vitest';
import type { AttendanceStatus, MyResponseDto } from '@pumas/shared-contracts';
import {
  answerKey,
  answerUrl,
  signAnswerToken,
  type AnswerClaim,
} from '../push/answer-token';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

vi.mock('../push/send', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../push/send')>()),
  drainOutbox: vi.fn(async () => ({
    claimed: 0,
    delivered: 0,
    retried: 0,
    abandoned: 0,
  })),
}));

/** Club time is UTC+1 in December: 10:00 club time. */
const NOW = '2026-12-01T09:00:00.000Z';
/** 19:30 club time on 5 December, after the start of `e1`. */
const AFTER_START = '2026-12-05T18:30:00.000Z';
/** 16:00 club time on 6 December, after the start of `m1`. */
const AFTER_MATCH_START = '2026-12-06T15:00:00.000Z';
/** Last valid day of the links signed by the tests. */
const EXPIRES_ON = '2027-01-05';

describe('route de réponse depuis la notification', () => {
  let h: SqliteHarness;

  const generationOf = (userId: string): number =>
    (
      h.db
        .prepare('SELECT session_generation AS g FROM users WHERE id = ?')
        .get(userId) as { g: number } | undefined
    )?.g ?? 0;

  const link = async (
    claim: AnswerClaim,
    secret = h.env.SESSION_SECRET,
  ): Promise<string> =>
    answerUrl(await signAnswerToken(await answerKey(secret), claim));

  const presence = (
    recipientId: string,
    inviteeId: string,
    status: AttendanceStatus,
    eventId = 'e1',
  ): AnswerClaim => ({
    kind: 'presence',
    eventId,
    recipientId,
    inviteeId,
    status,
    generation: generationOf(recipientId),
    expiresOn: EXPIRES_ON,
  });

  const official = (
    recipientId: string,
    response: MyResponseDto,
    eventId = 'm1',
  ): AnswerClaim => ({
    kind: 'officiel',
    eventId,
    recipientId,
    response,
    generation: generationOf(recipientId),
    expiresOn: EXPIRES_ON,
  });

  const tap = async (claim: AnswerClaim): Promise<Response> =>
    h.request(await link(claim));

  /** Status, no body, never cached. */
  const expectAnswered = async (res: Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toBe('');
  };

  const rows = (eventId: string) =>
    h.db
      .prepare(
        'SELECT user_id, status, set_by_coach FROM event_invitees WHERE event_id = ? ORDER BY user_id',
      )
      .all(eventId)
      .map((r) => {
        const row = r as {
          user_id: string;
          status: string | null;
          set_by_coach: number;
        };
        return {
          userId: row.user_id,
          status: row.status,
          byCoach: row.set_by_coach === 1,
        };
      });
  const officialRows = (eventId = 'm1') =>
    h.db
      .prepare(
        'SELECT user_id, response, post FROM event_official_responses WHERE event_id = ? ORDER BY user_id',
      )
      .all(eventId)
      .map((r) => ({ ...r }));
  const outbox = () =>
    h
      .outbox()
      .map((o) => [o.userId, o.notification.type])
      .sort();

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.account({ id: 'coach', roles: ['coach'], coached: ['t1'] });
    h.seed.subscription('coach');
    for (const id of ['p1', 'p2']) {
      h.seed.account({ id, roles: ['joueur'], played: ['t1'] });
    }
    h.seed.account({
      id: 'kid',
      email: null,
      birthDate: '2014-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'dad', roles: [] });
    h.seed.link('kid', 'dad');
    h.seed.account({ id: 'o1', roles: ['officiel'] });
    // e1: launched, upcoming, whole team.
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      startsAt: '2026-12-05T18:00',
      launchedAt: '2026-11-28T18:00',
    });
    // m1: match with a validated need of one arbitre (level 1) and no scoreur.
    h.seed.event({
      id: 'm1',
      teamId: 't1',
      type: 'match',
      startsAt: '2026-12-06T15:00',
      launchedAt: '2026-11-29T15:00',
    });
    h.db.exec(
      `INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level, validated_at, opened_at)
         VALUES ('m1', 1, 1, 0, NULL, '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z');
       INSERT INTO user_diplomas (user_id, diploma) VALUES ('o1', 'AF1'), ('o1', 'SF1');`,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('jeton valide : réponse écrite, 204 sans corps, no-store', async () => {
    await expectAnswered(await tap(presence('p1', 'p1', 'present')), 204);
    expect(rows('e1')).toEqual([
      { userId: 'p1', status: 'present', byCoach: false },
    ]);
  });

  it('parent pour son enfant sans accès', async () => {
    await expectAnswered(await tap(presence('dad', 'kid', 'absent')), 204);
    expect(rows('e1')).toEqual([
      { userId: 'kid', status: 'absent', byCoach: false },
    ]);
  });

  it('présent puis absent par le lien : désistement aux coachs', async () => {
    await expectAnswered(await tap(presence('p1', 'p1', 'present')), 204);
    await expectAnswered(await tap(presence('p1', 'p1', 'absent')), 204);
    await h.flush();
    expect(outbox()).toEqual([['coach', 'desistement']]);
  });

  it('toucher répété : idempotent, un seul désistement', async () => {
    await expectAnswered(await tap(presence('p1', 'p1', 'present')), 204);
    const absent = await link(presence('p1', 'p1', 'absent'));
    await expectAnswered(await h.request(absent), 204);
    await h.flush();
    await expectAnswered(await h.request(absent), 204);
    await h.flush();
    expect(rows('e1')).toEqual([
      { userId: 'p1', status: 'absent', byCoach: false },
    ]);
    expect(outbox()).toEqual([['coach', 'desistement']]);
  });

  it('jeton altéré, expiré, d’un autre secret ou mal formé : 403, rien d’écrit', async () => {
    const valid = await link(presence('p1', 'p1', 'present'));
    const token = valid.slice(valid.lastIndexOf('/') + 1);
    const [payload, signature] = token.split('.');
    const flip = (text: string) =>
      (text[0] === 'A' ? 'B' : 'A') + text.slice(1);
    const forged = answerUrl(
      `${Buffer.from(
        JSON.stringify({
          v: 1,
          k: 'p',
          e: 'e1',
          u: 'p1',
          g: 0,
          x: EXPIRES_ON,
          i: 'p2',
          s: 'present',
        }),
      ).toString('base64url')}.${signature}`,
    );
    for (const url of [
      answerUrl(`${flip(payload)}.${signature}`),
      answerUrl(`${payload}.${flip(signature)}`),
      forged,
      await link(presence('p1', 'p1', 'present'), 'un-autre-secret'),
      '/api/notifications/reponse/abc',
      answerUrl(`${payload}.${signature}.${signature}`),
    ]) {
      await expectAnswered(await h.request(url), 403);
    }
    vi.setSystemTime(new Date('2027-01-06T09:00:00.000Z'));
    await expectAnswered(await h.request(valid), 403);
    expect(rows('e1')).toEqual([]);
  });

  it('génération de session changée (mot de passe, email, retrait d’accès) : 403', async () => {
    const url = await link(presence('p1', 'p1', 'present'));
    h.db.exec(
      `UPDATE users SET session_generation = session_generation + 1 WHERE id = 'p1'`,
    );
    await expectAnswered(await h.request(url), 403);
    expect(rows('e1')).toEqual([]);
  });

  it('destinataire supprimé ou sans accès : 403', async () => {
    const deleted = await link(presence('p1', 'p1', 'present'));
    h.db.exec(`DELETE FROM users WHERE id = 'p1'`);
    await expectAnswered(await h.request(deleted), 403);
    await expectAnswered(await tap(presence('kid', 'kid', 'present')), 403);
    expect(rows('e1')).toEqual([]);
  });

  it('jeton d’un compte pour l’invité d’un autre : 403, rien d’écrit', async () => {
    await expectAnswered(await tap(presence('p1', 'p2', 'present')), 403);
    expect(rows('e1')).toEqual([]);
  });

  it.each([
    {
      name: 'non lancé',
      status: 409,
      claim: () => presence('p1', 'p1', 'present', 'e0'),
      arrange: () =>
        h.seed.event({ id: 'e0', teamId: 't1', startsAt: '2026-12-20T18:00' }),
    },
    {
      name: 'commencé',
      status: 409,
      claim: () => presence('p1', 'p1', 'present'),
      arrange: () => vi.setSystemTime(new Date(AFTER_START)),
    },
    {
      name: 'plus invité',
      status: 409,
      claim: () => presence('p1', 'p1', 'present', 'e2'),
      arrange: () => {
        h.seed.event({
          id: 'e2',
          teamId: 't1',
          startsAt: '2026-12-05T19:00',
          launchedAt: '2026-11-28T19:00',
          mode: 'selection',
        });
        h.seed.invitee('e2', 'p2');
      },
    },
    {
      name: 'lien parent retiré',
      status: 404,
      claim: () => presence('dad', 'kid', 'present'),
      arrange: () => h.db.exec('DELETE FROM user_parents'),
    },
  ])(
    'refus métier : rien d’écrit ($name)',
    async ({ status, claim, arrange }) => {
      const url = await link(claim());
      arrange();
      const { eventId } = claim();
      const before = rows(eventId);
      await expectAnswered(await h.request(url), status);
      expect(rows(eventId)).toEqual(before);
    },
  );

  it('enfant devenu autonome entre l’envoi et le toucher : 403', async () => {
    const url = await link(presence('dad', 'kid', 'present'));
    // An account with access holds an email and a password (all-or-nothing CHECK).
    h.db.exec(
      `UPDATE users SET email = 'kid@x.fr', password_hash = 'hash', password_salt = 'salt', password_iterations = 100 WHERE id = 'kid'`,
    );
    await expectAnswered(await h.request(url), 403);
    expect(rows('e1')).toEqual([]);
  });

  it('requête HEAD : 405 sans corps, no-store, rien d’écrit', async () => {
    const res = await h.request(await link(presence('p1', 'p1', 'present')), {
      method: 'HEAD',
    });
    await expectAnswered(res, 405);
    expect(res.headers.get('allow')).toBe('GET');
    expect(rows('e1')).toEqual([]);
  });

  it('navigateur partagé : la session d’un autre compte n’y change rien', async () => {
    await h.loginAs('p2');
    await expectAnswered(await tap(presence('p1', 'p1', 'present')), 204);
    expect(rows('e1')).toEqual([
      { userId: 'p1', status: 'present', byCoach: false },
    ]);
  });

  it('officiel : présent sur le seul poste, absent, changement de poste', async () => {
    await expectAnswered(
      await tap(official('o1', { response: 'present', post: 'arbitre' })),
      204,
    );
    expect(officialRows()).toEqual([
      { user_id: 'o1', response: 'present', post: 'arbitre' },
    ]);
    await expectAnswered(
      await tap(official('o1', { response: 'absent' })),
      204,
    );
    expect(officialRows()).toEqual([
      { user_id: 'o1', response: 'absent', post: null },
    ]);
    h.db.exec(
      `UPDATE match_officials SET scoreurs_count = 1, scoreurs_min_level = 1 WHERE event_id = 'm1'`,
    );
    await expectAnswered(
      await tap(official('o1', { response: 'present', post: 'arbitre' })),
      204,
    );
    await expectAnswered(
      await tap(official('o1', { response: 'present', post: 'scoreur' })),
      204,
    );
    expect(officialRows()).toEqual([
      { user_id: 'o1', response: 'present', post: 'scoreur' },
    ]);
  });

  it.each([
    {
      name: 'verrouillé',
      status: 409,
      arrange: () =>
        h.db.exec(
          `UPDATE match_officials SET locked_at = '2026-11-30T00:00:00.000Z' WHERE event_id = 'm1'`,
        ),
    },
    {
      name: 'commencé',
      status: 409,
      arrange: () => vi.setSystemTime(new Date(AFTER_MATCH_START)),
    },
    {
      name: 'non validé',
      status: 404,
      arrange: () =>
        h.db.exec(
          `UPDATE match_officials SET validated_at = NULL WHERE event_id = 'm1'`,
        ),
    },
    {
      name: 'pas encore ouvert',
      status: 409,
      arrange: () =>
        h.db.exec(
          `UPDATE match_officials SET opened_at = NULL WHERE event_id = 'm1'`,
        ),
    },
    {
      name: 'plus éligible',
      status: 403,
      arrange: () =>
        h.db.exec(
          `INSERT INTO event_official_responses (event_id, user_id, response) VALUES ('m1', 'o1', 'absent');
           DELETE FROM user_diplomas WHERE user_id = 'o1';`,
        ),
    },
    {
      name: 'rôle officiel retiré',
      status: 403,
      arrange: () => h.db.exec(`DELETE FROM user_roles WHERE user_id = 'o1'`),
    },
  ])('officiel : $name, rien d’écrit', async ({ status, arrange }) => {
    const url = await link(
      official('o1', { response: 'present', post: 'arbitre' }),
    );
    arrange();
    const before = officialRows();
    await expectAnswered(await h.request(url), status);
    expect(officialRows()).toEqual(before);
  });

  it('double statut joueur + officiel : chaque jeton n’écrit que dans sa table', async () => {
    h.seed.account({
      id: 'po',
      roles: ['joueur', 'officiel'],
      played: ['t1'],
    });
    h.db.exec(
      `INSERT INTO user_diplomas (user_id, diploma) VALUES ('po', 'AF1')`,
    );
    await expectAnswered(await tap(presence('po', 'po', 'present', 'm1')), 204);
    expect(rows('m1')).toEqual([
      { userId: 'po', status: 'present', byCoach: false },
    ]);
    expect(officialRows()).toEqual([]);
    await expectAnswered(
      await tap(official('po', { response: 'absent' })),
      204,
    );
    expect(officialRows()).toEqual([
      { user_id: 'po', response: 'absent', post: null },
    ]);
    expect(rows('m1')).toEqual([
      { userId: 'po', status: 'present', byCoach: false },
    ]);
  });
});
