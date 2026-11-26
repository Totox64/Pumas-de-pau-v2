import { OFFICIAL_POSTS, isOfficialPost } from '@pumas/shared-contracts';
import type {
  EventAttendanceSummaryDto,
  EventType,
  MatchOfficialsSummaryDto,
  RespondRequest,
} from '@pumas/shared-contracts';
import { postLabel } from '../../shared/officials/officials-display';
import type { ReplyChoice } from '../../shared/reply/reply-choice';

interface ReplyBase {
  readonly title: string;
  /** Empty once the reply is closed. */
  readonly choices: readonly ReplyChoice[];
  /** `null` once the reply is closed. */
  readonly note: string | null;
  readonly toAnswer: boolean;
}

export interface AttendanceReply extends ReplyBase {
  readonly kind: 'attendance';
  readonly key: string;
  readonly userId: string;
  /** Single-answer summary for `app-attendance-status`. */
  readonly badge: EventAttendanceSummaryDto;
}

export interface OfficialReply extends ReplyBase {
  readonly kind: 'officials';
  readonly key: 'officials';
  readonly title: 'Mon officiat';
  readonly badge: MatchOfficialsSummaryDto;
}

export type EventReply = AttendanceReply | OfficialReply;

const PRESENT_PREFIX = 'present:';

type Answer = EventAttendanceSummaryDto['answers'][number];

function attendanceReply(answer: Answer, type: EventType): AttendanceReply {
  const open = answer.canAnswer;
  return {
    kind: 'attendance',
    key: `attendance-${answer.userId}`,
    userId: answer.userId,
    title:
      answer.childFirstName === null
        ? 'Ma présence'
        : `Présence de ${answer.childFirstName}`,
    badge: { tab: true, answers: [answer], hasStatuses: false },
    choices: open
      ? [
          { id: 'present', label: 'Présent', on: answer.status === 'present' },
          { id: 'absent', label: 'Absent', on: answer.status === 'absent' },
        ]
      : [],
    note: open
      ? type === 'match'
        ? 'Modifiable jusqu’au début du match.'
        : 'Modifiable jusqu’au début de l’entraînement.'
      : null,
    toAnswer: open && answer.status === null,
  };
}

function officialReply(
  summary: MatchOfficialsSummaryDto,
): OfficialReply | null {
  const mine = summary.mine;
  if (!summary.validated || !mine) return null;
  if (!mine.canRespond && mine.response === null) return null;
  const response = mine.response;
  const posts = OFFICIAL_POSTS.filter((p) => mine.eligiblePosts.includes(p));
  // A bare "Présent" only when it cannot hide a switch away from the recorded post.
  const elsewhere =
    response?.response === 'present' && !posts.includes(response.post);
  const bare = posts.length === 1 && !elsewhere;
  const choices: readonly ReplyChoice[] = mine.canRespond
    ? [
        ...posts.map((post) => ({
          id: `${PRESENT_PREFIX}${post}`,
          label: bare ? 'Présent' : `Présent · ${postLabel(post)}`,
          on: response?.response === 'present' && response.post === post,
        })),
        { id: 'absent', label: 'Absent', on: response?.response === 'absent' },
      ]
    : [];
  return {
    kind: 'officials',
    key: 'officials',
    title: 'Mon officiat',
    badge: summary,
    choices,
    note: mine.canRespond ? 'Modifiable jusqu’au verrouillage.' : null,
    toAnswer: mine.canRespond && response === null,
  };
}

/** Reply blocks of the Détail tab: attendance in server order, then officials. */
export function eventReplies(
  attendance: EventAttendanceSummaryDto | null,
  officials: MatchOfficialsSummaryDto | null,
  type: EventType,
): readonly EventReply[] {
  const blocks: EventReply[] = (attendance?.answers ?? [])
    .filter((a) => a.canAnswer || a.status !== null)
    .map((a) => attendanceReply(a, type));
  const official = officials ? officialReply(officials) : null;
  return official ? [...blocks, official] : blocks;
}

/** Request matching an officials choice id; `null` when unknown. */
export function officialAnswer(choiceId: string): RespondRequest | null {
  if (choiceId === 'absent') return { response: 'absent' };
  const post = choiceId.startsWith(PRESENT_PREFIX)
    ? choiceId.slice(PRESENT_PREFIX.length)
    : null;
  return isOfficialPost(post) ? { response: 'present', post } : null;
}
