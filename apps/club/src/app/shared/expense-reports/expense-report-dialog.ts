import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import type { ErrorStateMatcher } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  type MatDialog,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltip } from '@angular/material/tooltip';
import {
  catchError,
  concat,
  concatMap,
  from,
  of,
  map,
  tap,
  throwError,
  type Observable,
  type Subscription,
} from 'rxjs';
import {
  EXPENSE_ERROR_CODES,
  EXPENSE_LINES_MAX,
  EXPENSE_TEXT_MAX,
  EXPENSE_TICKETS_MAX,
  euroInputValue,
  expenseTicketFormatOf,
  formatEuros,
  parseEuroAmount,
  type ExpenseFormOptionsResponse,
  type ExpenseLineDto,
  type ExpensePayeeGroup,
  type ExpenseReportDetailDto,
  type ExpenseReportInput,
  type ExpenseScope,
  type ExpenseTicketDto,
  type ExpenseType,
  type NamedRefDto,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorCode } from '../../core/http/api-error';
import { ExpenseReportsService } from '../../core/expense-reports/expense-reports.service';
import type { DialogAction, DialogCancelAction } from '../dialog/dialog-action';
import { frameDialogConfig } from '../dialog/dialog-config';
import { DialogFrame, DialogNote } from '../dialog/dialog-frame';
import { SnackService } from '../snack-bar/snack.service';
import { CLUB_ATTACHMENT_LABEL, matchOptionLabel } from './expense-display';
import {
  LINES_MAX_MESSAGE,
  STORAGE_FULL_MESSAGE,
  TICKETS_MAX_MESSAGE,
  TICKET_ACCEPT,
  expenseFailureMessage,
  ticketFileError,
} from './expense-messages';
import { reduceImage } from './image-reduction';

export interface ExpenseReportDialogData {
  readonly scope: ExpenseScope;
  readonly teams: readonly NamedRefDto[];
  /** The note to modify; `null` to file a new one. */
  readonly report: ExpenseReportDetailDto | null;
  readonly storageFull: boolean;
}

/** Choice of the payee select besides a user id. */
const OTHER_PAYEE = 'other';
/** Choice of the team select besides a team id: the note is a Club note. */
const CLUB_CHOICE = 'club';
/** Id of the originals warning, which describes the dialog. */
const ORIGINALS_WARNING_ID = 'expense-originals-warning';

const LINE_TYPES: readonly { value: ExpenseType | ''; label: string }[] = [
  { value: '', label: 'Choisir…' },
  { value: 'toll', label: 'Autoroute' },
  { value: 'rental', label: 'Location' },
  { value: 'fuel', label: 'Essence' },
  { value: 'hotel', label: 'Hôtel' },
  { value: 'other', label: 'Autre…' },
];

const PAYEE_GROUPS: readonly { group: ExpensePayeeGroup; label: string }[] = [
  { group: 'coaches', label: 'Coachs' },
  { group: 'players', label: 'Joueurs' },
  { group: 'parents', label: 'Parents' },
  { group: 'accounts', label: 'Tous les comptes majeurs' },
];

/** A ticket of the form: saved on the server (`savedId`) or still to send (`file`). */
interface TicketItem {
  readonly key: string;
  readonly name: string;
  readonly pdf: boolean;
  readonly savedId: string | null;
  readonly file: File | null;
}

/** Required text: blank (spaces only) counts as missing, as on the server. */
function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() === '' ? { required: true } : null;
}

/** `amount` when unreadable; `required` when 0 (an amount is strictly positive). */
function amountValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  const cents = parseEuroAmount(control.value);
  if (cents === null) return { amount: true };
  return cents > 0 ? null : { required: true };
}

const savedTicket = (t: ExpenseTicketDto): TicketItem => ({
  key: `saved-${t.id}`,
  name: t.fileName,
  pdf: t.format === 'pdf',
  savedId: t.id,
  file: null,
});

