import type { OfficialPost } from '@pumas/shared-contracts';
import {
  answerExpiry,
  answerUrl,
  signAnswerToken,
  type AnswerClaim,
} from './answer-token';
import type { PushAction } from './transport';

interface AnswerTarget {
  readonly eventId: string;
  readonly startsAt: string;
  readonly recipientId: string;
  readonly generation: number;
}

type ClaimDetails<T> = T extends AnswerClaim
  ? Omit<T, 'eventId' | 'recipientId' | 'generation' | 'expiresOn'>
  : never;

/** The two answers of a notification, always of the same claim kind. */
type SameKindAnswers<T = AnswerClaim> = T extends AnswerClaim
  ? {
      readonly positive: {
        readonly title: string;
        readonly claim: ClaimDetails<T>;
      };
      readonly negative: ClaimDetails<T>;
    }
  : never;

/** Signs one token per button, in parallel, and builds the ngsw actions. */
async function buttons(
  key: CryptoKey,
  target: AnswerTarget,
  { positive, negative }: SameKindAnswers,
): Promise<PushAction[]> {
  const common = {
    eventId: target.eventId,
    recipientId: target.recipientId,
    generation: target.generation,
    expiresOn: answerExpiry(target.startsAt),
  };
  const [yes, no] = await Promise.all(
    [positive.claim, negative].map((claim) =>
      signAnswerToken(key, { ...common, ...claim }),
    ),
  );
  return [
    { action: 'present', title: positive.title, url: answerUrl(yes) },
    { action: 'absent', title: 'Absent', url: answerUrl(no) },
  ];
}

/** Présent / Absent buttons of a presence notification (one invitee). */
export function presenceAnswerActions(
  key: CryptoKey,
  target: AnswerTarget & { readonly inviteeId: string },
): Promise<PushAction[]> {
  const { inviteeId } = target;
  return buttons(key, target, {
    positive: {
      title: 'Présent',
      claim: { kind: 'presence', inviteeId, status: 'present' },
    },
    negative: { kind: 'presence', inviteeId, status: 'absent' },
  });
}

/** Présent (post) / Absent buttons of an official-needed notification. */
export function officialAnswerActions(
  key: CryptoKey,
  target: AnswerTarget & { readonly post: OfficialPost },
): Promise<PushAction[]> {
  return buttons(key, target, {
    positive: {
      title: `Présent (${target.post})`,
      claim: {
        kind: 'officiel',
        response: { response: 'present', post: target.post },
      },
    },
    negative: { kind: 'officiel', response: { response: 'absent' } },
  });
}
