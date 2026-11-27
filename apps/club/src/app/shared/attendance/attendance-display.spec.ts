import {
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

describe('attendanceStatusLabel', () => {
  it('ajoute le qualificatif au libellé du statut', () => {
    expect(attendanceStatusLabel('present', 'Joueur')).toBe('Présent · Joueur');
    expect(attendanceStatusLabel('to-answer', 'Léo')).toBe('À répondre · Léo');
    expect(attendanceStatusLabel('absent')).toBe('Absent');
  });
});
