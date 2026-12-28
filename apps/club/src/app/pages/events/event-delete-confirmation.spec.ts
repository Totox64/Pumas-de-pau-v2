import {
  EMPTY_REQUIREMENT,
  type EventDto,
  plannedInvitation,
} from '@pumas/shared-contracts';
import type { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import {
  eventDeleteConfirmation,
  openEventDelete,
} from './event-delete-confirmation';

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
  invitation: plannedInvitation('2026-09-26T13:00'),
  createdAt: '',
  updatedAt: '',
  officials: EMPTY_REQUIREMENT,
  locked: false,
  lockedAt: null,
  officialsValidatedAt: '2026-09-01T10:00:00.000Z',
  officialsOpening: {
    leadDays: 0,
    openAt: null,
    openedAt: '2026-09-01T10:00:00.000Z',
  },
};

function httpError(code: string): unknown {
  return { error: { error: { code, message: 'x' } } };
}

describe('openEventDelete', () => {
  const SESSION: EventDto = {
    id: 'e9',
    teamId: 't1',
    type: 'entrainement',
    title: null,
    startsAt: '2027-01-13T18:00',
    endsAt: '2027-01-13T19:30',
    meetingAt: null,
    location: null,
    notes: null,
    isPrivate: false,
    seriesId: 's1',
    invitation: plannedInvitation('2027-01-13T18:00'),
    createdAt: '',
    updatedAt: '',
  };
  const SESSIONS = {
    count: 49,
    firstStartsAt: '2027-01-13T18:00',
    lastStartsAt: '2027-06-30T18:00',
    hasStatuses: false,
  };

  function run(
    event: EventDto,
    following = vi.fn().mockReturnValue(of(SESSIONS)),
  ) {
    const open = vi.fn().mockReturnValue({ afterClosed: () => of(true) });
    const api = {
      remove: vi.fn().mockReturnValue(of(undefined)),
      removeFollowing: vi.fn().mockReturnValue(of(undefined)),
      following,
    };
    const result = vi.fn();
    openEventDelete(
      { open } as unknown as MatDialog,
      event,
      'U13',
      api,
    ).subscribe(result);
    const data = open.mock.calls[0][1].data as ConfirmDialogData;
    const option = (key: string) =>
      data.choice?.options.find((o) => o.key === key);
    return { api, data, option, result, following };
  }

  it('hors série : confirmation habituelle, sans résumé', () => {
    const { data, following, result } = run({ ...SESSION, seriesId: null });
    expect(following).not.toHaveBeenCalled();
    expect(data.choice).toBeUndefined();
    expect(data.title).toBe('Supprimer cet évènement ?');
    expect(result).toHaveBeenCalledWith(true);
  });

  it('série : propose les deux portées', () => {
    const { data, option } = run(SESSION);
    expect(data.title).toBe('Supprimer cet entraînement ?');
    expect(data.detail?.heading).toBe('Entraînement U13');
    expect(data.choice?.initial).toBe('one');
    expect(option('one')).toMatchObject({
      label: 'Cette séance',
      sub: 'Mercredi 13 janvier uniquement',
      paragraphs: [
        "La séance est retirée du calendrier de l'équipe. Les autres séances de la série ne changent pas. Cette action est définitive.",
      ],
      confirmLabel: 'Supprimer',
    });
    expect(option('following')).toMatchObject({
      label: 'Cette séance et les suivantes',
      sub: '49 séances, du 13 janvier au 30 juin 2027',
      paragraphs: [
        'Les 49 séances sont retirées du calendrier. Les séances antérieures au 13 janvier sont conservées. Cette action est définitive.',
      ],
      confirmLabel: 'Supprimer 49 séances',
    });
  });

  it('chaque portée appelle sa route', () => {
    const { api, option } = run(SESSION);
    option('one')?.action().subscribe();
    expect(api.remove).toHaveBeenCalledWith('e9');
    expect(api.removeFollowing).not.toHaveBeenCalled();
    option('following')?.action().subscribe();
    expect(api.removeFollowing).toHaveBeenCalledWith('e9');
  });

  it('résumé indisponible : le dialogue s’ouvre, sans chiffre', () => {
    const { option } = run(
      SESSION,
      vi.fn().mockReturnValue(throwError(() => new Error('réseau'))),
    );
    expect(option('following')).toMatchObject({
      sub: 'Toutes les séances à partir de celle-ci',
      paragraphs: [
        'Cette séance et les suivantes sont retirées du calendrier. Les séances antérieures au 13 janvier sont conservées. Cette action est définitive.',
      ],
      confirmLabel: 'Supprimer les séances',
    });
  });

  it('dernière séance : pas de pluriel', () => {
    const { option } = run(
      SESSION,
      vi.fn().mockReturnValue(of({ ...SESSIONS, count: 1 })),
    );
    expect(option('following')).toMatchObject({
      sub: 'Cette seule séance',
      confirmLabel: 'Supprimer',
    });
  });

  it('« Suivantes » sur une séance déjà supprimée : pas de faux succès, les suivantes existent peut-être encore', () => {
    const { option } = run(SESSION);
    expect(
      option('following')?.failureMessage?.(httpError('EVENT_NOT_FOUND')),
    ).toBe(
      "Cette séance n'existe plus. Rechargez la page pour voir la série à jour.",
    );
    expect(option('following')?.failureMessage?.(httpError('INTERNAL'))).toBe(
      'La suppression a échoué. Réessayez.',
    );
    expect(option('one')?.failureMessage).toBeUndefined();
  });

  it('nomme le groupe de portées pour les lecteurs d’écran', () => {
    expect(run(SESSION).data.choice?.label).toBe('Portée de la suppression');
  });

  it('échecs : déjà supprimé = succès, séance sortie de la série expliquée', () => {
    const { data } = run(SESSION);
    expect(data.failureMessage?.(httpError('EVENT_NOT_FOUND'))).toBeNull();
    expect(data.failureMessage?.(httpError('NOT_IN_SERIES'))).toBe(
      "Cette séance ne fait plus partie d'une série. Rechargez la page.",
    );
    expect(data.failureMessage?.(httpError('INTERNAL'))).toBe(
      'La suppression a échoué. Réessayez.',
    );
  });
});

describe('eventDeleteConfirmation', () => {
  it('résume l’événement (type, libellé, date, équipe, lieu)', () => {
    const data = eventDeleteConfirmation(EVENT, 'U13', { remove: vi.fn() });

    expect(data.title).toBe('Supprimer cet évènement ?');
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

    data.action?.('').subscribe();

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
