import { HttpErrorResponse } from '@angular/common/http';
import { GENERIC_FAILURE } from '../dialog/confirm-dialog';
import {
  LINES_MAX_MESSAGE,
  STORAGE_FULL_MESSAGE,
  TICKETS_MAX_MESSAGE,
  TICKET_ACCEPT,
  expenseFailureMessage,
  ticketFileError,
} from './expense-messages';

const apiError = (code: string): HttpErrorResponse =>
  new HttpErrorResponse({
    status: 409,
    error: { error: { code, message: 'x' } },
  });

const fileOf = (name: string, size: number): File => {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('expenseFailureMessage', () => {
  it.each([
    ['EXPENSE_REPORT_NOT_FOUND', "Cette note n'existe plus."],
    [
      'EXPENSE_REPORT_PAID',
      "Cette note est payée : elle n'est plus modifiable.",
    ],
    ['TEAM_FORBIDDEN', 'Vous ne coachez pas cette équipe.'],
    ['VALIDATION_ERROR', 'Note invalide : vérifiez les champs.'],
    ['EXPENSE_TICKET_TOO_LARGE', 'Ce fichier dépasse 5 Mo.'],
    [
      'EXPENSE_TICKET_TYPE_REJECTED',
      'Format refusé. Formats admis : JPEG, PNG, WebP, PDF.',
    ],
    [
      'EXPENSE_TICKET_CONTENT_REJECTED',
      'Le contenu du fichier ne correspond pas à son format.',
    ],
    ['EXPENSE_TICKET_LIMIT_REACHED', '10 tickets au plus.'],
    ['STORAGE_FULL', STORAGE_FULL_MESSAGE],
    [
      'STORAGE_UNAVAILABLE',
      'Les tickets sont indisponibles, réessayez plus tard.',
    ],
  ])('traduit %s', (code, message) => {
    expect(expenseFailureMessage(apiError(code))).toBe(message);
  });

  it('TEAM_FORBIDDEN sur une note Club : seul le déposant peut la rattacher au Club', () => {
    expect(expenseFailureMessage(apiError('TEAM_FORBIDDEN'), {})).toBe(
      'Vous ne coachez pas cette équipe.',
    );
    expect(
      expenseFailureMessage(apiError('TEAM_FORBIDDEN'), { club: false }),
    ).toBe('Vous ne coachez pas cette équipe.');
    expect(
      expenseFailureMessage(apiError('TEAM_FORBIDDEN'), { club: true }),
    ).toBe('Seul le déposant peut rattacher cette note au Club.');
    expect(
      expenseFailureMessage(apiError('VALIDATION_ERROR'), { club: true }),
    ).toBe('Note invalide : vérifiez les champs.');
  });

  it('retombe sur le message générique pour un code inconnu ou une erreur réseau', () => {
    expect(expenseFailureMessage(apiError('WHATEVER'))).toBe(GENERIC_FAILURE);
    expect(expenseFailureMessage(new Error('offline'))).toBe(GENERIC_FAILURE);
    expect(expenseFailureMessage(undefined)).toBe(GENERIC_FAILURE);
  });
});

describe('constantes de messages', () => {
  it('reprennent les textes de la maquette', () => {
    expect(STORAGE_FULL_MESSAGE).toBe(
      'Stockage des tickets plein : prévenez le bureau.',
    );
    expect(TICKETS_MAX_MESSAGE).toBe('10 tickets au plus');
    expect(LINES_MAX_MESSAGE).toBe('50 dépenses au plus');
  });

  it('liste les extensions et types MIME admis', () => {
    for (const part of [
      '.jpg',
      '.jpeg',
      '.png',
      '.webp',
      '.pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
    ]) {
      expect(TICKET_ACCEPT.split(',')).toContain(part);
    }
  });
});

describe('ticketFileError', () => {
  it('refuse un format non admis', () => {
    expect(ticketFileError(fileOf('photo.heic', 1000))).toBe(
      'Format refusé. Formats admis : JPEG, PNG, WebP, PDF.',
    );
  });

  it('refuse un fichier trop gros', () => {
    expect(ticketFileError(fileOf('a.jpg', 5_000_001))).toBe(
      'Ce fichier dépasse 5 Mo.',
    );
  });

  it('refuse un fichier vide', () => {
    expect(ticketFileError(fileOf('a.jpg', 0))).toBe('Ce fichier est vide.');
  });

  it('accepte un JPEG de 1 Mo', () => {
    expect(ticketFileError(fileOf('a.jpg', 1_000_000))).toBeNull();
  });
});
