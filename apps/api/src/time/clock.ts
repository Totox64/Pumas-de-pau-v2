/**
 * "Now" in the club's local time (`Europe/Paris`), in the event date format
 * (`YYYY-MM-DDTHH:mm`, DT-034), comparable as text with `startsAt`. `Intl` is
 * available in the Worker runtime.
 */
export function nowLocal(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** Today's club date (`Europe/Paris`) as `YYYY-MM-DD`: "today" for business rules. */
export function todayLocal(now: Date = new Date()): string {
  return nowLocal(now).slice(0, 10);
}
