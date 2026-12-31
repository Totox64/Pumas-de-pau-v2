import {
  CLUB_TIME_ZONE,
  kanbanFileFormatOf,
  type KanbanMemberDto,
  type KanbanStatus,
} from '@pumas/shared-contracts';

export const KANBAN_STATUS_ICONS: Readonly<Record<KanbanStatus, string>> = {
  todo: 'radio_button_unchecked',
  doing: 'timelapse',
  done: 'check_circle',
  blocked: 'block',
};

/** Icon of a file, by its extension. */
export function kanbanFileIcon(fileName: string): string {
  switch (kanbanFileFormatOf(fileName)) {
    case 'pdf':
      return 'picture_as_pdf';
    case 'jpg':
    case 'png':
      return 'image';
    case 'xlsx':
    case 'ods':
    case 'csv':
      return 'table_chart';
    case 'zip':
      return 'archive';
    default:
      return 'description';
  }
}

export function memberName(member: KanbanMemberDto): string {
  return `${member.firstName} ${member.lastName}`.trim();
}

/** « Hugo L. », for the cards. */
export function shortMemberName(member: KanbanMemberDto): string {
  const initial = member.lastName.charAt(0);
  return initial ? `${member.firstName} ${initial}.` : member.firstName;
}

/** Shown for the author of a deleted account. */
export const DELETED_ACCOUNT = 'Compte supprimé';

const LONG_DATE = new Intl.DateTimeFormat('fr-FR', {
  timeZone: CLUB_TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** `29 décembre 2026`, in club time. */
export function formatKanbanDate(instant: string): string {
  return LONG_DATE.format(new Date(instant));
}

const SHORT_DATE_TIME = new Intl.DateTimeFormat('fr-FR', {
  timeZone: CLUB_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** `14 déc. 2026, 18 h 42`, in club time. */
export function formatKanbanDateTime(instant: string): string {
  const parts = SHORT_DATE_TIME.formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')} h ${get('minute')}`;
}
