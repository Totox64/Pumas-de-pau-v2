import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { EMPTY, catchError, tap, type Observable } from 'rxjs';
import { apiErrorCode } from '../../core/http/api-error';
import type {
  ExpenseReportDetailDto,
  ExpenseReportDto,
  ExpenseState,
} from '@pumas/shared-contracts';
import { ExpenseReportsService } from '../../core/expense-reports/expense-reports.service';
import { openConfirmDialog } from '../dialog/confirm-dialog';
import { SnackService } from '../snack-bar/snack.service';
import { expenseReportDeleteConfirmation } from './expense-report-delete-confirmation';
import { expenseFailureMessage } from './expense-messages';

const SNACK_DURATION_MS = 4000;

/**
 * Actions on an expense report shared by the list and the detail dialog:
 * each reports its outcome in the snack-bar.
 */
@Injectable({ providedIn: 'root' })
export class ExpenseReportActions {
  private readonly reports = inject(ExpenseReportsService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);

  /** Emits the updated report; a failure is shown and nothing is emitted. */
  pay(id: string): Observable<ExpenseReportDetailDto> {
    return this.changeState(id, 'paid', 'Note marquée payée.');
  }

  unpay(id: string): Observable<ExpenseReportDetailDto> {
    return this.changeState(id, 'unpaid', 'Note repassée à non payé.');
  }

  /**
   * Loads the report to edit. A failure is shown and nothing is emitted;
   * `onGone` runs when the report no longer exists (the caller reloads its list).
   */
  loadForEdit(
    id: string,
    onGone: () => void,
  ): Observable<ExpenseReportDetailDto> {
    return this.reports.get(id).pipe(
      catchError((err: unknown) => {
        this.fail(err);
        if (apiErrorCode(err) === 'EXPENSE_REPORT_NOT_FOUND') onGone();
        return EMPTY;
      }),
    );
  }

  /** Asks, then deletes; emits whether the report is gone. */
  confirmDelete(report: ExpenseReportDto): Observable<boolean> {
    return openConfirmDialog(
      this.dialog,
      expenseReportDeleteConfirmation(report, () =>
        this.reports.remove(report.id),
      ),
    ).pipe(
      tap((deleted) => {
        if (deleted) this.success('Note de frais supprimée.');
      }),
    );
  }

  private changeState(
    id: string,
    state: ExpenseState,
    message: string,
  ): Observable<ExpenseReportDetailDto> {
    return this.reports.setState(id, state).pipe(
      tap(() => this.success(message)),
      catchError((err: unknown) => {
        this.fail(err);
        return EMPTY;
      }),
    );
  }

  private fail(err: unknown): void {
    this.snack.show({
      kind: 'error',
      message: expenseFailureMessage(err),
      closable: true,
      duration: SNACK_DURATION_MS,
    });
  }

  private success(message: string): void {
    this.snack.show({
      kind: 'success',
      message,
      closable: true,
      duration: SNACK_DURATION_MS,
    });
  }
}
