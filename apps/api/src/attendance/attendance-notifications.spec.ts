import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerKey, verifyAnswerToken } from '../push/answer-token';
import { enqueuePersonalDeliveries } from '../push/outbox';
import { drainOutbox } from '../push/send';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import {
  WITHDRAWAL_MIN_INTERVAL_MS,
  answerableInvitees,
  attendanceNotification,
  eventRefs,
  groupedAttendanceNotification,
  notifyWithdrawal,
  sendAttendanceNotifications,
  withdrawalNotification,
  type AttendanceNotice,
  type EventRef,
} from './attendance-notifications';

vi.mock('../push/send', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../push/send')>()),
  drainOutbox: vi.fn(async () => undefined),
}));

const REF: EventRef = {
  id: 'e1',
  teamId: 't1',
  type: 'entrainement',
  teamName: 'U15',
  startsAt: '2026-09-26T14:00',
};
const MATCH_REF: EventRef = { ...REF, id: 'm1', type: 'match' };
const DATE = 'samedi 26 septembre à 14:00';
const LINK = '/evenements?evenement=e1';

describe('textes des six avis', () => {
  const expected: Record<AttendanceNotice, object> = {
    invitation: {
      type: 'convocation',
      title: 'Convocation',
      body: `Entraînement U15 · ${DATE} — répondez présent ou absent.`,
      url: LINK,
    },
    reminder: {
      type: 'relance-convocation',
      title: 'Relance',
      body: `Entraînement U15 · ${DATE} — vous n’avez pas encore répondu.`,
      url: LINK,
    },
    changed: {
      type: 'evenement-modifie',
      title: 'Évènement modifié',
      body: `Entraînement U15 · désormais ${DATE} — vérifiez votre réponse.`,
      url: LINK,
    },
    withdrawn: {
      type: 'convocation-retiree',
      title: 'Convocation retirée',
      body: `Entraînement U15 · ${DATE} — vous n’êtes plus convoqué.`,
      url: '/evenements',
    },
    cancelled: {
      type: 'evenement-annule',
      title: 'Évènement annulé',
      body: `Entraînement U15 · ${DATE} — il n’aura pas lieu.`,
      url: '/evenements',
    },
  };
  it.each(Object.keys(expected) as AttendanceNotice[])('%s', (notice) => {
    expect(attendanceNotification(notice, REF)).toEqual(expected[notice]);
  });
  it('désistement', () => {
    expect(withdrawalNotification(MATCH_REF)).toEqual({
      type: 'desistement',
      title: 'Désistement',
      body: `Match U15 · ${DATE} — un invité ne viendra plus.`,
      url: '/evenements?evenement=m1',
    });
  });
  it('aucun texte ne contient un nom, un titre libre ou un prénom', () => {
    const all = [
      ...Object.keys(expected).map((n) =>
        attendanceNotification(n as AttendanceNotice, REF),
      ),
      withdrawalNotification(REF),
      groupedAttendanceNotification([
        { notice: 'invitation', event: REF },
        { notice: 'reminder', event: MATCH_REF },
      ]),
    ];
    expect(JSON.stringify(all)).not.toMatch(/Zoé|Dupont|Titre libre/);
  });
});