/**
 * Files or modifies an expense report (design screen 02): trip, expense
 * lines with a live total, tickets. The team field ends with the Club entry
 * (bureau, or a coach creating a note or modifying one they filed): a Club
 * note has a purpose instead of a match and an optional place. Saving writes
 * the note first (`POST`, then `PUT` as soon as its id is known), then
 * removes and uploads the tickets one by one, stopping at the first failure:
 * the note stays saved, the dialog stays open on it and a new « Enregistrer »
 * resumes. Closes with `true` whenever a note was created or modified.
 */
@Component({
  selector: 'app-expense-report-dialog',
  imports: [
    ReactiveFormsModule,
    DialogFrame,
    DialogNote,
    MatButtonModule,
    MatDividerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatTooltip,
  ],
  templateUrl: './expense-report-dialog.html',
  styleUrl: './expense-report-dialog.scss',
})
export class ExpenseReportDialog {
  protected readonly data = inject<ExpenseReportDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<ExpenseReportDialog, boolean>>(MatDialogRef);
  private readonly api = inject(ExpenseReportsService);
  private readonly snack = inject(SnackService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly meId = inject(AuthService).currentUser()?.id ?? null;

  protected readonly lineTypes = LINE_TYPES;
  protected readonly textMax = EXPENSE_TEXT_MAX;
  protected readonly ticketsMax = EXPENSE_TICKETS_MAX;
  protected readonly ticketAccept = TICKET_ACCEPT;
  protected readonly linesMaxMessage = LINES_MAX_MESSAGE;
  protected readonly originalsWarningId = ORIGINALS_WARNING_ID;
  protected readonly matchLabel = matchOptionLabel;
  protected readonly clubChoice = CLUB_CHOICE;
  protected readonly clubLabel = CLUB_ATTACHMENT_LABEL;
  /** « Montant invalide » only for an unreadable amount, as soon as typed. */
  protected readonly amountMatcher: ErrorStateMatcher = {
    isErrorState: (control) => !!control?.hasError('amount'),
  };

  private readonly report = this.data.report;
  /** Id of the saved note: known in modification, or once created. */
  private readonly reportId = signal(this.report?.id ?? null);
  /** A note was created or modified during this dialog. */
  private changed = false;

  protected readonly teams: readonly NamedRefDto[] = this.listedTeams();
  /** A coach attaches to the Club only their own notes (the server checks). */
  protected readonly clubOffered =
    this.data.scope === 'bureau' ||
    this.report === null ||
    this.report.createdById === this.meId;

  protected readonly form = this.fb.group({
    teamId: [this.initialTeamId(), Validators.required],
    eventId: [this.report?.match?.id ?? ''],
    purpose: this.fb.control(
      {
        value: this.report?.purpose ?? '',
        disabled: this.initialTeamId() !== CLUB_CHOICE,
      },
      [Validators.required, notBlank],
    ),
    place: [this.report?.place ?? '', [Validators.required, notBlank]],
    tripDate: [this.report?.tripDate ?? '', Validators.required],
    payee: [this.initialPayee(), Validators.required],
    payeeName: this.fb.control(
      {
        value: this.report?.payeeUserId === null ? this.report.payeeName : '',
        disabled: this.initialPayee() !== OTHER_PAYEE,
      },
      [Validators.required, notBlank],
    ),
    lines: this.fb.array(
      this.report
        ? this.report.lines.map((l) => this.lineGroup(l))
        : [this.lineGroup()],
    ),
  });

  private readonly formValue = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );
  private readonly formStatus = toSignal(this.form.statusChanges, {
    initialValue: this.form.status,
  });

  private readonly options = signal<ExpenseFormOptionsResponse | null>(null);
  private optionsLoad: Subscription | null = null;

  protected readonly tickets = signal<readonly TicketItem[]>(
    (this.report?.tickets ?? []).map(savedTicket),
  );
  /** Saved tickets removed in the form, deleted on save. */
  private removedTicketIds: readonly string[] = [];
  private nextTicketKey = 0;

