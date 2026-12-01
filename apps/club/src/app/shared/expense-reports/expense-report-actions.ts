import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import {
  EMPTY,
  catchError,
  defaultIfEmpty,
  defer,
  finalize,
  forkJoin,
  from,
  map,
  of,
  switchMap,
  tap,
  type Observable,
} from 'rxjs';
import { apiErrorCode } from '../../core/http/api-error';
import {
  clubToday,
  EXPENSE_ERROR_CODES,
  type ExpenseReportDetailDto,
  type ExpenseReportDto,
  type ExpenseReportsResponse,
  type ExpenseScope,
  type ExpenseState,
} from '@pumas/shared-contracts';
import { ExpenseReportsService } from '../../core/expense-reports/expense-reports.service';
import { openConfirmDialog } from '../dialog/confirm-dialog';
import { SnackService } from '../snack-bar/snack.service';
import { openExpenseDetailDialog } from './expense-report-detail-dialog';
import { openExpenseReportDialog } from './expense-report-dialog';
import { expenseReportDeleteConfirmation } from './expense-report-delete-confirmation';
import { expenseFailureMessage } from './expense-messages';
import type { ArchiveTicket } from './export/expense-report-archive';

const SNACK_DURATION_MS = 4000;
const REVOKE_DELAY_MS = 10_000;
const EXPORT_FAILED_MESSAGE = 'Export impossible, réessayez plus tard.';

/**
 * Actions on an expense report shared by the list and the detail dialog:
 * each reports its outcome in the snack-bar.
 */
@Injectable({ providedIn: 'root' })
export class ExpenseReportActions {
  private readonly reports = inject(ExpenseReportsService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);
  private readonly document = inject(DOCUMENT);

  private readonly exporting = signal<string | null>(null);
  /** Id of the report being exported, `null` when no export runs. */
  readonly exportingId = this.exporting.asReadonly();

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
        if (apiErrorCode(err) === EXPENSE_ERROR_CODES.EXPENSE_REPORT_NOT_FOUND)
          onGone();
        return EMPTY;
      }),
    );
  }

  /**
   * Opens the detail of a report. Emits what the list must do next: reload
   * (`changed`, even when the user went on to edit) and/or open the form on
   * the loaded `detail` (the user chose to edit; a failed load is shown,
   * `detail` is `null` and `onGone` runs for a vanished report).
   */
  openDetail(
    report: ExpenseReportDto,
    scope: ExpenseScope,
    compact: boolean,
    onGone: () => void,
  ): Observable<{
    changed: boolean;
    detail: ExpenseReportDetailDto | null;
  }> {
    return openExpenseDetailDialog(this.dialog, compact, {
      report,
      scope,
    }).pipe(
      switchMap((result) =>
        result.edit
          ? this.loadForEdit(report.id, onGone).pipe(
              map((detail) => ({ changed: result.changed, detail })),
              defaultIfEmpty({ changed: result.changed, detail: null }),
            )
          : of({ changed: result.changed, detail: null }),
      ),
    );
  }

  /** Opens the form (new report, or `report` to edit); emits when saved. */
  openForm(
    scope: ExpenseScope,
    compact: boolean,
    list: ExpenseReportsResponse | null,
    report: ExpenseReportDetailDto | null,
  ): Observable<boolean> {
    return openExpenseReportDialog(this.dialog, compact, {
      scope,
      teams: list?.teams ?? [],
      report,
      storageFull: list?.ticketStorageFull ?? false,
    });
  }

  /**
   * Builds the report's archive (PDF and tickets) in the browser, downloads
   * it, then records the export date; emits the updated report. Any failure
   * is shown and nothing is emitted (the export date is not recorded).
   */
  export(id: string): Observable<ExpenseReportDetailDto> {
    return defer(() => {
      this.exporting.set(id);
      return this.reports.get(id).pipe(
        switchMap((report) => this.archive(report)),
        tap(({ fileName, bytes }) => this.download(fileName, bytes)),
        switchMap(() => this.reports.markExported(id)),
        tap(() => this.success('Archive téléchargée.')),
        catchError(() => {
          this.snack.show({
            kind: 'error',
            message: EXPORT_FAILED_MESSAGE,
            closable: true,
            duration: SNACK_DURATION_MS,
          });
          return EMPTY;
        }),
        // Another export may have started since: it keeps the indicator.
        finalize(() => this.exporting.update((v) => (v === id ? null : v))),
      );
    });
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

  /** Fetches every ticket, then zips them with the PDF (module on demand). */
  private archive(
    report: ExpenseReportDetailDto,
  ): Observable<{ fileName: string; bytes: Uint8Array }> {
    const tickets = report.tickets.map((ticket) =>
      this.reports.ticketBytes(report.id, ticket.id).pipe(
        map((buffer) => ({
          format: ticket.format,
          bytes: new Uint8Array(buffer),
        })),
      ),
    );
    return (tickets.length === 0 ? of([]) : forkJoin(tickets)).pipe(
      switchMap((files) => from(this.zip(report, files))),
    );
  }

  /** jsPDF, fflate and the fonts stay out of the initial bundle (DT-022). */
  private async zip(
    report: ExpenseReportDetailDto,
    tickets: readonly ArchiveTicket[],
  ): Promise<{ fileName: string; bytes: Uint8Array }> {
    const { expenseReportArchive } =
      await import('./export/expense-report-archive');
    return expenseReportArchive(report, tickets, clubToday());
  }

  private download(fileName: string, bytes: Uint8Array): void {
    const url = URL.createObjectURL(
      new Blob([bytes as BlobPart], { type: 'application/zip' }),
    );
    const link = this.document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    // Released later: some browsers still read the blob after `click()`.
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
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
