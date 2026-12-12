import {
  INVITE_ON_SAVE,
  attendanceStatusLabel,
  inviteHint,
  leadDaysLabel,
  shortClubDateTime,
} from './attendance-display';

describe('attendance-display', () => {
  it('shortClubDateTime, inviteHint, leadDaysLabel', () => {
    expect(shortClubDateTime('2026-11-21T14:00')).toBe('sam. 21 nov. à 14:00');
    expect(inviteHint('2026-12-12T14:00', 7, '2026-11-21T10:00')).toBe(
      'Invitation le sam. 5 déc. à 14:00',
    );
    expect(inviteHint('2026-12-12T14:00', 0, '2026-11-21T10:00')).toBe(
      'Invitation dès l’enregistrement',
    );
    expect(inviteHint('2026-11-25T14:00', 7, '2026-11-21T10:00')).toBe(
      'Invitation dès l’enregistrement',
    );
    expect(leadDaysLabel(7)).toBe('7 jours avant');
    expect(leadDaysLabel(1)).toBe('1 jour avant');
    expect(leadDaysLabel(0)).toBe('tout de suite');
  });
});

describe('inviteHint', () => {
  it('renvoie INVITE_ON_SAVE pour un délai 0 ou une échéance passée', () => {
    expect(INVITE_ON_SAVE).toBe('Invitation dès l’enregistrement');
    expect(inviteHint('2027-03-20T14:00', 0, '2026-12-12T10:00')).toBe(
      INVITE_ON_SAVE,
    );
    expect(inviteHint('2026-12-15T09:00', 3, '2026-12-12T10:00')).toBe(
      INVITE_ON_SAVE,
    );
  });
});

describe('attendanceStatusLabel', () => {
  it('ajoute le qualificatif au libellé du statut', () => {
    expect(attendanceStatusLabel('present', 'Joueur')).toBe('Présent · Joueur');
    expect(attendanceStatusLabel('to-answer', 'Léo')).toBe('À répondre · Léo');
    expect(attendanceStatusLabel('absent')).toBe('Absent');
  });
});
