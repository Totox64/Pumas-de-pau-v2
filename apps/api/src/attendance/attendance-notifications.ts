import { eventsUrl } from '@pumas/shared-contracts';
import type { EventType } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { formatMatchStart } from '../evenements/match-open-notification';
import { presenceAnswerActions } from '../push/answer-actions';
import { answerKey } from '../push/answer-token';
import { enqueueDeliveries, enqueuePersonalDeliveries } from '../push/outbox';
import { reserveKvSlot } from '../push/kv-window';
import { TeamRepository } from '../referentiel/teams';
import { drainOutbox, type PushNotification } from '../push/send';
import { AttendanceRepository, type DueEvent } from './attendance-repository';
import type { InviteeRecord } from './invitees';

/**
 * Push emitters of the attendance feature (DF-008, DT-043). Content rule:
 * never a person's name nor the free title of an event; only type, team name
 * and date. One notification per recipient per send (a recipient with several
 * notices gets one grouped notification). Nothing here ever rejects, and logs
 * never carry an identifier.
 */

export type AttendanceNotice =
  'invitation' | 'reminder' | 'changed' | 'withdrawn' | 'cancelled';

export interface EventRef {
  readonly id: string;
  /** `null` for an « Autre » event. */
  readonly teamId: string | null;
  readonly type: EventType;
  /** Every team of the event, joined; empty when it has none. */
  readonly teamName: string;
  readonly startsAt: string;
}

export interface AttendanceDelivery {
  readonly notice: AttendanceNotice;
  readonly event: EventRef;
  readonly inviteeIds: readonly string[];
}

/** Error class only, for the logs: a raw cause may quote account or event ids (RGPD). */
export const errorKind = (cause: unknown): string =>
  cause instanceof Error ? cause.name : typeof cause;

/** Window between two withdrawal notifications about the same event. */
export const WITHDRAWAL_MIN_INTERVAL_MS = 10 * 60 * 1000;

/**
 * Most relevant first, when one recipient gets several notices about ONE
 * event (a parent whose children enter, stay or leave): cancelled beats
 * everything, then what asks for an answer, then the change, then the
 * withdrawal (another child may still be invited).
 */
const NOTICE_PRIORITY: readonly AttendanceNotice[] = [
  'cancelled',
  'invitation',
  'reminder',
  'changed',
  'withdrawn',
];

const TYPE_WORDS: Record<EventType, { one: string; many: string }> = {
  match: { one: 'Match', many: 'Matchs' },
  entrainement: { one: 'Entraînement', many: 'Entraînements' },
  autre: { one: 'Évènement', many: 'Évènements' },
};

/** A word, followed by the teams when there are some. */
const withTeams = (word: string, teamName: string): string =>
  teamName === '' ? word : `${word} ${teamName}`;

const labelOf = (event: EventRef): string =>
  withTeams(TYPE_WORDS[event.type].one, event.teamName);

const subjectOf = (events: readonly EventRef[]): string => {
  const first = events[0];
  const same = events.every(
    (e) =>
      e.type === first.type &&
      e.teamId === first.teamId &&
      e.teamName === first.teamName,
  );
  if (!same) return 'Plusieurs évènements';
  return withTeams(TYPE_WORDS[first.type].many, first.teamName);
};

const eventUrl = (event: EventRef): string => eventsUrl({ eventId: event.id });

export function attendanceNotification(
  notice: AttendanceNotice,
  event: EventRef,
): PushNotification {
  const label = labelOf(event);
  const date = formatMatchStart(event.startsAt);
  switch (notice) {
    case 'invitation':
      return {
        type: 'convocation',
        title: 'Convocation',
        body: `${label} · ${date} — répondez présent ou absent.`,
        url: eventUrl(event),
      };
    case 'reminder':
      return {
        type: 'relance-convocation',
        title: 'Relance',
        body: `${label} · ${date} — vous n’avez pas encore répondu.`,
        url: eventUrl(event),
      };
    case 'changed':
      return {
        type: 'evenement-modifie',
        title: 'Évènement modifié',
        body: `${label} · désormais ${date} — vérifiez votre réponse.`,
        url: eventUrl(event),
      };
    case 'withdrawn':
      return {
        type: 'convocation-retiree',
        title: 'Convocation retirée',
        body: `${label} · ${date} — vous n’êtes plus convoqué.`,
        url: '/evenements',
      };
    case 'cancelled':
      return {
        type: 'evenement-annule',
        title: 'Évènement annulé',
        body: `${label} · ${date} — il n’aura pas lieu.`,
        url: '/evenements',
      };
  }
}

