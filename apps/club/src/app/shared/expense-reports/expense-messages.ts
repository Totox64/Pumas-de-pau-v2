import {
  EXPENSE_ERROR_CODES,
  EXPENSE_TICKET_FORMATS,
  EXPENSE_TICKET_MAX_BYTES,
  expenseTicketFormatOf,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';
import { GENERIC_FAILURE } from '../dialog/confirm-dialog';

export const STORAGE_FULL_MESSAGE =
  'Stockage des tickets plein : prévenez le bureau.';
export const LOAD_FAILED_MESSAGE =
  'Chargement des notes impossible, réessayez plus tard.';
export const TICKETS_MAX_MESSAGE = '10 tickets au plus';
export const LINES_MAX_MESSAGE = '50 dépenses au plus';

const TOO_LARGE = 'Ce fichier dépasse 5 Mo.';
const TYPE_REJECTED = 'Format refusé. Formats admis : JPEG, PNG, WebP, PDF.';
const EMPTY = 'Ce fichier est vide.';

const FAILURES: Readonly<Record<string, string>> = {
  EXPENSE_REPORT_NOT_FOUND: "Cette note n'existe plus.",
  EXPENSE_REPORT_PAID: "Cette note est payée : elle n'est plus modifiable.",
  TEAM_FORBIDDEN: 'Vous ne coachez pas cette équipe.',
  VALIDATION_ERROR: 'Note invalide : vérifiez les champs.',
  EXPENSE_TICKET_TOO_LARGE: TOO_LARGE,
  EXPENSE_TICKET_TYPE_REJECTED: TYPE_REJECTED,
  EXPENSE_TICKET_CONTENT_REJECTED:
    'Le contenu du fichier ne correspond pas à son format.',
  EXPENSE_TICKET_LIMIT_REACHED: '10 tickets au plus.',
  STORAGE_FULL: STORAGE_FULL_MESSAGE,
  STORAGE_UNAVAILABLE: 'Les tickets sont indisponibles, réessayez plus tard.',
};

/** `TEAM_FORBIDDEN` on a Club note: someone else filed it. */
const CLUB_FORBIDDEN = 'Seul le déposant peut rattacher cette note au Club.';

/**
 * Message of a refused expense report operation; generic when unknown.
 * `club`: the note sent was attached to the Club.
 */
export function expenseFailureMessage(
  err: unknown,
  context: { club?: boolean } = {},
): string {
  const code = apiErrorCode(err);
  if (context.club && code === EXPENSE_ERROR_CODES.TEAM_FORBIDDEN) {
    return CLUB_FORBIDDEN;
  }
  return (code !== undefined && FAILURES[code]) || GENERIC_FAILURE;
}

/** Refusal of a chosen ticket file (format, size, empty), or null. */
export function ticketFileError(file: File): string | null {
  if (expenseTicketFormatOf(file.name) === null) return TYPE_REJECTED;
  if (file.size > EXPENSE_TICKET_MAX_BYTES) return TOO_LARGE;
  if (file.size === 0) return EMPTY;
  return null;
}

/** `accept` of the ticket pickers: admitted extensions and MIME types. */
export const TICKET_ACCEPT = [
  ...EXPENSE_TICKET_FORMATS.flatMap((format) =>
    format === 'jpg' ? ['.jpg', '.jpeg'] : [`.${format}`],
  ),
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
].join(',');
