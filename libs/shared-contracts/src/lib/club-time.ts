/**
 * The club's date and time (`Europe/Paris`), the only "today" and "now" of
 * business rules, on the API and in the web app alike (DT-034): event dates
 * are local times without a time zone, compared as text with these values.
 * `Intl` is available in Workers and browsers; the device's own time zone is
 * never read.
 */

export const CLUB_TIME_ZONE = 'Europe/Paris';

let formatter: Intl.DateTimeFormat | undefined;

function clubFormatter(): Intl.DateTimeFormat {
  formatter ??= new Intl.DateTimeFormat('fr-FR', {
    timeZone: CLUB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return formatter;
}

/** "Now" at the club, `YYYY-MM-DDTHH:mm` (event date format). */
export function clubNow(now: Date = new Date()): string {
  const parts = clubFormatter().formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** An instant for display in club time, `dd/mm/yyyy à hh:mm`. */
export function formatClubDateTime(instant: string | Date): string {
  const parts = clubFormatter().formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('day')}/${get('month')}/${get('year')} à ${get('hour')}:${get('minute')}`;
}

const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/;
const MINUTE_MS = 60_000;

/**
 * Club offset from UTC at `instant`, in ms. `clubNow` has minute precision
 * and Paris offsets are whole hours: compare against the floored instant.
 */
function clubOffsetAt(instant: number): number {
  const floored = Math.floor(instant / MINUTE_MS) * MINUTE_MS;
  return new Date(`${clubNow(new Date(floored))}:00Z`).getTime() - floored;
}

/**
 * Instant of a club wall-clock time, `YYYY-MM-DDTHH:mm[:ss[.sss]]` without
 * offset. The offset is measured at the real instant, so a second pass
 * corrects times near a DST change; a time skipped by the spring change lands
 * one hour later. `RangeError` when the text is not such a time.
 */
export function clubInstant(local: string): Date {
  const asUtc = new Date(`${local}Z`).getTime();
  // `Date` rolls an impossible day (30 February) over to the next month:
  // the round trip must give back the same date and time.
  if (
    !LOCAL_DATE_TIME.test(local) ||
    Number.isNaN(asUtc) ||
    new Date(asUtc).toISOString().slice(0, 16) !== local.slice(0, 16)
  ) {
    throw new RangeError('unreadable club time');
  }
  const first = clubOffsetAt(asUtc);
  return new Date(asUtc - clubOffsetAt(asUtc - first));
}

/** Today's club date, `YYYY-MM-DD`. */
export function clubToday(now: Date = new Date()): string {
  return clubNow(now).slice(0, 10);
}

/**
 * Adds `days` (possibly negative) to a `YYYY-MM-DD` date; UTC arithmetic, no
 * DST effect.
 */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}