export function withdrawalNotification(event: EventRef): PushNotification {
  return {
    type: 'desistement',
    title: 'Désistement',
    body: `${labelOf(event)} · ${formatMatchStart(event.startsAt)} — un invité ne viendra plus.`,
    url: eventUrl(event),
  };
}

/** One notification for several notices; a single notice keeps its own text.
 * Mixed families fall back to the « modified » wording (vérifiez vos réponses). */
export function groupedAttendanceNotification(
  items: readonly { notice: AttendanceNotice; event: EventRef }[],
): PushNotification {
  if (items.length === 1) {
    return attendanceNotification(items[0].notice, items[0].event);
  }
  const n = items.length;
  const subject = subjectOf(items.map((i) => i.event));
  const notices = items.map((i) => i.notice);
  const only = (...allowed: AttendanceNotice[]): boolean =>
    notices.every((x) => allowed.includes(x));
  if (only('invitation', 'reminder')) {
    return {
      type: 'convocations-groupees',
      title: only('invitation')
        ? `${n} convocations`
        : `${n} réponses attendues`,
      body: `${subject} — répondez présent ou absent pour chacun.`,
      url: eventsUrl({ toAnswer: true }),
    };
  }
  if (only('withdrawn', 'cancelled')) {
    return {
      type: 'evenements-annules',
      title: `${n} évènements annulés`,
      body: `${subject} — vous n’y êtes plus attendu.`,
      url: '/evenements',
    };
  }
  return {
    type: 'evenements-modifies',
    title: `${n} évènements modifiés`,
    body: `${subject} — vérifiez vos réponses.`,
    url: '/evenements',
  };
}

const byTeamName = new Intl.Collator('fr', { numeric: true });

/** The joined team names of « Autre » events (one query; none for no id). */
async function otherTeamNames(
  db: D1Database,
  eventIds: readonly string[],
): Promise<Map<string, string>> {
  if (eventIds.length === 0) return new Map();
  const { results } = await db
    .prepare(
      'SELECT et.event_id, t.name FROM event_teams et JOIN teams t ON t.id = et.team_id WHERE et.event_id IN (SELECT value FROM json_each(?))',
    )
    .bind(JSON.stringify(eventIds))
    .all<{ event_id: string; name: string }>();
  return new Map(
    eventIds.map((id) => [
      id,
      results
        .filter((r) => r.event_id === id)
        .map((r) => r.name)
        .sort(byTeamName.compare)
        .join(', '),
    ]),
  );
}

/** Team names of due events (one query, two with « Autre » events). */
export async function eventRefs(
  db: D1Database,
  events: readonly DueEvent[],
): Promise<EventRef[]> {
  if (events.length === 0) return [];
  const [names, otherNames] = await Promise.all([
    new TeamRepository(db).namesByIds(
      events.flatMap((e) => (e.teamId === null ? [] : [e.teamId])),
    ),
    otherTeamNames(
      db,
      events.filter((e) => e.teamId === null).map((e) => e.id),
    ),
  ]);
  return events.map((e) => ({
    id: e.id,
    teamId: e.teamId,
    type: e.type,
    teamName:
      (e.teamId === null ? otherNames.get(e.id) : names.get(e.teamId)) ?? '',
    startsAt: e.startsAt,
  }));
}

