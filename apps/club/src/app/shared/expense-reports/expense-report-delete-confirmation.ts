import type { Observable } from 'rxjs';
import {
  EXPENSE_ERROR_CODES,
  expenseReportLabel,
  formatEuros,
  type ExpenseReportDto,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';
import type { ConfirmDialogData } from '../dialog/confirm-dialog';
import { formatDay } from './expense-display';
import { expenseFailureMessage } from './expense-messages';

function consequence(ticketCount: number): string {
  if (ticketCount === 0) return 'La note est supprimée définitivement.';
  return ticketCount === 1
    ? 'La note et son ticket sont supprimés définitivement.'
    : `La note et ses ${ticketCount} tickets sont supprimés définitivement.`;
}

/**
 * Delete confirmation of an expense report (shared dialog, DT-047). A paid
 * report never exported has no copy of its archive elsewhere: warned.
 */
export function expenseReportDeleteConfirmation(
  report: ExpenseReportDto,
  action: () => Observable<unknown>,
): ConfirmDialogData {
  const neverExported = report.state === 'paid' && report.exportedOn === null;
  return {
    tone: 'danger',
    kicker: 'Suppression',
    title: 'Supprimer la note de frais ?',
    detail: {
      heading: expenseReportLabel(report),
      lines: [
        `${formatDay(report.tripDate)} · ${formatEuros(report.totalCents)}`,
      ],
    },
    paragraphs: [consequence(report.ticketCount)],
    ...(neverExported && {
      warning:
        'Cette note payée n’a jamais été exportée : son archive n’existe nulle part ailleurs.',
    }),
    confirmLabel: 'Supprimer',
    action,
    // Already deleted elsewhere: the intent is met.
    failureMessage: (err) =>
      apiErrorCode(err) === EXPENSE_ERROR_CODES.EXPENSE_REPORT_NOT_FOUND
        ? null
        : expenseFailureMessage(err),
  };
}
