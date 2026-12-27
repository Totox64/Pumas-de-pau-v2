import {
  CLUB_TIME_ZONE,
  expenseTeamName,
  isClubReport,
} from '@pumas/shared-contracts';
import type {
  ExpenseMatchRefDto,
  ExpenseReportDto,
  ExpenseState,
} from '@pumas/shared-contracts';

/** Label of the Club attachment: form team option and PDF title. */
export const CLUB_ATTACHMENT_LABEL = 'Club (hors équipe)';

export const EXPENSE_STATE_LABELS: Readonly<Record<ExpenseState, string>> = {
  unpaid: 'Non payé',
  paid: 'Payé',
};

const DAY = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const SHORT_DAY = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const LONG_DAY = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const INSTANT_DAY = new Intl.DateTimeFormat('fr-FR', {
  timeZone: CLUB_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const utcDate = (iso: string): Date =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`);

const capitalize = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** `22/11/2026` from a `YYYY-MM-DD` date; a dash for no date. */
export function formatDay(iso: string | null): string {
  return iso === null ? '—' : DAY.format(utcDate(iso));
}

/** `Dim. 22 nov.` */
export function formatShortDay(iso: string): string {
  return capitalize(SHORT_DAY.format(utcDate(iso)));
}

/** `Dimanche 22 novembre 2026` */
export function formatLongDay(iso: string): string {
  return capitalize(LONG_DAY.format(utcDate(iso)));
}

/** Club day (`dd/mm/yyyy`) of a UTC instant. */
export function formatInstantDay(instant: string): string {
  return INSTANT_DAY.format(new Date(instant));
}

/** Option of the match select: day, then the place when the match has one. */
export function matchOptionLabel(m: ExpenseMatchRefDto): string {
  const day = formatShortDay(m.startsAt);
  return m.location ? `${day} · ${m.location}` : day;
}

/** "Team · place, day" of the report's match; a dash without a match. */
export function matchLabel(r: ExpenseReportDto): string {
  if (r.match === null) return '—';
  const day = formatShortDay(r.match.startsAt).toLowerCase();
  const where = r.match.location ? `${r.match.location}, ${day}` : day;
  return `${expenseTeamName(r)} · ${where}`;
}

/** Club report: its purpose; team report: its place. */
export function placeOrPurpose(
  r: Pick<ExpenseReportDto, 'teamId' | 'place' | 'purpose'>,
): string {
  return (isClubReport(r) ? r.purpose : r.place) ?? '';
}

export function ticketCountLabel(n: number): string {
  if (n === 0) return 'Aucun ticket';
  return n === 1 ? '1 ticket' : `${n} tickets`;
}