/** Notices that ask for an answer: the only ones that may carry buttons. */
const ASKS_ANSWER: ReadonlySet<AttendanceNotice> = new Set([
  'invitation',
  'reminder',
]);

/**
 * Invitees the recipient answers for on one event: themself when they have
 * access, or each child without access linked to them, among all the invitees
 * of the event. The invitees named by the notice (`notified`) are always
 * counted: they were routed to this recipient.
 */
export function answerableInvitees(
  recipientId: string,
  invitees: readonly { userId: string; hasAccess: boolean }[],
  parentsOf: ReadonlyMap<string, readonly string[]>,
  notified: Iterable<string>,
): Set<string> {
  const answerable = new Set(notified);
  for (const { userId, hasAccess } of invitees) {
    const answers = hasAccess
      ? userId === recipientId
      : (parentsOf.get(userId) ?? []).includes(recipientId);
    if (answers) answerable.add(userId);
  }
  return answerable;
}

interface RecipientItem {
  notice: AttendanceNotice;
  event: EventRef;
  /** Invitees notified to the recipient by a notice asking for an answer. */
  readonly asked: Set<string>;
}

type PersonalDelivery = { userId: string; notification: PushNotification };

/**
 * The notification of each recipient, with Présent / Absent buttons signed
 * for them when it concerns one event, asks for an answer, and they answer
 * for a single invitee of that event (`answerableInvitees`). One read of the
 * session generations at most. A failure here only drops the buttons: the
 * notifications still leave, without actions.
 */
async function withAnswerButtons(
  env: Bindings,
  perRecipient: ReadonlyMap<string, ReadonlyMap<string, RecipientItem>>,
  listed: ReadonlyMap<string, readonly InviteeRecord[]>,
  parents: ReadonlyMap<string, readonly string[]>,
): Promise<PersonalDelivery[]> {
  const plain = [...perRecipient].map(([userId, items]) => ({
    userId,
    notification: groupedAttendanceNotification([...items.values()]),
  }));
  try {
    // Recipient -> the event and the single invitee their buttons answer for.
    const answerFor = new Map<string, { event: EventRef; inviteeId: string }>();
    for (const [recipientId, items] of perRecipient) {
      if (items.size !== 1) continue;
      const [{ notice, event, asked }] = items.values();
      if (!ASKS_ANSWER.has(notice)) continue;
      const answerable = answerableInvitees(
        recipientId,
        listed.get(event.id) ?? [],
        parents,
        asked,
      );
      if (answerable.size === 1) {
        answerFor.set(recipientId, { event, inviteeId: [...answerable][0] });
      }
    }
    if (answerFor.size === 0) return plain;
    const [{ results }, key] = await Promise.all([
      env.DB.prepare(
        `SELECT id, session_generation FROM users
         WHERE id IN (SELECT value FROM json_each(?))`,
      )
        .bind(JSON.stringify([...answerFor.keys()]))
        .all<{ id: string; session_generation: number }>(),
      answerKey(env.SESSION_SECRET),
    ]);
    const generations = new Map(
      results.map((r) => [r.id, r.session_generation]),
    );
    return await Promise.all(
      plain.map(async (delivery) => {
        const target = answerFor.get(delivery.userId);
        const generation = generations.get(delivery.userId);
        if (target === undefined || generation === undefined) return delivery;
        const actions = await presenceAnswerActions(key, {
          eventId: target.event.id,
          startsAt: target.event.startsAt,
          recipientId: delivery.userId,
          generation,
          inviteeId: target.inviteeId,
        });
        return {
          ...delivery,
          notification: { ...delivery.notification, actions },
        };
      }),
    );
  } catch (cause) {
    console.error(
      'push-presences: boutons de réponse en échec, envoi sans boutons',
      errorKind(cause),
    );
    return plain;
  }
}