describe('groupedAttendanceNotification', () => {
  const sessions = Array.from({ length: 8 }, (_, i) => ({
    notice: 'invitation' as const,
    event: { ...REF, id: `s${i}` },
  }));
  it('un seul avis : la notification de l’évènement ; plusieurs : regroupée', () => {
    expect(
      groupedAttendanceNotification([{ notice: 'invitation', event: REF }]),
    ).toEqual(attendanceNotification('invitation', REF));
    expect(groupedAttendanceNotification(sessions)).toEqual({
      type: 'convocations-groupees',
      title: '8 convocations',
      body: 'Entraînements U15 — répondez présent ou absent pour chacun.',
      url: '/evenements?reponse=a-repondre',
    });
  });
  it('matchs d’une équipe : sujet « Matchs U15 »', () => {
    const n = groupedAttendanceNotification([
      { notice: 'invitation', event: MATCH_REF },
      { notice: 'invitation', event: { ...MATCH_REF, id: 'm2' } },
    ]);
    expect(n.body).toBe('Matchs U15 — répondez présent ou absent pour chacun.');
  });
  it('évènements de deux équipes : sujet générique', () => {
    const n = groupedAttendanceNotification([
      { notice: 'invitation', event: REF },
      {
        notice: 'invitation',
        event: { ...REF, id: 'e2', teamId: 't2', teamName: 'U12' },
      },
    ]);
    expect(n.body).toBe(
      'Plusieurs évènements — répondez présent ou absent pour chacun.',
    );
  });
  it('convocation et relance : « n réponses attendues »', () => {
    const n = groupedAttendanceNotification([
      { notice: 'invitation', event: REF },
      { notice: 'reminder', event: { ...REF, id: 'e2' } },
    ]);
    expect(n.title).toBe('2 réponses attendues');
    expect(n.type).toBe('convocations-groupees');
  });
  it('modifiés et annulés ou retirés', () => {
    expect(
      groupedAttendanceNotification([
        { notice: 'changed', event: REF },
        { notice: 'changed', event: { ...REF, id: 'e2' } },
      ]),
    ).toEqual({
      type: 'evenements-modifies',
      title: '2 évènements modifiés',
      body: 'Entraînements U15 — vérifiez vos réponses.',
      url: '/evenements',
    });
    expect(
      groupedAttendanceNotification([
        { notice: 'cancelled', event: REF },
        { notice: 'withdrawn', event: { ...REF, id: 'e2' } },
      ]),
    ).toEqual({
      type: 'evenements-annules',
      title: '2 évènements annulés',
      body: 'Entraînements U15 — vous n’y êtes plus attendu.',
      url: '/evenements',
    });
  });
});

describe('answerableInvitees', () => {
  const none = new Map<string, string[]>();
  it('soi avec accès', () => {
    expect(
      answerableInvitees('p1', [{ userId: 'p1', hasAccess: true }], none, []),
    ).toEqual(new Set(['p1']));
  });
  it('enfant sans accès relié', () => {
    expect(
      answerableInvitees(
        'dad',
        [
          { userId: 'kid', hasAccess: false },
          { userId: 'other', hasAccess: false },
          { userId: 'p2', hasAccess: true },
        ],
        new Map([
          ['kid', ['dad', 'mum']],
          ['other', ['mum']],
        ]),
        [],
      ),
    ).toEqual(new Set(['kid']));
  });
  it('enfant avec accès exclu', () => {
    expect(
      answerableInvitees(
        'dad',
        [{ userId: 'teen', hasAccess: true }],
        new Map([['teen', ['dad']]]),
        [],
      ),
    ).toEqual(new Set());
  });
  it('invité notifié absent de la liste compté', () => {
    expect(
      answerableInvitees(
        'dad',
        [{ userId: 'kid', hasAccess: false }],
        new Map([['kid', ['dad']]]),
        ['kid2'],
      ),
    ).toEqual(new Set(['kid', 'kid2']));
  });
});

