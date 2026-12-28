import {
  OFFICIAL_POSTS,
  clubNow,
  eligiblePosts,
  eventsUrl,
  heldLevels,
} from '@pumas/shared-contracts';
import type { MatchEventDto, OfficialPost } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { errorKind } from '../attendance/attendance-notifications';
import { UserRepository } from '../auth/users';
import { EffectiveDiplomas } from '../officials/effective-diplomas';
import { officialAnswerActions } from '../push/answer-actions';
import { answerKey } from '../push/answer-token';
import { enqueuePersonalDeliveries } from '../push/outbox';
import { drainOutbox, type PushNotification } from '../push/send';

/**
 * Push emitter (DF-010): a match just opened to the officials. Targets the
 * `officiel` accounts eligible on at least one requested post with their
 * effective diplomas (same `eligiblePosts` as the API projection), except the
 * caller when a request opened it. No anti-burst window: each match opens once
 * and the group is small and filtered by diploma.
 *
 * Content rule (DF-008): never the free title of the event (typed by a
 * coach, it could carry a name); only the team name and the date.
 */

const FR_DATE = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** `YYYY-MM-DDTHH:mm` (club local time) → « samedi 26 septembre à 14:00 ». */
export function formatMatchStart(startsAt: string): string {
  const [date, time] = startsAt.split('T');
  const [y, m, d] = date.split('-').map(Number);
  return `${FR_DATE.format(new Date(Date.UTC(y, m - 1, d)))} à ${time}`;
}

export function matchOpenNotification(
  event: MatchEventDto,
  teamName: string,
): PushNotification {
  return {
    type: 'match-a-pourvoir',
    title: 'Match à pourvoir',
    body: `Match ${teamName} · ${formatMatchStart(event.startsAt)} — répondez présent ou absent.`,
    url: eventsUrl({ eventId: event.id }),
  };
}

/** An eligible official; `post` is set when they are eligible on exactly one. */
interface Recipient {
  id: string;
  generation: number;
  post: OfficialPost | null;
}

export async function notifyEligibleOfficialsOfOpenMatch(
  env: Bindings,
  event: MatchEventDto,
  teamName: string,
  excludeUserId: string | null,
  now: string = clubNow(),
  /** `false` leaves the outbox to the caller's own drain (the Cron). */
  drain = true,
): Promise<void> {
  const requested = OFFICIAL_POSTS.some((p) => event.officials[p].count > 0);
  if (!requested || event.startsAt <= now) return;

  // Each recipient with the single post they are eligible on, if exactly one.
  let recipients: Recipient[];
  try {
    const effective = await EffectiveDiplomas.load(env.DB, now.slice(0, 10));
    recipients = (await new UserRepository(env.DB).listOfficials()).flatMap(
      (u) => {
        if (u.id === excludeUserId) return [];
        const posts = eligiblePosts(
          heldLevels(effective.codes(u.diplomas)),
          event.officials,
        );
        return posts.length === 0
          ? []
          : [
              {
                id: u.id,
                generation: u.sessionGeneration,
                post: posts.length === 1 ? posts[0] : null,
              },
            ];
      },
    );
  } catch (cause) {
    console.error('push-match-a-pourvoir: destinataires illisibles', cause);
    return;
  }
  if (recipients.length === 0) return;

  try {
    const notification = matchOpenNotification(event, teamName);
    const items = await withAnswerButtons(env, event, recipients, notification);
    const enqueued = await enqueuePersonalDeliveries(env.DB, items, new Date());
    if (drain && enqueued > 0) await drainOutbox(env);
  } catch (cause) {
    console.error('push-match-a-pourvoir: envoi en échec', errorKind(cause));
  }
}

/**
 * The notification of each recipient, with Présent (post) / Absent buttons
 * signed for those eligible on a single post. A failure here only drops the
 * buttons: the notifications still leave, without actions.
 */
async function withAnswerButtons(
  env: Bindings,
  event: MatchEventDto,
  recipients: readonly Recipient[],
  notification: PushNotification,
): Promise<{ userId: string; notification: PushNotification }[]> {
  const plain = recipients.map((r) => ({ userId: r.id, notification }));
  try {
    if (recipients.every((r) => r.post === null)) return plain;
    const key = await answerKey(env.SESSION_SECRET);
    return await Promise.all(
      recipients.map(async ({ id, generation, post }) => {
        if (post === null) return { userId: id, notification };
        const actions = await officialAnswerActions(key, {
          eventId: event.id,
          startsAt: event.startsAt,
          recipientId: id,
          generation,
          post,
        });
        return { userId: id, notification: { ...notification, actions } };
      }),
    );
  } catch (cause) {
    console.error(
      'push-match-a-pourvoir: boutons de réponse impossibles',
      errorKind(cause),
    );
    return plain;
  }
}
