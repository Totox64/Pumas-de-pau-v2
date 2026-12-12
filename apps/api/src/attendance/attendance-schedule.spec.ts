import { clubNow } from '@pumas/shared-contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../bindings';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import {
  ATTENDANCE_PASS_BATCH,
  claimLaunches,
  claimReminders,
  freezeEvents,
  runAttendancePass,
  setReminders,
} from './attendance-schedule';

vi.mock('../push/send', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../push/send')>()),
  drainOutbox: vi.fn(async () => undefined),
}));

/** 14:00 at the club (CET, UTC+1). */
const NOW = new Date('2026-11-21T13:00:00Z');
const NOW_LOCAL = '2026-11-21T14:00';

interface EventRow {
  launched_at: string | null;
  reminder_at: string | null;
  reminder_sent_at: string | null;
  invitees_frozen_at: string | null;
}

describe('passe planifiée des présences', () => {
  let h: SqliteHarness;
  const pass = () => runAttendancePass(h.env, { now: NOW });
  const row = (id: string) =>
    h.db
      .prepare(
        'SELECT launched_at, reminder_at, reminder_sent_at, invitees_frozen_at FROM events WHERE id = ?',
      )
      .get(id) as unknown as EventRow;
  const invitees = (eventId: string) =>
    h.db
      .prepare(
        'SELECT user_id, status FROM event_invitees WHERE event_id = ? ORDER BY user_id',
      )
      .all(eventId)
      .map((r) => ({ userId: r['user_id'], status: r['status'] }));
  const recipients = () =>
    h
      .outbox()
      .map((o) => o.userId)
      .sort();
  const player = (id: string, played: string[] = ['t1']) => {
    h.seed.account({ id, roles: ['joueur'], played });
    h.seed.subscription(id);
  };

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    player('p1');
    player('p2');
  });

  it('l’horloge de la passe est 14:00 au club', () => {
    expect(clubNow(NOW)).toBe(NOW_LOCAL);
    expect(ATTENDANCE_PASS_BATCH).toBe(50);
  });

  it('un évènement à plus de N jours ne notifie personne', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-28T14:01' });

    await pass();

    expect(row('e1').launched_at).toBeNull();
    expect(h.outbox()).toEqual([]);
  });

  it('à l’échéance, les invités sont convoqués et la relance est programmée à mi-intervalle', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-28T14:00' });

    await pass();

    expect(row('e1')).toMatchObject({
      launched_at: '2026-11-21T14:00',
      reminder_at: '2026-11-25T02:00',
      reminder_sent_at: null,
    });
    expect(recipients()).toEqual(['p1', 'p2']);
    expect(h.outbox()[0].notification).toMatchObject({
      type: 'convocation',
      title: 'Convocation',
    });
  });

  it('un délai de 0 jour lance aussitôt l’invitation, relance à mi-intervalle', async () => {
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      startsAt: '2026-11-28T14:00',
      leadDays: 0,
    });

    await pass();

    expect(row('e1')).toMatchObject({
      launched_at: NOW_LOCAL,
      reminder_at: '2026-11-25T02:00',
    });
    expect(recipients()).toEqual(['p1', 'p2']);
  });

  it('un délai de 0 jour ne lance pas un évènement commencé', async () => {
    h.seed.event({
      id: 'past',
      teamId: 't1',
      startsAt: '2026-11-21T13:00',
      leadDays: 0,
    });

    await pass();

    expect(row('past').launched_at).toBeNull();
  });

  it('un lancement à moins de 24 h du début ne programme pas de relance', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-22T10:00' });

    await pass();

    expect(row('e1').launched_at).toBe(NOW_LOCAL);
    expect(row('e1').reminder_at).toBeNull();
  });

  it('une deuxième passe ne convoque personne de nouveau', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-28T14:00' });
    await pass();
    const before = h.outbox();

    await pass();

    expect(h.outbox()).toEqual(before);
  });

  it('deux passes concurrentes : une seule convocation par destinataire', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-28T14:00' });

    await Promise.all([pass(), pass()]);

    expect(recipients()).toEqual(['p1', 'p2']);
  });

  it('la relance ne part qu’aux sans réponse, une seule fois', async () => {
    player('p3');
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      startsAt: '2026-11-25T14:00',
      launchedAt: '2026-11-18T14:00',
      reminderAt: '2026-11-21T14:00',
    });
    h.seed.invitee('e1', 'p1', 'present');
    h.seed.invitee('e1', 'p2', 'absent', true);

    await pass();

    expect(row('e1').reminder_sent_at).toBe(NOW_LOCAL);
    expect(h.outbox()).toEqual([
      {
        userId: 'p3',
        notification: expect.objectContaining({
          type: 'relance-convocation',
          title: 'Relance',
        }),
      },
    ]);

    await pass();

    expect(h.outbox()).toHaveLength(1);
  });

  it('un évènement commencé sans lancement n’est jamais lancé et se fige', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-21T10:00' });

    await pass();

    expect(row('e1').launched_at).toBeNull();
    expect(row('e1').invitees_frozen_at).toBe(NOW_LOCAL);
    expect(invitees('e1')).toEqual([
      { userId: 'p1', status: null },
      { userId: 'p2', status: null },
    ]);
    expect(h.outbox()).toEqual([]);

    await pass();

    expect(row('e1').launched_at).toBeNull();
    expect(h.outbox()).toEqual([]);
  });

  it('le gel écrit la liste vivante et garde les états', async () => {
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      startsAt: '2026-11-21T13:00',
      launchedAt: '2026-11-14T13:00',
    });
    h.seed.invitee('e1', 'p1', 'present');

    await pass();

    expect(invitees('e1')).toEqual([
      { userId: 'p1', status: 'present' },
      { userId: 'p2', status: null },
    ]);
    expect(row('e1').invitees_frozen_at).toBe(NOW_LOCAL);
  });

  it('le gel d’une sélection ne garde que les sélectionnés encore joueurs', async () => {
    player('gone', []);
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      startsAt: '2026-11-21T13:00',
      mode: 'selection',
    });
    h.seed.invitee('e1', 'p1', 'absent');
    h.seed.invitee('e1', 'gone', 'present');

    await pass();

    expect(invitees('e1')).toEqual([{ userId: 'p1', status: 'absent' }]);
    expect(row('e1').invitees_frozen_at).toBe(NOW_LOCAL);
  });

  it('un compte qui a perdu le rôle joueur sort de la liste au gel', async () => {
    h.db.prepare("DELETE FROM user_roles WHERE user_id = 'p2'").run();
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-21T13:00' });
    h.seed.invitee('e1', 'p2', 'present');

    await pass();

    expect(invitees('e1')).toEqual([{ userId: 'p1', status: null }]);
  });

  it('une liste déjà figée ne bouge plus', async () => {
    player('late');
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      startsAt: '2026-11-20T13:00',
      frozenAt: '2026-11-20T13:00',
    });
    h.seed.invitee('e1', 'p1', 'present');

    await pass();

    expect(invitees('e1')).toEqual([{ userId: 'p1', status: 'present' }]);
    expect(row('e1').invitees_frozen_at).toBe('2026-11-20T13:00');
  });

  it('une relance échue sur un évènement commencé est soldée sans notification', async () => {
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      startsAt: '2026-11-21T13:00',
      launchedAt: '2026-11-14T13:00',
      reminderAt: '2026-11-17T13:00',
    });

    await pass();

    expect(row('e1').reminder_sent_at).toBe(NOW_LOCAL);
    expect(h.outbox()).toEqual([]);
  });

  it('une série de 8 séances échues donne une notification par joueur', async () => {
    // 21 at 18:00 (not started), then 22 to 28 at 14:00: all due at 14:00.
    for (let day = 21; day <= 28; day++) {
      h.seed.event({
        id: `s${day}`,
        teamId: 't1',
        startsAt: `2026-11-${day}T${day === 21 ? '18' : '14'}:00`,
      });
    }

    await pass();

    expect(recipients()).toEqual(['p1', 'p2']);
    expect(h.outbox()[0].notification).toMatchObject({
      type: 'convocations-groupees',
      title: '8 convocations',
    });
  });

  it('la passe borne son lot', async () => {
    for (let i = 0; i < 60; i++) {
      h.seed.event({
        id: `e${String(i).padStart(2, '0')}`,
        teamId: 't1',
        startsAt: '2026-11-25T14:00',
      });
    }
    const launched = () =>
      (
        h.db
          .prepare(
            'SELECT COUNT(*) AS n FROM events WHERE launched_at IS NOT NULL',
          )
          .get() as { n: number }
      ).n;

    await pass();
    expect(launched()).toBe(50);

    await pass();
    expect(launched()).toBe(60);
  });

  it('une passe à vide tient en trois lectures', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-12-25T14:00' });
    const prepare = vi.spyOn(h.env.DB, 'prepare');
    const batch = vi.spyOn(h.env.DB, 'batch');

    await pass();

    expect(prepare.mock.calls.length).toBeLessThanOrEqual(3);
    expect(batch).not.toHaveBeenCalled();
  });

  it('la passe ne rejette jamais et journalise son échec', async () => {
    const env = {
      ...h.env,
      DB: {
        prepare: () => {
          throw new Error('D1 down: event e1, user p1');
        },
      },
    } as unknown as Bindings;

    await expect(runAttendancePass(env, { now: NOW })).resolves.toBeUndefined();
    // Error class only: a raw cause may quote ids (RGPD).
    expect(vi.mocked(console.error).mock.calls).toEqual([
      ['passe-presences: gel en échec', 'Error'],
      ['passe-presences: échec', 'Error'],
    ]);
  });

  it('une écriture des relances en échec n’empêche pas les convocations', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-28T14:00' });
    const prepare = h.env.DB.prepare.bind(h.env.DB);
    vi.spyOn(h.env.DB, 'prepare').mockImplementation((sql: string) => {
      if (sql.includes('SET reminder_at')) throw new Error('D1 down: e1');
      return prepare(sql);
    });

    await pass();

    expect(console.error).toHaveBeenCalledWith(
      'passe-presences: relances non programmées',
      'Error',
    );

    expect(row('e1')).toMatchObject({
      launched_at: NOW_LOCAL,
      reminder_at: null,
    });
    expect(recipients()).toEqual(['p1', 'p2']);
  });

  it('la passe convoque un match dans trois mois enregistré « tout de suite »', async () => {
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      type: 'match',
      startsAt: '2027-02-20T14:00',
      leadDays: 0,
    });

    await pass();

    expect(recipients()).toContain('p1');
    expect(row('e1').launched_at).toBe(NOW_LOCAL);
  });

  it('celui qui déclenche la passe n’est pas convoqué à l’évènement qu’il a écrit, mais l’est aux autres', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-28T14:00' });
    h.seed.event({ id: 'e2', teamId: 't1', startsAt: '2026-11-28T13:00' });

    await runAttendancePass(h.env, {
      now: NOW,
      actor: { id: 'p1', eventIds: new Set(['e1']) },
    });

    const byUser = new Map(
      h.outbox().map((o) => [o.userId, o.notification] as const),
    );
    expect([...byUser.keys()].sort()).toEqual(['p1', 'p2']);
    expect(byUser.get('p1')).toMatchObject({
      title: 'Convocation',
      url: expect.stringContaining('e2'),
    });
    expect(byUser.get('p2')?.title).toBe('2 convocations');
  });
});

