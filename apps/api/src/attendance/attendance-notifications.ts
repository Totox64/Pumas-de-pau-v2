import { eventsUrl } from '@pumas/shared-contracts';
import type { EventType } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { formatMatchStart } from '../evenements/match-open-notification';
import { enqueueDeliveries, enqueuePersonalDeliveries } from '../push/outbox';
import { reserveKvSlot } from '../push/kv-window';
import { drainOutbox, type PushNotification } from '../push/send';
import type { DueEvent } from './attendance-repository';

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
  readonly teamId: string;
  readonly type: EventType;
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

const typeLabel = (type: EventType): string =>
  type === 'match' ? 'Match' : 'Entraînement';

const subjectOf = (events: readonly EventRef[]): string => {
  const first = events[0];
  const same = events.every(
    (e) => e.type === first.type && e.teamId === first.teamId,
  );
  if (!same) return 'Plusieurs évènements';
  return `${first.type === 'match' ? 'Matchs' : 'Entraînements'} ${first.teamName}`;
};

const presencesUrl = (event: EventRef): string =>
  eventsUrl({ eventId: event.id, tab: 'presences' });

export function attendanceNotification(
  notice: AttendanceNotice,
  event: EventRef,
): PushNotification {
  const label = `${typeLabel(event.type)} ${event.teamName}`;
  const date = formatMatchStart(event.startsAt);
  switch (notice) {
    case 'invitation':
      return {
        type: 'convocation',
        title: 'Convocation',
        body: `${label} · ${date} — répondez présent ou absent.`,
        url: presencesUrl(event),
      };
    case 'reminder':
      return {
        type: 'relance-convocation',
        title: 'Relance',
        body: `${label} · ${date} — vous n’avez pas encore répondu.`,
        url: presencesUrl(event),
      };
    case 'changed':
      return {
        type: 'evenement-modifie',
        title: 'Évènement modifié',
        body: `${label} · désormais ${date} — vérifiez votre réponse.`,
        url: presencesUrl(event),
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
    body: `${typeLabel(event.type)} ${event.teamName} · ${formatMatchStart(event.startsAt)} — un invité ne viendra plus.`,
    url: presencesUrl(event),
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

/** Team names of due events (one query). */
export async function eventRefs(
  db: D1Database,
  events: readonly DueEvent[],
): Promise<EventRef[]> {
  if (events.length === 0) return [];
  const teamIds = [...new Set(events.map((e) => e.teamId))];
  const { results } = await db
    .prepare(
      'SELECT id, name FROM teams WHERE id IN (SELECT value FROM json_each(?))',
    )
    .bind(JSON.stringify(teamIds))
    .all<{ id: string; name: string }>();
  const names = new Map(results.map((t) => [t.id, t.name]));
  return events.map((e) => ({
    id: e.id,
    teamId: e.teamId,
    type: e.type,
    teamName: names.get(e.teamId) ?? '',
    startsAt: e.startsAt,
  }));
}

/**
 * Invitees without access are replaced by each of their parents (effective
 * link); one notification per recipient, where an event counts once (its most
 * relevant notice, `NOTICE_PRIORITY`); the actor gets none, even as a
 * parent: about every delivery, or only about `actorEventIds` when given (the
 * events their own gesture wrote). Two reads at most, one INSERT, then one
 * drain when `drain`.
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
    const { results: accounts } = await env.DB.prepare(
      `SELECT id, email IS NOT NULL AS has_access FROM users
       WHERE id IN (SELECT value FROM json_each(?))`,
    )
      .bind(JSON.stringify(inviteeIds))
      .all<{ id: string; has_access: number }>();
    const hasAccess = new Map(accounts.map((a) => [a.id, a.has_access === 1]));
    const withoutAccess = inviteeIds.filter(
      (id) => hasAccess.get(id) === false,
    );
    const parents = new Map<string, string[]>();
    if (withoutAccess.length > 0) {
      const { results } = await env.DB.prepare(
        `SELECT user_id, parent_id FROM user_parents
         WHERE user_id IN (SELECT value FROM json_each(?))`,
      )
        .bind(JSON.stringify(withoutAccess))
        .all<{ user_id: string; parent_id: string }>();
      for (const r of results) {
        parents.set(r.user_id, [
          ...(parents.get(r.user_id) ?? []),
          r.parent_id,
        ]);
      }
    }

    const perRecipient = new Map<
      string,
      Map<string, { notice: AttendanceNotice; event: EventRef }>
    >();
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
            : hasAccess.get(id) === false
              ? (parents.get(id) ?? [])
              : [];
        for (const target of targets) {
          if (target === actorId) continue;
          // An event counts once per recipient: its most relevant notice.
          const items = perRecipient.get(target) ?? new Map();
          const kept = items.get(event.id);
          if (
            kept === undefined ||
            NOTICE_PRIORITY.indexOf(notice) <
              NOTICE_PRIORITY.indexOf(kept.notice)
          )
            items.set(event.id, { notice, event });
          perRecipient.set(target, items);
        }
      }
    }
    if (perRecipient.size === 0) return;

    const enqueued = await enqueuePersonalDeliveries(
      env.DB,
      [...perRecipient].map(([userId, items]) => ({
        userId,
        notification: groupedAttendanceNotification([...items.values()]),
      })),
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