/**
 * Invitees without access are replaced by each of their parents (effective
 * link); one notification per recipient, where an event counts once (its most
 * relevant notice, `NOTICE_PRIORITY`); the actor gets none, even as a
 * parent: about every delivery, or only about `actorEventIds` when given (the
 * events their own gesture wrote). A notification about one event asking for
 * an answer carries Présent / Absent buttons when the recipient answers for a
 * single invitee of that event. Five statements at most whatever the number
 * of recipients (accounts and invitee lists, parents, session generations,
 * one INSERT), then one drain when `drain`.
 */
export async function sendAttendanceNotifications(
  env: Bindings,
  deliveries: readonly AttendanceDelivery[],
  options: {
    actorId?: string;
    actorEventIds?: ReadonlySet<string>;
    drain?: boolean;
  } = {},
): Promise<void> {
  try {
    const inviteeIds = [...new Set(deliveries.flatMap((d) => d.inviteeIds))];
    if (inviteeIds.length === 0) return;
    const askedEventIds = [
      ...new Set(
        deliveries
          .filter((d) => ASKS_ANSWER.has(d.notice))
          .map((d) => d.event.id),
      ),
    ];
    const [{ results: accounts }, listed] = await Promise.all([
      env.DB.prepare(
        `SELECT id, email IS NOT NULL AS has_access FROM users
         WHERE id IN (SELECT value FROM json_each(?))`,
      )
        .bind(JSON.stringify(inviteeIds))
        .all<{ id: string; has_access: number }>(),
      new AttendanceRepository(env.DB).listInvitees(askedEventIds),
    ]);
    const hasAccess = new Map(accounts.map((a) => [a.id, a.has_access === 1]));
    const withoutAccess = new Set(
      inviteeIds.filter((id) => hasAccess.get(id) === false),
    );
    for (const invitees of listed.values()) {
      for (const i of invitees) if (!i.hasAccess) withoutAccess.add(i.userId);
    }
    const parents = new Map<string, string[]>();
    if (withoutAccess.size > 0) {
      const { results } = await env.DB.prepare(
        `SELECT user_id, parent_id FROM user_parents
         WHERE user_id IN (SELECT value FROM json_each(?))`,
      )
        .bind(JSON.stringify([...withoutAccess]))
        .all<{ user_id: string; parent_id: string }>();
      for (const r of results) {
        parents.set(r.user_id, [
          ...(parents.get(r.user_id) ?? []),
          r.parent_id,
        ]);
      }
    }

    // A parent only reaches the events of a child who plays: the child invited
    // by role alone to an « Autre » event tells their parents nothing.
    const fromOther = deliveries.some((d) => d.event.type === 'autre');
    const players = new Set<string>();
    if (fromOther && withoutAccess.size > 0) {
      const { results } = await env.DB.prepare(
        `SELECT user_id FROM user_roles
         WHERE role = 'joueur' AND user_id IN (SELECT value FROM json_each(?))`,
      )
        .bind(JSON.stringify([...withoutAccess]))
        .all<{ user_id: string }>();
      for (const r of results) players.add(r.user_id);
    }

    const perRecipient = new Map<string, Map<string, RecipientItem>>();
    for (const { notice, event, inviteeIds: ids } of deliveries) {
      const actorId =
        options.actorEventIds === undefined ||
        options.actorEventIds.has(event.id)
          ? options.actorId
          : undefined;
      for (const id of ids) {
        const targets =
          hasAccess.get(id) === true
            ? [id]
            : hasAccess.get(id) === false &&
                (event.type !== 'autre' || players.has(id))
              ? (parents.get(id) ?? [])
              : [];
        for (const target of targets) {
          if (target === actorId) continue;
          // An event counts once per recipient: its most relevant notice.
          const items = perRecipient.get(target) ?? new Map();
          const kept = items.get(event.id) ?? {
            notice,
            event,
            asked: new Set<string>(),
          };
          if (
            NOTICE_PRIORITY.indexOf(notice) <
            NOTICE_PRIORITY.indexOf(kept.notice)
          ) {
            kept.notice = notice;
            kept.event = event;
          }
          if (ASKS_ANSWER.has(notice)) kept.asked.add(id);
          items.set(event.id, kept);
          perRecipient.set(target, items);
        }
      }
    }
    if (perRecipient.size === 0) return;

    const personal = await withAnswerButtons(
      env,
      perRecipient,
      listed,
      parents,
    );
    const enqueued = await enqueuePersonalDeliveries(
      env.DB,
      personal,
      new Date(),
    );
    if (enqueued > 0 && options.drain) await drainOutbox(env);
  } catch (cause) {
    console.error('push-presences: envoi en échec', errorKind(cause));
  }
}