describe('briques de la passe', () => {
  let h: SqliteHarness;

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.account({ id: 'p1', roles: ['joueur'], played: ['t1'] });
  });

  it('freezeEvents fige un évènement à venir quelle que soit sa date', async () => {
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2027-01-10T14:00' });

    await freezeEvents(h.env.DB, ['e1'], NOW_LOCAL);

    expect(
      h.db
        .prepare('SELECT invitees_frozen_at AS at FROM events WHERE id = ?')
        .get('e1'),
    ).toEqual({ at: NOW_LOCAL });
    expect(h.db.prepare('SELECT user_id FROM event_invitees').all()).toEqual([
      { user_id: 'p1' },
    ]);
  });

  it('claimLaunches renvoie les évènements réclamés une seule fois', async () => {
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      type: 'match',
      startsAt: '2026-11-28T14:00',
    });

    expect(await claimLaunches(h.env.DB, NOW_LOCAL)).toEqual([
      {
        id: 'e1',
        teamId: 't1',
        type: 'match',
        startsAt: '2026-11-28T14:00',
      },
    ]);
    expect(await claimLaunches(h.env.DB, NOW_LOCAL)).toEqual([]);
  });

  it('claimLaunches lance un évènement à plus de 30 jours dont l’échéance est atteinte', async () => {
    h.seed.event({
      id: 'far',
      teamId: 't1',
      startsAt: '2027-03-01T14:00',
      leadDays: 120,
    });

    const claimed = await claimLaunches(h.env.DB, NOW_LOCAL);

    expect(claimed.map((e) => e.id)).toEqual(['far']);
  });

  it('claimLaunches lance aussitôt un évènement lointain à délai 0', async () => {
    h.seed.event({
      id: 'now',
      teamId: 't1',
      startsAt: '2027-06-01T10:00',
      leadDays: 0,
    });

    const claimed = await claimLaunches(h.env.DB, NOW_LOCAL);

    expect(claimed.map((e) => e.id)).toEqual(['now']);
  });

  it('claimLaunches ne lance ni une échéance future, ni un évènement commencé, ni un évènement figé', async () => {
    h.seed.event({
      id: 'later',
      teamId: 't1',
      startsAt: '2027-03-01T14:00',
      leadDays: 7,
    });
    h.seed.event({
      id: 'started',
      teamId: 't1',
      startsAt: '2026-11-20T10:00',
      leadDays: 0,
    });
    h.seed.event({
      id: 'frozen',
      teamId: 't1',
      startsAt: '2027-01-10T10:00',
      leadDays: 0,
    });
    h.db
      .prepare(
        "UPDATE events SET invitees_frozen_at = '2026-11-20T09:00' WHERE id = 'frozen'",
      )
      .run();

    expect(await claimLaunches(h.env.DB, NOW_LOCAL)).toEqual([]);
  });

  it('claimLaunches lit les évènements non lancés par deux plages d’index', async () => {
    const prepare = vi.spyOn(h.env.DB, 'prepare');
    await claimLaunches(h.env.DB, NOW_LOCAL);
    const claim = String(
      prepare.mock.calls.find(([sql]) => sql.includes('SET launched_at'))?.[0],
    );

    const plan = h.db
      .prepare(`EXPLAIN QUERY PLAN ${claim}`)
      .all('x', 'a', 'b', 'c', 1)
      .map((r) => String(r['detail']))
      .join('\n');

    expect(plan).toMatch(/idx_events_launch_due \(invite_at<\?\)/);
    expect(plan).toMatch(/idx_events_launch_now \(starts_at>\?\)/);
  });

  it('claimLaunches renvoie les évènements lancés même si l’écriture des relances échoue', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    h.seed.event({ id: 'e1', teamId: 't1', startsAt: '2026-11-28T14:00' });
    const prepare = h.env.DB.prepare.bind(h.env.DB);
    vi.spyOn(h.env.DB, 'prepare').mockImplementation((sql: string) => {
      if (sql.includes('SET reminder_at')) throw new Error('D1 down');
      return prepare(sql);
    });

    const claimed = await claimLaunches(h.env.DB, NOW_LOCAL);

    expect(claimed.map((e) => e.id)).toEqual(['e1']);
    expect(
      h.db
        .prepare(
          'SELECT launched_at AS launched, reminder_at AS reminder FROM events',
        )
        .get(),
    ).toEqual({ launched: NOW_LOCAL, reminder: null });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('claimReminders solde les relances échues et ne renvoie que les évènements à venir', async () => {
    h.seed.event({
      id: 'past',
      teamId: 't1',
      startsAt: '2026-11-21T12:00',
      launchedAt: '2026-11-14T12:00',
      reminderAt: '2026-11-17T12:00',
    });
    h.seed.event({
      id: 'next',
      teamId: 't1',
      startsAt: '2026-11-23T12:00',
      launchedAt: '2026-11-19T12:00',
      reminderAt: '2026-11-21T12:00',
    });

    const due = await claimReminders(h.env.DB, NOW_LOCAL);

    expect(due.map((e) => e.id)).toEqual(['next']);
    expect(
      h.db
        .prepare('SELECT id, reminder_sent_at AS sent FROM events ORDER BY id')
        .all(),
    ).toEqual([
      { id: 'next', sent: NOW_LOCAL },
      { id: 'past', sent: NOW_LOCAL },
    ]);
  });

  it('setReminders écrit chaque relance en une instruction', async () => {
    h.seed.event({ id: 'a', teamId: 't1', startsAt: '2026-12-10T14:00' });
    h.seed.event({
      id: 'b',
      teamId: 't1',
      startsAt: '2026-12-11T14:00',
      reminderAt: '2026-12-01T14:00',
    });
    h.seed.event({
      id: 'c',
      teamId: 't1',
      startsAt: '2026-12-12T14:00',
      reminderAt: '2026-12-02T14:00',
    });
    const prepare = vi.spyOn(h.env.DB, 'prepare');

    await setReminders(h.env.DB, [
      { id: 'a', reminderAt: '2026-12-05T14:00' },
      { id: 'b', reminderAt: null },
    ]);

    expect(prepare).toHaveBeenCalledTimes(1);
    expect(
      h.db
        .prepare('SELECT id, reminder_at AS at FROM events ORDER BY id')
        .all(),
    ).toEqual([
      { id: 'a', at: '2026-12-05T14:00' },
      { id: 'b', at: null },
      { id: 'c', at: '2026-12-02T14:00' },
    ]);
  });
});