describe('envoi', () => {
  let h: SqliteHarness;
  beforeEach(async () => {
    vi.mocked(drainOutbox).mockClear();
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.team('t2', 'U12');
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-09-26T14:00' });
    h.seed.event({ id: 'e2', teamId: 't1', startsAt: '2026-09-27T14:00' });
  });
  const person = (id: string, extra: object = {}) => {
    h.seed.account({
      id,
      firstName: 'Zoé',
      lastName: 'Dupont',
      roles: ['joueur'],
      ...extra,
    });
    h.seed.subscription(id);
  };
  const ids = () => h.outbox().map((o) => o.userId);
  const actionsOf = (userId: string) =>
    h.outbox().find((o) => o.userId === userId)?.notification.actions;
  const claimsOf = async (userId: string) => {
    const key = await answerKey(h.env.SESSION_SECRET);
    return Promise.all(
      (actionsOf(userId) ?? []).map((a) =>
        verifyAnswerToken(
          key,
          a.url.slice('/api/notifications/reponse/'.length),
          '2026-09-01',
        ),
      ),
    );
  };

  it('eventRefs lit les noms d’équipe', async () => {
    const refs = await eventRefs(h.env.DB, [
      {
        id: 'e1',
        teamId: 't1',
        type: 'entrainement',
        startsAt: '2026-09-26T14:00',
      },
      { id: 'x', teamId: 't2', type: 'match', startsAt: '2026-09-28T10:00' },
    ]);
    expect(refs.map((r) => r.teamName)).toEqual(['U15', 'U12']);
  });

  it('convocation et relance pour la même personne : une seule notification', async () => {
    person('p1');
    await sendAttendanceNotifications(h.env, [
      { notice: 'invitation', event: REF, inviteeIds: ['p1'] },
      { notice: 'reminder', event: { ...REF, id: 'e2' }, inviteeIds: ['p1'] },
    ]);
    expect(h.outbox()).toHaveLength(1);
    expect(h.outbox()[0].notification.title).toBe('2 réponses attendues');
    expect(JSON.stringify(h.outbox())).not.toMatch(/Zoé|Dupont/);
  });

  it('un invité sans accès est remplacé par chacun de ses parents', async () => {
    person('kid', { email: null });
    person('mum');
    person('dad');
    h.seed.link('kid', 'mum');
    h.seed.link('kid', 'dad');
    await sendAttendanceNotifications(h.env, [
      { notice: 'invitation', event: REF, inviteeIds: ['kid'] },
    ]);
    expect(ids().sort()).toEqual(['dad', 'mum']);
  });

  it('un parent de deux enfants invités au même évènement reçoit une notification', async () => {
    person('k1', { email: null });
    person('k2', { email: null });
    person('mum');
    h.seed.link('k1', 'mum');
    h.seed.link('k2', 'mum');
    await sendAttendanceNotifications(h.env, [
      { notice: 'invitation', event: REF, inviteeIds: ['k1', 'k2'] },
    ]);
    expect(ids()).toEqual(['mum']);
    expect(h.outbox()[0].notification.title).toBe('Convocation');
  });

  it('un parent dont un enfant entre et l’autre reste au même évènement reçoit la convocation à l’unité', async () => {
    person('k1', { email: null });
    person('k2', { email: null });
    person('mum');
    h.seed.link('k1', 'mum');
    h.seed.link('k2', 'mum');
    await sendAttendanceNotifications(h.env, [
      { notice: 'withdrawn', event: REF, inviteeIds: ['k1'] },
      { notice: 'invitation', event: REF, inviteeIds: ['k2'] },
      { notice: 'changed', event: REF, inviteeIds: ['k1'] },
    ]);
    expect(ids()).toEqual(['mum']);
    expect(h.outbox()[0].notification).toMatchObject({
      type: 'convocation',
      title: 'Convocation',
    });
  });

  it('un évènement compte une fois dans un regroupement, quel que soit le nombre d’avis', async () => {
    person('k1', { email: null });
    person('k2', { email: null });
    person('mum');
    h.seed.link('k1', 'mum');
    h.seed.link('k2', 'mum');
    const E2 = { ...REF, id: 'e2' };
    await sendAttendanceNotifications(h.env, [
      { notice: 'changed', event: REF, inviteeIds: ['k1'] },
      { notice: 'withdrawn', event: REF, inviteeIds: ['k2'] },
      { notice: 'changed', event: E2, inviteeIds: ['k1'] },
    ]);
    expect(h.outbox()).toHaveLength(1);
    expect(h.outbox()[0].notification.title).toBe('2 évènements modifiés');
  });

  it('un parent invité lui-même et parent d’un enfant sans accès invité reçoit une notification', async () => {
    person('k1', { email: null });
    person('mum');
    h.seed.link('k1', 'mum');
    await sendAttendanceNotifications(h.env, [
      { notice: 'invitation', event: REF, inviteeIds: ['mum', 'k1'] },
    ]);
    expect(ids()).toEqual(['mum']);
  });

  it('un coach invité et parent d’un enfant invité reçoit une seule notification, comme les autres', async () => {
    person('k1', { email: null });
    person('coach');
    person('p1');
    h.seed.link('k1', 'coach');
    await sendAttendanceNotifications(h.env, [
      {
        notice: 'invitation',
        event: REF,
        inviteeIds: ['coach', 'k1', 'p1'],
      },
    ]);
    expect(ids().sort()).toEqual(['coach', 'p1']);
  });

  it('drain seulement sur demande', async () => {
    person('p1');
    const d = [
      { notice: 'cancelled' as const, event: REF, inviteeIds: ['p1'] },
    ];
    await sendAttendanceNotifications(h.env, d);
    expect(drainOutbox).not.toHaveBeenCalled();
    await sendAttendanceNotifications(h.env, d, { drain: true });
    expect(drainOutbox).toHaveBeenCalledTimes(1);
  });

  it('50 évènements et 30 invités déposent en une instruction', async () => {
    const invitees = Array.from({ length: 30 }, (_, i) => `p${i}`);
    invitees.forEach((id) => person(id));
    const deliveries = Array.from({ length: 50 }, (_, i) => ({
      notice: 'invitation' as const,
      event: { ...REF, id: `x${i}` },
      inviteeIds: invitees,
    }));
    const prepared: string[] = [];
    const db = h.env.DB;
    const original = db.prepare.bind(db);
    const spy = vi.spyOn(db, 'prepare').mockImplementation(((sql: string) => {
      prepared.push(sql);
      return original(sql);
    }) as never);
    await sendAttendanceNotifications(h.env, deliveries);
    spy.mockRestore();
    expect(
      prepared.filter((s) => /INSERT INTO push_outbox/.test(s)),
    ).toHaveLength(1);
    expect(prepared.length).toBeLessThanOrEqual(5);
    expect(h.outbox()).toHaveLength(30);
    expect(h.outbox()[0].notification.title).toBe('50 convocations');
  });

  describe('boutons de réponse', () => {
    it('convocation d’un seul invité : Présent / Absent signés pour lui', async () => {
      person('p1');
      await sendAttendanceNotifications(h.env, [
        { notice: 'invitation', event: REF, inviteeIds: ['p1'] },
      ]);
      expect(actionsOf('p1')?.map((a) => a.title)).toEqual([
        'Présent',
        'Absent',
      ]);
      const claim = {
        kind: 'presence',
        eventId: 'e1',
        recipientId: 'p1',
        inviteeId: 'p1',
        generation: 0,
        expiresOn: '2026-10-27',
      };
      expect(await claimsOf('p1')).toEqual([
        { ...claim, status: 'present' },
        { ...claim, status: 'absent' },
      ]);
      const { title, body } = attendanceNotification('invitation', REF);
      expect(h.outbox()[0].notification).toMatchObject({ title, body });
    });

    it('relance d’un seul invité : boutons', async () => {
      person('p1');
      await sendAttendanceNotifications(h.env, [
        { notice: 'reminder', event: REF, inviteeIds: ['p1'] },
      ]);
      expect(actionsOf('p1')?.map((a) => a.title)).toEqual([
        'Présent',
        'Absent',
      ]);
      const { title, body } = attendanceNotification('reminder', REF);
      expect(h.outbox()[0].notification).toMatchObject({ title, body });
    });

    it('la génération signée est la génération de session du destinataire', async () => {
      person('p1');
      h.db
        .prepare("UPDATE users SET session_generation = 3 WHERE id = 'p1'")
        .run();
      await sendAttendanceNotifications(h.env, [
        { notice: 'invitation', event: REF, inviteeIds: ['p1'] },
      ]);
      expect((await claimsOf('p1')).map((c) => c?.generation)).toEqual([3, 3]);
    });

    it('parent d’un seul enfant sans accès : boutons pour l’enfant', async () => {
      person('kid', { email: null });
      person('dad');
      h.seed.link('kid', 'dad');
      await sendAttendanceNotifications(h.env, [
        { notice: 'invitation', event: REF, inviteeIds: ['kid'] },
      ]);
      expect(await claimsOf('dad')).toEqual([
        expect.objectContaining({
          recipientId: 'dad',
          inviteeId: 'kid',
          status: 'present',
        }),
        expect.objectContaining({
          recipientId: 'dad',
          inviteeId: 'kid',
          status: 'absent',
        }),
      ]);
    });

    it('parent dont un enfant sort et l’autre entre : boutons pour l’entrant', async () => {
      person('k1', { email: null });
      person('k2', { email: null, played: ['t1'] });
      person('mum');
      h.seed.link('k1', 'mum');
      h.seed.link('k2', 'mum');
      await sendAttendanceNotifications(h.env, [
        { notice: 'withdrawn', event: REF, inviteeIds: ['k1'] },
        { notice: 'invitation', event: REF, inviteeIds: ['k2'] },
      ]);
      expect(
        (await claimsOf('mum')).map(
          (c) => c?.kind === 'presence' && c.inviteeId,
        ),
      ).toEqual(['k2', 'k2']);
    });

    it('parent de deux enfants sans accès invités, relance citant un seul : sans boutons', async () => {
      person('kidA', { email: null, played: ['t1'] });
      person('kidB', { email: null, played: ['t1'] });
      person('mum');
      h.seed.link('kidA', 'mum');
      h.seed.link('kidB', 'mum');
      await sendAttendanceNotifications(h.env, [
        { notice: 'reminder', event: REF, inviteeIds: ['kidA'] },
      ]);
      expect(ids()).toEqual(['mum']);
      expect(actionsOf('mum')).toBeUndefined();
    });

    it('parent de deux enfants sans accès invités en sélection, relance citant un seul : sans boutons', async () => {
      h.seed.event({
        id: 'l1',
        teamId: 't1',
        startsAt: '2026-09-26T14:00',
        mode: 'selection',
      });
      person('kidA', { email: null });
      person('kidB', { email: null });
      person('mum');
      h.seed.link('kidA', 'mum');
      h.seed.link('kidB', 'mum');
      h.seed.invitee('l1', 'kidA');
      h.seed.invitee('l1', 'kidB', 'present');
      await sendAttendanceNotifications(h.env, [
        {
          notice: 'reminder',
          event: { ...REF, id: 'l1' },
          inviteeIds: ['kidA'],
        },
      ]);
      expect(ids()).toEqual(['mum']);
      expect(actionsOf('mum')).toBeUndefined();
    });

    it('parent joueur de l’équipe, relance citant seulement son enfant sans accès : sans boutons', async () => {
      person('k1', { email: null });
      person('mum', { played: ['t1'] });
      h.seed.link('k1', 'mum');
      await sendAttendanceNotifications(h.env, [
        { notice: 'reminder', event: REF, inviteeIds: ['k1'] },
      ]);
      expect(ids()).toEqual(['mum']);
      expect(actionsOf('mum')).toBeUndefined();
    });

    it('boutons en échec : la notification part sans boutons, sans id dans les logs', async () => {
      person('p1');
      const err = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      const db = h.env.DB;
      const original = db.prepare.bind(db);
      vi.spyOn(db, 'prepare').mockImplementation(((sql: string) => {
        if (/session_generation/.test(sql)) {
          throw new Error(`boom p1 ${REF.id}`);
        }
        return original(sql);
      }) as never);
      await sendAttendanceNotifications(h.env, [
        { notice: 'invitation', event: REF, inviteeIds: ['p1'] },
      ]);
      expect(h.outbox()).toHaveLength(1);
      expect(h.outbox()[0].notification).toEqual(
        attendanceNotification('invitation', REF),
      );
      expect(err).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(err.mock.calls);
      expect(logged).not.toContain('p1');
      expect(logged).not.toContain(REF.id);
      expect(logged).not.toContain('/api/notifications/reponse/');
      err.mockRestore();
    });

    it('parent invité avec son enfant sans accès : sans boutons', async () => {
      person('k1', { email: null });
      person('mum');
      h.seed.link('k1', 'mum');
      await sendAttendanceNotifications(h.env, [
        { notice: 'invitation', event: REF, inviteeIds: ['mum', 'k1'] },
      ]);
      expect(ids()).toEqual(['mum']);
      expect(actionsOf('mum')).toBeUndefined();
    });

    it('regroupée (deux évènements) : sans boutons', async () => {
      person('p1');
      await sendAttendanceNotifications(h.env, [
        { notice: 'invitation', event: REF, inviteeIds: ['p1'] },
        {
          notice: 'invitation',
          event: { ...REF, id: 'e2' },
          inviteeIds: ['p1'],
        },
      ]);
      expect(h.outbox()[0].notification.title).toBe('2 convocations');
      expect(actionsOf('p1')).toBeUndefined();
    });

    it.each(['changed', 'withdrawn', 'cancelled'] as const)(
      '%s : sans boutons',
      async (notice) => {
        person('p1');
        await sendAttendanceNotifications(h.env, [
          { notice, event: REF, inviteeIds: ['p1'] },
        ]);
        expect(ids()).toEqual(['p1']);
        expect(actionsOf('p1')).toBeUndefined();
      },
    );

    it('30 destinataires à boutons, dont des parents : instructions en nombre constant', async () => {
      const invitees = Array.from({ length: 30 }, (_, i) => `p${i}`);
      invitees.forEach((id, i) => {
        if (i % 2 === 0) {
          person(id);
        } else {
          person(id, { email: null });
          person(`parent-${id}`);
          h.seed.link(id, `parent-${id}`);
        }
      });
      const prepared: string[] = [];
      const db = h.env.DB;
      const original = db.prepare.bind(db);
      const spy = vi.spyOn(db, 'prepare').mockImplementation(((sql: string) => {
        prepared.push(sql);
        return original(sql);
      }) as never);
      await sendAttendanceNotifications(h.env, [
        { notice: 'invitation', event: REF, inviteeIds: invitees },
      ]);
      spy.mockRestore();
      expect(prepared.length).toBeLessThanOrEqual(5);
      expect(h.outbox()).toHaveLength(30);
      expect(
        h.outbox().every((o) => o.notification.actions?.length === 2),
      ).toBe(true);
    });

    it('payload d’un seul invité avec ids UUID : moins de 2 500 octets', async () => {
      const userId = crypto.randomUUID();
      person(userId);
      const event = { ...REF, id: crypto.randomUUID() };
      await sendAttendanceNotifications(h.env, [
        { notice: 'invitation', event, inviteeIds: [userId] },
      ]);
      const { notification } = h.outbox()[0];
      expect(notification.actions).toHaveLength(2);
      expect(
        new TextEncoder().encode(JSON.stringify(notification)).length,
      ).toBeLessThan(2500);
    });
  });

  it('un dépôt en échec ne rejette pas', async () => {
    person('p1');
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(h.env.DB, 'prepare').mockImplementation(() => {
      throw new Error(`boom p1 ${REF.id}`);
    });
    await expect(
      sendAttendanceNotifications(h.env, [
        { notice: 'invitation', event: REF, inviteeIds: ['p1'] },
      ]),
    ).resolves.toBeUndefined();
    expect(err).toHaveBeenCalled();
    const logged = JSON.stringify(
      err.mock.calls.map((c) =>
        c.map((a) => (a instanceof Error ? a.message : a)),
      ),
    );
    expect(logged).not.toContain('p1');
    expect(logged).not.toContain(REF.id);
    err.mockRestore();
  });

  it('enqueuePersonalDeliveries : une ligne par abonnement du destinataire', async () => {
    person('p1');
    person('p2');
    const n = await enqueuePersonalDeliveries(
      h.env.DB,
      [
        {
          userId: 'p1',
          notification: attendanceNotification('cancelled', REF),
        },
        { userId: 'p2', notification: attendanceNotification('reminder', REF) },
        {
          userId: 'ghost',
          notification: attendanceNotification('reminder', REF),
        },
      ],
      new Date('2026-09-20T10:00:00.000Z'),
    );
    expect(n).toBe(2);
    expect(h.outbox().map((o) => o.notification.type)).toEqual([
      'evenement-annule',
      'relance-convocation',
    ]);
    expect(await enqueuePersonalDeliveries(h.env.DB, [], new Date())).toBe(0);
  });

  describe('désistement', () => {
    beforeEach(() => {
      person('c1', { roles: ['coach'], coached: ['t1'] });
      person('c2', { roles: ['coach'], coached: ['t1'] });
      person('other', { roles: ['coach'], coached: ['t2'] });
      person('p1');
    });
    it('notifie tous les coachs de l’équipe, pas ceux d’une autre', async () => {
      await notifyWithdrawal(h.env, REF);
      expect(ids().sort()).toEqual(['c1', 'c2']);
      expect(h.outbox()[0].notification).toEqual(withdrawalNotification(REF));
      expect(drainOutbox).toHaveBeenCalledTimes(1);
    });
    it('seul coach de l’équipe : il reçoit l’avis, même de son propre désistement', async () => {
      await notifyWithdrawal(h.env, { ...REF, teamId: 't2' });
      expect(ids()).toEqual(['other']);
    });
    it('deux désistements du même évènement en moins de 10 minutes : une notification', async () => {
      expect(WITHDRAWAL_MIN_INTERVAL_MS).toBe(600_000);
      await notifyWithdrawal(h.env, REF);
      await notifyWithdrawal(h.env, REF);
      expect(ids().sort()).toEqual(['c1', 'c2']);
      await notifyWithdrawal(h.env, { ...REF, id: 'e2' });
      expect(h.outbox()).toHaveLength(4);
    });
    it('ne rejette pas en cas d’échec', async () => {
      const err = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      vi.spyOn(h.env.DB, 'prepare').mockImplementation(() => {
        throw new Error('boom');
      });
      await expect(notifyWithdrawal(h.env, REF)).resolves.toBeUndefined();
      err.mockRestore();
    });
  });
});