/**
 * A guest turned absent: the coaches of the team (role coach and team among
 * their coached teams) are told, except the actor, at most once per event per
 * window (KV). Never rejects.
 */
export async function notifyWithdrawal(
  env: Bindings,
  event: EventRef,
  actorId: string,
): Promise<void> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT ut.user_id AS id FROM user_teams ut
       JOIN user_roles r ON r.user_id = ut.user_id AND r.role = 'coach'
       WHERE ut.team_id = ? AND ut.user_id <> ?`,
    )
      .bind(event.teamId, actorId)
      .all<{ id: string }>();
    if (results.length === 0) return;
    const allowed = await reserveKvSlot(
      env.CACHE,
      `push-desistement:${event.id}`,
      WITHDRAWAL_MIN_INTERVAL_MS,
      'push-desistement',
    );
    if (!allowed) return;
    const enqueued = await enqueueDeliveries(
      env.DB,
      results.map((r) => r.id),
      withdrawalNotification(event),
      new Date(),
    );
    if (enqueued > 0) await drainOutbox(env);
  } catch (cause) {
    console.error('push-desistement: envoi en échec', errorKind(cause));
  }
}

/** Coaches of the teams of an event a player plays in, the actor excepted. */
const COACHES_OF_PLAYER_IN_EVENT = `
SELECT ut.team_id, ut.user_id AS id FROM event_teams et
JOIN user_played_teams upt ON upt.team_id = et.team_id AND upt.user_id = ?2
JOIN user_teams ut ON ut.team_id = et.team_id
JOIN user_roles r ON r.user_id = ut.user_id AND r.role = 'coach'
WHERE et.event_id = ?1 AND ut.user_id <> ?3`;

const BOARD_MEMBERS =
  "SELECT 'bureau' AS team_id, user_id AS id FROM user_roles WHERE role = 'bureau-admin' AND user_id <> ?";

/**
 * A guest of an « Autre » event turned absent: a player is the business of the
 * coaches of their teams of the event, a guest by role alone that of the board.
 * One notification per recipient, the actor excepted; the window (KV) is per
 * event and per team, plus one for the board. Never rejects.
 */
export async function notifyOtherWithdrawal(
  env: Bindings,
  event: EventRef,
  actorId: string,
  guest: { readonly userId: string; readonly asPlayer?: boolean },
): Promise<void> {
  try {
    const statement = guest.asPlayer
      ? env.DB.prepare(COACHES_OF_PLAYER_IN_EVENT).bind(
          event.id,
          guest.userId,
          actorId,
        )
      : env.DB.prepare(BOARD_MEMBERS).bind(actorId);
    const { results } = await statement.all<{ team_id: string; id: string }>();
    const recipients = new Set<string>();
    for (const group of new Set(results.map((r) => r.team_id))) {
      const allowed = await reserveKvSlot(
        env.CACHE,
        `push-desistement:${event.id}:${group}`,
        WITHDRAWAL_MIN_INTERVAL_MS,
        'push-desistement',
      );
      if (!allowed) continue;
      for (const row of results)
        if (row.team_id === group) recipients.add(row.id);
    }
    if (recipients.size === 0) return;
    const enqueued = await enqueueDeliveries(
      env.DB,
      [...recipients],
      withdrawalNotification(event),
      new Date(),
    );
    if (enqueued > 0) await drainOutbox(env);
  } catch (cause) {
    console.error('push-desistement: envoi en échec', errorKind(cause));
  }
}
