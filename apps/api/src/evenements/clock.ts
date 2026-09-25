/**
 * « Maintenant » en heure locale du club (`Europe/Paris`), au format des dates
 * d'événement (`YYYY-MM-DDTHH:mm`, DT-034), comparable en texte à `startsAt`.
 * `Intl` est disponible dans le runtime Worker.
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
