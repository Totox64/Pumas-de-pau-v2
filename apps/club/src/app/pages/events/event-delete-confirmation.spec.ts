import { EMPTY_REQUIREMENT, type EventDto } from '@pumas/shared-contracts';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { eventDeleteConfirmation } from './event-delete-confirmation';

const EVENT: EventDto = {
  id: 'e1',
  teamId: 't1',
  type: 'match',
  title: 'Plateau U13 à Nay',
  startsAt: '2026-09-26T13:00',
  endsAt: '2026-09-26T15:00',
  meetingAt: null,
  location: 'Stade municipal de Nay',
  notes: null,
  isPrivate: false,
  seriesId: null,
  createdAt: '',
  updatedAt: '',
  officials: EMPTY_REQUIREMENT,
  locked: false,
  lockedAt: null,
  officialsValidatedAt: '2026-09-01T10:00:00.000Z',
};

function httpError(code: string): unknown {
  return { error: { error: { code, message: 'x' } } };
}

describe('eventDeleteConfirmation', () => {
  it('résume l’événement (type, libellé, date, équipe, lieu)', () => {
    const data = eventDeleteConfirmation(EVENT, 'U13', { remove: vi.fn() });

    expect(data.title).toBe('Supprimer cet événement ?');
    expect(data.confirmLabel).toBe('Supprimer');
    expect(data.detail).toEqual({
      badge: { label: 'Match', strong: true },
      heading: 'Plateau U13 à Nay',
      lines: [
        'Samedi 26 septembre 2026, 13:00 → 15:00 · U13',
        'Stade municipal de Nay',
      ],
    });
  });

  it('omet le lieu absent', () => {
    const data = eventDeleteConfirmation({ ...EVENT, location: null }, 'U13', {
      remove: vi.fn(),
    });

    expect(data.detail?.lines).toHaveLength(1);
  });

  it('supprime l’événement par son id', () => {
    const remove = vi.fn().mockReturnValue(of(undefined));
    const data = eventDeleteConfirmation(EVENT, 'U13', { remove });

    data.action?.().subscribe();

    expect(remove).toHaveBeenCalledWith('e1');
  });

  it('EVENT_NOT_FOUND (déjà supprimé ailleurs) vaut succès', () => {
    const data = eventDeleteConfirmation(EVENT, 'U13', { remove: vi.fn() });

    expect(data.failureMessage?.(httpError('EVENT_NOT_FOUND'))).toBeNull();
  });

  it('MATCH_LOCKED (verrouillé entre-temps) explique quoi faire', () => {
    const data = eventDeleteConfirmation(EVENT, 'U13', { remove: vi.fn() });

    expect(data.failureMessage?.(httpError('MATCH_LOCKED'))).toBe(
      'Match verrouillé : déverrouillez la liste des officiels avant de supprimer.',
    );
  });

  it('tout autre échec : message générique', () => {
    const data = eventDeleteConfirmation(EVENT, 'U13', { remove: vi.fn() });

    expect(data.failureMessage?.(httpError('X'))).toBe(
      'La suppression a échoué. Réessayez.',
    );
  });
});