  protected readonly saving = signal(false);
  /**
   * A chosen photo is being reduced: its tile is not there yet, so saving
   * would leave it out while announcing the note saved.
   */
  protected readonly processingTicket = signal(false);
  protected readonly banner = signal<string | null>(null);
  protected readonly ticketError = signal<string | null>(null);

  protected readonly title = computed(() =>
    this.reportId() === null ? 'Nouvelle note' : 'Modifier la note',
  );
  protected readonly club = computed(
    () => this.formValue().teamId === CLUB_CHOICE,
  );
  protected readonly lineCount = computed(() => this.formValue().lines.length);
  protected readonly linesFull = computed(
    () => this.lineCount() >= EXPENSE_LINES_MAX,
  );
  /** Unreadable amounts count as 0: the total never breaks. */
  protected readonly total = computed(() =>
    formatEuros(
      this.formValue().lines.reduce(
        (sum, l) => sum + (parseEuroAmount(l.amount) ?? 0),
        0,
      ),
    ),
  );

  /** The note's own match stays listed once outside the window of the options. */
  protected readonly matches = computed(() => {
    const list = this.options()?.matches ?? [];
    const own = this.report?.match;
    return own &&
      this.formValue().teamId === this.report?.teamId &&
      !list.some((m) => m.id === own.id)
      ? [...list, own]
      : list;
  });

  protected readonly payeeGroups = computed(() => {
    const payees = this.options()?.payees ?? [];
    return PAYEE_GROUPS.map(({ group, label }) => ({
      label,
      people: payees
        .filter((p) => p.group === group)
        .map((p) => ({
          id: p.userId,
          name: `${p.firstName} ${p.lastName}${p.userId === this.meId ? ' (vous)' : ''}`,
        })),
    })).filter((g) => g.people.length > 0);
  });

  protected readonly addTicketReason = computed(() => {
    if (this.tickets().length >= EXPENSE_TICKETS_MAX) {
      return TICKETS_MAX_MESSAGE;
    }
    return this.data.storageFull ? STORAGE_FULL_MESSAGE : null;
  });

