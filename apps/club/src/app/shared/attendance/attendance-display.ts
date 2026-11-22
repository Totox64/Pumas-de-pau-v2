import { addDays } from '@pumas/shared-contracts';

export const ATTENDANCE_STATUS_LABELS = {
  'to-answer': 'À répondre',
  present: 'Présent',
  absent: 'Absent',
} as const;

export const ATTENDANCE_STATUS_ICONS = {
  'to-answer': 'schedule',
  present: 'check',
  absent: 'close',
} as const;

export type AttendanceStatusIcon =
  (typeof ATTENDANCE_STATUS_ICONS)[keyof typeof ATTENDANCE_STATUS_ICONS];

const DAY = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** `2026-11-21T14:00` -> « sam. 21 nov. à 14:00 ». */
export function shortClubDateTime(local: string): string {
  const day = DAY.format(new Date(`${local.slice(0, 10)}T00:00:00Z`));
  return `${day} à ${local.slice(11, 16)}`;
}

/** « Invitation le sam. 5 déc. à 14:00 », or « Invitation dès l’enregistrement » when due. */
export function inviteHint(
  startsAt: string,
  leadDays: number,
  nowLocal: string,
): string {
  const at = `${addDays(startsAt.slice(0, 10), -leadDays)}${startsAt.slice(10)}`;
  return leadDays === 0 || at <= nowLocal
    ? 'Invitation dès l’enregistrement'
    : `Invitation le ${shortClubDateTime(at)}`;
}

/** « 7 jours avant », « 1 jour avant », « tout de suite ». */
export function leadDaysLabel(leadDays: number): string {
  if (leadDays === 0) return 'tout de suite';
  return `${leadDays} jour${leadDays > 1 ? 's' : ''} avant`;
}
