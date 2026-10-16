import {
  OFFICIAL_POSTS,
  eligiblePosts,
  eventsUrl,
  heldLevels,
} from '@pumas/shared-contracts';
import type { MatchEventDto } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { UserRepository } from '../auth/users';
import { EffectiveDiplomas } from '../officials/effective-diplomas';
import { sendPush, type PushNotification } from '../push/send';
import { nowLocal } from '../time/clock';

/**
 * Push emitter (DF-010): the officials facet of a match was just validated,
 * so its presences are open. Targets the `officiel` accounts eligible on at
 * least one requested post with their effective diplomas (same
 * `eligiblePosts` as the API projection), except the caller. No anti-burst
 * window: an admin validates match by match and the group is small and
 * filtered by diploma.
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

export async function notifyEligibleOfficialsOfOpenMatch(
  env: Bindings,
  event: MatchEventDto,
  teamName: string,
  excludeUserId: string,
  now: string = nowLocal(),
): Promise<void> {
  const requested = OFFICIAL_POSTS.some((p) => event.officials[p].count > 0);
  if (!requested || event.startsAt <= now) return;

  let recipients: string[];
  try {
    const effective = await EffectiveDiplomas.load(env.DB, now.slice(0, 10));
    recipients = (await new UserRepository(env.DB).listOfficials())
      .filter(
        (u) =>
          u.id !== excludeUserId &&
          eligiblePosts(
            heldLevels(effective.codes(u.diplomas)),
            event.officials,
          ).length > 0,
      )
      .map((u) => u.id);
  } catch (cause) {
    console.error('push-match-a-pourvoir: destinataires illisibles', cause);
    return;
  }
  if (recipients.length === 0) return;

  try {
    await sendPush(env, recipients, matchOpenNotification(event, teamName));
  } catch (cause) {
    console.error('push-match-a-pourvoir: envoi en échec', cause);
  }
}