  protected readonly cancelAction = computed<DialogCancelAction>(() => ({
    disabled: this.saving(),
    run: () => this.cancel(),
  }));
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: 'Enregistrer',
    testId: 'save',
    disabled:
      this.formStatus() !== 'VALID' || this.saving() || this.processingTicket(),
    busy: this.saving() || this.processingTicket(),
    run: () => this.save(),
  }));

  constructor() {
    const c = this.form.controls;
    c.teamId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((teamId) => this.teamChanged(teamId));
    c.eventId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((eventId) => this.matchChanged(eventId));
    c.payee.valueChanges.pipe(takeUntilDestroyed()).subscribe((payee) => {
      if (payee === OTHER_PAYEE) c.payeeName.enable();
      else c.payeeName.disable();
    });
    this.applyAttachment(c.teamId.value);
    this.loadOptions(c.teamId.value);
  }

  protected get lines() {
    return this.form.controls.lines;
  }

  protected addLine(tooltip: MatTooltip): void {
    if (this.linesFull()) {
      tooltip.show();
      return;
    }
    this.lines.push(this.lineGroup());
  }

  protected removeLine(index: number): void {
    this.lines.removeAt(index);
  }

  protected pickTicket(picker: HTMLInputElement, tooltip: MatTooltip): void {
    if (this.addTicketReason()) {
      tooltip.show();
      return;
    }
    picker.click();
  }

  /** Photos are reduced before the checks; a PDF is checked as is. */
  protected async ticketChosen(picker: HTMLInputElement): Promise<void> {
    const chosen = picker.files?.[0];
    picker.value = '';
    if (!chosen) return;
    const format = expenseTicketFormatOf(chosen.name);
    let file = chosen;
    if (format !== null && format !== 'pdf') {
      this.processingTicket.set(true);
      try {
        file = await reduceImage(chosen);
      } finally {
        this.processingTicket.set(false);
      }
    }
    const error = ticketFileError(file);
    this.ticketError.set(error);
    if (error !== null || this.tickets().length >= EXPENSE_TICKETS_MAX) return;
    const item: TicketItem = {
      key: `new-${this.nextTicketKey++}`,
      name: file.name,
      pdf: format === 'pdf',
      savedId: null,
      file,
    };
    this.tickets.update((list) => [...list, item]);
  }

  protected removeTicket(item: TicketItem): void {
    const savedId = item.savedId;
    if (savedId !== null) {
      this.removedTicketIds = [...this.removedTicketIds, savedId];
    }
    this.tickets.update((list) => list.filter((t) => t.key !== item.key));
  }

  protected save(): void {
    if (this.form.invalid || this.saving() || this.processingTicket()) return;
    this.banner.set(null);
    this.saving.set(true);
    const input = this.input();
    const id = this.reportId();
    (id === null ? this.api.create(input) : this.api.update(id, input))
      .pipe(
        concatMap((saved) => {
          this.reportId.set(saved.id);
          this.changed = true;
          return this.syncTickets(saved.id);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        error: (err: unknown) => {
          this.saving.set(false);
          this.banner.set(
            expenseFailureMessage(err, { club: input.teamId === null }),
          );
        },
        complete: () => {
          this.snack.show({
            kind: 'success',
            message: 'Note de frais enregistrée.',
            closable: true,
            duration: 4000,
          });
          this.ref.close(true);
        },
      });
  }

  protected cancel(): void {
    this.ref.close(this.changed);
  }

  /** Removals, then uploads, one request at a time; each success is kept. */
  private syncTickets(reportId: string): Observable<unknown> {
    const removals = this.removedTicketIds;
    const uploads = this.tickets().filter((t) => t.file !== null);
    return concat(
      from(removals).pipe(
        concatMap((ticketId) =>
          this.api.removeTicket(reportId, ticketId).pipe(
            // Already deleted elsewhere: nothing left to remove.
            catchError((err: unknown) =>
              apiErrorCode(err) === EXPENSE_ERROR_CODES.EXPENSE_TICKET_NOT_FOUND
                ? of(undefined)
                : throwError(() => err),
            ),
            tap(() => {
              this.removedTicketIds = this.removedTicketIds.filter(
                (id) => id !== ticketId,
              );
            }),
          ),
        ),
      ),
      from(uploads).pipe(
        concatMap((item) =>
          this.api
            .addTicket(reportId, item.file as File)
            .pipe(
              tap((saved) =>
                this.tickets.update((list) =>
                  list.map((t) =>
                    t.key === item.key
                      ? { ...savedTicket(saved), key: t.key }
                      : t,
                  ),
                ),
              ),
            ),
        ),
      ),
    );
  }

  private input(): ExpenseReportInput {
    const v = this.form.getRawValue();
    const other = v.payee === OTHER_PAYEE;
    const club = v.teamId === CLUB_CHOICE;
    return {
      teamId: club ? null : v.teamId,
      place: v.place.trim() || null,
      purpose: club ? v.purpose.trim() : null,
      tripDate: v.tripDate,
      eventId: club ? null : v.eventId || null,
      payeeUserId: other ? null : v.payee,
      payeeName: other ? v.payeeName.trim() : null,
      lines: v.lines.map((l): ExpenseLineDto => ({
        type: l.type as ExpenseType,
        otherLabel: l.type === 'other' ? l.otherLabel.trim() : null,
        amountCents: parseEuroAmount(l.amount) ?? 0,
        comment: l.comment.trim() || null,
      })),
    };
  }

  private lineGroup(line?: ExpenseLineDto) {
    const type: ExpenseType | '' = line?.type ?? '';
    const group = this.fb.group({
      type: [type, Validators.required],
      otherLabel: this.fb.control(
        { value: line?.otherLabel ?? '', disabled: type !== 'other' },
        [Validators.required, notBlank],
      ),
      amount: [
        line ? euroInputValue(line.amountCents) : '',
        [Validators.required, amountValidator],
      ],
      comment: [line?.comment ?? ''],
    });
    const otherLabel = group.controls.otherLabel;
    group.controls.type.valueChanges.subscribe((t) => {
      if (t === 'other') otherLabel.enable();
      else otherLabel.disable();
    });
    return group;
  }

  /** The note's own team stays listed once out of the scope's teams. */
  private listedTeams(): readonly NamedRefDto[] {
    const id = this.report?.teamId ?? null;
    if (id === null || this.data.teams.some((t) => t.id === id)) {
      return this.data.teams;
    }
    return [...this.data.teams, { id, name: this.report?.teamName ?? '' }];
  }

  private initialTeamId(): string {
    if (this.report) return this.report.teamId ?? CLUB_CHOICE;
    const [only, ...others] = this.data.teams;
    if (only) return others.length === 0 ? only.id : '';
    return CLUB_CHOICE;
  }

  private initialPayee(): string {
    if (this.report) return this.report.payeeUserId ?? OTHER_PAYEE;
    return this.data.scope === 'coach' ? (this.meId ?? '') : '';
  }

  /** Clears the match and, for a coach, puts the coach back as the payee. */
  private teamChanged(teamId: string): void {
    const c = this.form.controls;
    c.eventId.setValue('');
    if (this.data.scope === 'coach') c.payee.setValue(this.meId ?? '');
    this.applyAttachment(teamId);
    this.loadOptions(teamId);
  }

  /**
   * Club: optional place, required purpose, no match. Team: required place,
   * the purpose cleared and left out.
   */
  private applyAttachment(teamId: string): void {
    const c = this.form.controls;
    if (teamId === CLUB_CHOICE) {
      c.place.clearValidators();
      c.purpose.enable();
      c.eventId.setValue('');
    } else {
      c.place.setValidators([Validators.required, notBlank]);
      c.purpose.setValue('');
      c.purpose.disable();
    }
    c.place.updateValueAndValidity();
  }

  /** Pre-fills place and date, which stay editable; « Aucun match » keeps them. */
  private matchChanged(eventId: string): void {
    const match = this.matches().find((m) => m.id === eventId);
    if (!match) return;
    if (match.location) this.form.controls.place.setValue(match.location);
    this.form.controls.tripDate.setValue(match.startsAt.slice(0, 10));
  }

  private loadOptions(teamId: string): void {
    this.optionsLoad?.unsubscribe();
    this.options.set(null);
    if (teamId === '') return;
    this.optionsLoad = this.api
      .formOptions(teamId === CLUB_CHOICE ? null : teamId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => {
          this.options.set(options);
          this.keepPayeeListed(options);
        },
        error: (err: unknown) => this.banner.set(expenseFailureMessage(err)),
      });
  }

  /**
   * A payee no longer offered (account deleted, left the team) opens as
   * « Autre personne… » with the name the note carries.
   */
  private keepPayeeListed(options: ExpenseFormOptionsResponse): void {
    const c = this.form.controls;
    const payee = c.payee.value;
    if (
      payee === '' ||
      payee === OTHER_PAYEE ||
      options.payees.some((p) => p.userId === payee)
    ) {
      return;
    }
    c.payee.setValue(OTHER_PAYEE);
    c.payeeName.setValue(
      this.report?.payeeUserId === payee ? this.report.payeeName : '',
    );
  }
}

/** Opens {@link ExpenseReportDialog}; emits `true` when a note was saved. */
export function openExpenseReportDialog(
  dialog: MatDialog,
  compact: boolean,
  data: ExpenseReportDialogData,
): Observable<boolean> {
  return dialog
    .open<ExpenseReportDialog, ExpenseReportDialogData, boolean>(
      ExpenseReportDialog,
      {
        ...frameDialogConfig(compact, '560px'),
        data,
        disableClose: true,
        autoFocus: 'first-tabbable',
        // Read on opening: focus skips the warning, which decides the refund.
        ariaDescribedBy: ORIGINALS_WARNING_ID,
      },
    )
    .afterClosed()
    .pipe(map((saved) => saved === true));
}
