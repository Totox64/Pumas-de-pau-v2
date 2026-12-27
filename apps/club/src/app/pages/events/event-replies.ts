import { OFFICIAL_POSTS, isOfficialPost } from '@pumas/shared-contracts';
import type {
  EventAttendanceSummaryDto,
  EventType,
  MatchOfficialsSummaryDto,
  RespondRequest,
} from '@pumas/shared-contracts';
import { postLabel } from '../../shared/officials/officials-display';
import type { ReplyChoice } from '../../shared/reply/reply-choice';
import type { ReplyRow } from '../../shared/reply/reply-row';

export interface AttendanceRow extends ReplyRow {
  readonly userId: string;
  /** Single-answer summary for `app-attendance-status`, once closed. */
  readonly badge: EventAttendanceSummaryDto;
}

export interface AttendanceCard {
  readonly kind: 'attendance';
  readonly key: 'attendance';
  /** "Présences" with several lines, else the line's own label. */
  readonly title: string;
  /** `null` once every line is closed. */
  readonly until: string | null;
  readonly rows: readonly AttendanceRow[];
}

export interface OfficialCard {
  readonly kind: 'officials';
  readonly key: 'officials';
  readonly title: 'Mon officiat';
  /** `null` once the reply is closed. */
  readonly until: string | null;
  readonly rows: readonly [ReplyRow];
  readonly badge: MatchOfficialsSummaryDto;
}

export type ReplyCard = AttendanceCard | OfficialCard;

const PRESENT_PREFIX = 'present:';

/** Until when an attendance answer can change, by event type. */
const ANSWER_UNTIL: Readonly<Record<EventType, string>> = {
  match: 'Modifiable jusqu’au début du match',
  entrainement: 'Modifiable jusqu’au début de l’entraînement',
  autre: 'Modifiable jusqu’au début de l’évènement',
};

type Answer = EventAttendanceSummaryDto['answers'][number];

function attendanceRow(answer: Answer): AttendanceRow {
  const open = answer.canAnswer;
  const child = answer.childFirstName;
  return {
    key: `attendance-${answer.userId}`,
    userId: answer.userId,
    who: child ?? 'Moi',
    label: child === null ? 'Ma présence' : `Présence de ${child}`,
    badge: { tab: true, answers: [answer], hasStatuses: false },
    choices: open
      ? [
          {
            id: 'present',
            label: 'Présent',
            tone: 'present',
            on: answer.status === 'present',
          },
          {
            id: 'absent',
            label: 'Absent',
            tone: 'absent',
            on: answer.status === 'absent',
          },
        ]
      : [],
    toAnswer: open && answer.status === null,
  };
}

function attendanceCard(
  summary: EventAttendanceSummaryDto | null,
  type: EventType,
): AttendanceCard | null {
  const rows = (summary?.answers ?? [])
    .filter((a) => a.canAnswer || a.status !== null)
    .map(attendanceRow);
  if (rows.length === 0) return null;
  const open = rows.some((r) => r.choices.length > 0);
  return {
    kind: 'attendance',
    key: 'attendance',
    title: rows.length > 1 ? 'Présences' : rows[0].label,
    until: open ? ANSWER_UNTIL[type] : null,
    rows,
  };
}

function officialCard(summary: MatchOfficialsSummaryDto): OfficialCard | null {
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
          tone: 'present' as const,
          on: response?.response === 'present' && response.post === post,
        })),
        {
          id: 'absent',
          label: 'Absent',
          tone: 'absent',
          on: response?.response === 'absent',
        },
      ]
    : [];
  return {
    kind: 'officials',
    key: 'officials',
    title: 'Mon officiat',
    until: mine.canRespond ? 'Modifiable jusqu’au verrouillage' : null,
    rows: [
      {
        key: 'officials',
        who: '',
        label: 'Mon officiat',
        choices,
        toAnswer: mine.canRespond && response === null,
      },
    ],
    badge: summary,
  };
}

/**
 * Reply cards of the Détail tab: one attendance card (the reader, then their
 * children without access, in server order), then the officials card.
 */
export function eventReplies(
  attendance: EventAttendanceSummaryDto | null,
  officials: MatchOfficialsSummaryDto | null,
  type: EventType,
): readonly ReplyCard[] {
  return [
    attendanceCard(attendance, type),
    officials ? officialCard(officials) : null,
  ].filter((c): c is ReplyCard => c !== null);
}

/** A line of the cards awaits an answer: dot on the Détail tab. */
export function awaitsAnswer(cards: readonly ReplyCard[]): boolean {
  return cards.some((c) => c.rows.some((r) => r.toAnswer));
}

/** Request matching an officials choice id; `null` when unknown. */
export function officialAnswer(choiceId: string): RespondRequest | null {
  if (choiceId === 'absent') return { response: 'absent' };
  const post = choiceId.startsWith(PRESENT_PREFIX)
    ? choiceId.slice(PRESENT_PREFIX.length)
    : null;
  return isOfficialPost(post) ? { response: 'present', post } : null;
}

/** Answer as spoken once saved: "présent", "absent", "présent · arbitre". */
export function spokenAnswer(choiceId: string): string {
  if (choiceId === 'absent') return 'absent';
  const request = officialAnswer(choiceId);
  return request?.response === 'present'
    ? `présent · ${postLabel(request.post).toLowerCase()}`
    : 'présent';
}
