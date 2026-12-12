import { plannedInvitation } from '@pumas/shared-contracts';
import {
  nextInvitation,
  parseInvitationInput,
  scheduleChanged,
} from './event-attendance';

describe('délai et échéance d’invitation d’un évènement', () => {
  it('avant le lancement, le délai et l’échéance suivent la date', () => {
    const next = nextInvitation(
      plannedInvitation('2026-12-12T14:00'),
      '2026-12-19T14:00',
      3,
      { teamChanged: false },
    );
    expect(next).toMatchObject({
      leadDays: 3,
      inviteAt: '2026-12-16T14:00',
    });
  });

  it('sans délai fourni, avant le lancement, le délai existant est gardé', () => {
    const next = nextInvitation(
      plannedInvitation('2026-12-12T14:00', 4),
      '2026-12-19T14:00',
      undefined,
      { teamChanged: false },
    );
    expect(next).toMatchObject({
      leadDays: 4,
      inviteAt: '2026-12-15T14:00',
    });
  });

  it('une fois lancée, l’invitation le reste et la relance suit le report', () => {
    const launched = {
      ...plannedInvitation('2026-12-12T14:00'),
      launchedAt: '2026-11-21T14:00',
    };
    const next = nextInvitation(launched, '2026-12-05T14:00', 2, {
      teamChanged: false,
    });
    expect(next.inviteAt).toBe(launched.inviteAt);
    expect(next.leadDays).toBe(launched.leadDays);
    expect(next.reminderAt).toBe('2026-11-28T14:00');
  });

  it('un report notifié qui rend la relance échue la solde à l’instant de l’avis', () => {
    const launched = {
      ...plannedInvitation('2026-12-12T14:00'),
      launchedAt: '2026-11-21T14:00',
      reminderAt: '2026-12-01T02:00',
    };
    const NOTIFIED = '2026-11-29T10:00';

    expect(
      nextInvitation(launched, '2026-12-05T14:00', undefined, {
        teamChanged: false,
        notifiedAt: NOTIFIED,
      }),
    ).toMatchObject({
      reminderAt: '2026-11-28T14:00',
      reminderSentAt: NOTIFIED,
    });
    expect(
      nextInvitation(launched, '2026-12-12T14:00', undefined, {
        teamChanged: false,
        notifiedAt: NOTIFIED,
      }).reminderSentAt,
    ).toBeNull();
    expect(
      nextInvitation(launched, '2026-12-05T14:00', undefined, {
        teamChanged: false,
      }).reminderSentAt,
    ).toBeNull();
  });

  it('une relance déjà partie ne se reprogramme pas', () => {
    const sent = {
      ...plannedInvitation('2026-12-12T14:00'),
      launchedAt: '2026-11-21T14:00',
      reminderAt: '2026-12-01T02:00',
      reminderSentAt: '2026-12-01T02:00',
    };
    expect(
      nextInvitation(sent, '2026-12-05T14:00', undefined, {
        teamChanged: false,
      }).reminderAt,
    ).toBe('2026-12-01T02:00');
  });

  it('un changement d’équipe repart en mode équipe, liste non figée', () => {
    const selected = {
      ...plannedInvitation('2026-12-12T14:00', 7, 'selection'),
      frozenAt: '2026-12-12T12:00',
    };
    const next = nextInvitation(selected, '2026-12-12T14:00', undefined, {
      teamChanged: true,
    });
    expect(next).toMatchObject({ mode: 'team', frozenAt: null });
    expect(
      nextInvitation(selected, '2026-12-12T14:00', undefined, {
        teamChanged: false,
      }),
    ).toMatchObject({ mode: 'selection', frozenAt: '2026-12-12T12:00' });
  });

  it('un évènement figé sans lancement, reporté dans le futur, est dégelé', () => {
    const frozen = {
      ...plannedInvitation('2026-11-20T14:00'),
      frozenAt: '2026-11-21T10:00',
    };
    const NOW = '2026-11-21T10:05';
    expect(
      nextInvitation(frozen, '2026-12-05T14:00', undefined, {
        teamChanged: false,
        nowLocal: NOW,
      }).frozenAt,
    ).toBeNull();
    // Still in the past: stays frozen.
    expect(
      nextInvitation(frozen, '2026-11-20T16:00', undefined, {
        teamChanged: false,
        nowLocal: NOW,
      }).frozenAt,
    ).toBe('2026-11-21T10:00');
  });

  it('un évènement lancé et figé, reporté dans le futur, reste figé', () => {
    const frozen = {
      ...plannedInvitation('2026-11-21T14:00'),
      launchedAt: '2026-11-14T14:00',
      frozenAt: '2026-11-21T14:00',
    };
    expect(
      nextInvitation(frozen, '2026-11-28T14:00', undefined, {
        teamChanged: false,
        nowLocal: '2026-11-21T16:00',
      }).frozenAt,
    ).toBe('2026-11-21T14:00');
  });
});

describe('scheduleChanged', () => {
  const before = {
    startsAt: '2026-12-12T14:00',
    endsAt: '2026-12-12T15:30',
    meetingAt: '2026-12-12T13:30' as string | null,
    location: 'Bizanos' as string | null,
  };

  it('titre, notes ou privé seuls ne changent pas l’horaire', () => {
    expect(scheduleChanged(before, { ...before })).toBe(false);
  });

  it('début, fin, rendez-vous ou lieu changent l’horaire', () => {
    expect(
      scheduleChanged(before, { ...before, startsAt: '2026-12-12T15:00' }),
    ).toBe(true);
    expect(
      scheduleChanged(before, { ...before, endsAt: '2026-12-12T16:00' }),
    ).toBe(true);
    expect(scheduleChanged(before, { ...before, meetingAt: null })).toBe(true);
    expect(scheduleChanged(before, { ...before, location: 'Pau' })).toBe(true);
  });
});

describe('parseInvitationInput', () => {
  it('un corps sans champ d’invitation laisse tout absent et garde les réponses', () => {
    expect(parseInvitationInput({})).toEqual({
      leadDays: undefined,
      mode: undefined,
      inviteeIds: [],
      responses: 'keep',
    });
  });

  it('lit les quatre champs', () => {
    expect(
      parseInvitationInput({
        inviteLeadDays: 3,
        inviteesMode: 'selection',
        inviteeIds: ['a', 'b', 'a'],
        responses: 'reset',
      }),
    ).toEqual({
      leadDays: 3,
      mode: 'selection',
      inviteeIds: ['a', 'b'],
      responses: 'reset',
    });
  });

  it('refuse un délai, un mode, une liste ou un choix invalides', () => {
    expect(parseInvitationInput({ inviteLeadDays: 366 })).toBeNull();
    expect(parseInvitationInput({ inviteLeadDays: 1.5 })).toBeNull();
    expect(parseInvitationInput({ responses: 'x' })).toBeNull();
    expect(parseInvitationInput({ inviteesMode: 'all' })).toBeNull();
    expect(parseInvitationInput({ inviteeIds: [1] })).toBeNull();
    expect(parseInvitationInput(null)).toBeNull();
  });
});
