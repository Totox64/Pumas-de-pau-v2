import {
  EXPENSE_TYPES,
  EXPENSE_TYPE_LABELS,
  expenseLineLabel,
  expenseReportLabel,
  expenseTotal,
  expenseTypeTotals,
  formatAmount,
  formatEuros,
  type ExpenseReportDetailDto,
} from '@pumas/shared-contracts';
import {
  EXPENSE_STATE_LABELS,
  formatDay,
  formatInstantDay,
  formatLongDay,
  matchLabel,
} from '../expense-display';

/** Texts of the exported note, in reading order; amounts without the sign. */
export interface ExpensePdfModel {
  readonly exportedOn: string;
  readonly title: string;
  readonly date: string;
  readonly stateLabel: string;
  readonly paid: boolean;
  readonly fields: readonly { label: string; value: string }[];
  readonly rows: readonly {
    n: string;
    type: string;
    comment: string;
    amount: string;
  }[];
  readonly totals: readonly { label: string; value: string }[];
  readonly grandTotal: string;
  readonly totalLabel: string;
}

/** What the PDF of `report` shows, exported on `exportedOn` (club date). */
export function expensePdfModel(
  report: ExpenseReportDetailDto,
  exportedOn: string,
): ExpensePdfModel {
  const paid = report.state === 'paid';
  const byType = expenseTypeTotals(report.lines);
  const total = expenseTotal(report.lines);
  return {
    exportedOn: formatDay(exportedOn),
    title: expenseReportLabel(report),
    date: formatLongDay(report.tripDate),
    stateLabel: EXPENSE_STATE_LABELS[report.state],
    paid,
    fields: [
      { label: 'Personne à rembourser', value: report.payeeName },
      { label: 'Lieu', value: report.place },
      {
        label: 'Déposée',
        value: `par ${report.createdByName}, le ${formatInstantDay(report.createdAt)}`,
      },
      { label: 'Match', value: matchLabel(report) },
      {
        label: 'Paiement',
        value:
          paid && report.paidOn !== null
            ? `Payée le ${formatDay(report.paidOn)}`
            : 'Non payée',
      },
      { label: 'Tickets joints', value: String(report.tickets.length) },
    ],
    rows: report.lines.map((line, i) => ({
      n: String(i + 1),
      type: expenseLineLabel(line),
      comment: line.comment ?? '',
      amount: formatAmount(line.amountCents),
    })),
    totals: EXPENSE_TYPES.map((type) => ({
      label: EXPENSE_TYPE_LABELS[type],
      value: byType[type] === 0 ? '—' : formatAmount(byType[type]),
    })),
    grandTotal: formatAmount(total),
    totalLabel: formatEuros(total),
  };
}
