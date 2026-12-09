import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
  type MatDialogConfig,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltip, MatTooltipModule } from '@angular/material/tooltip';
import { AUTH_ERROR_CODES, type ChildDto } from '@pumas/shared-contracts';
import {
  filter,
  map,
  tap,
  type MonoTypeOperatorFunction,
  type Observable,
} from 'rxjs';
import { apiErrorCode, isUnauthorized } from '../../core/http/api-error';
import { ChildrenService } from '../../core/profile/children.service';
import { ContactDetailsFields } from '../../shared/contact-details/contact-details-fields';
import {
  contactDetailsForm,
  parentContactsOf,
  sameContactDetails,
  toContactDetails,
} from '../../shared/contact-details/contact-details-form';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import type {
  DialogAction,
  DialogCancelAction,
} from '../../shared/dialog/dialog-action';
import { frameDialogConfig } from '../../shared/dialog/dialog-config';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { formatIsoDate } from '../../shared/officials/officials-display';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { openChildAccessDialog } from './child-access-dialog';
import {
  childAccessRemovalConfirmation,
  childDeleteConfirmation,
} from './child-confirmations';
import {
  lastBureauAdminReason,
  showStaleChild,
  staleChildOf,
  type StaleChild,
} from './child-feedback';
import { childBirthDateValidator, notBlank } from './child-validators';
import { flagField } from './server-refusal';
import type { SignedInParent } from './signed-in-parent';

export interface ChildDialogData {
  readonly child: ChildDto;
  /** The signed-in parent, first of the "Parents" zone. */
  readonly parent: SignedInParent;
}

/**
 * Close value: the child as saved (the list replaces it), `true` when the
 * list must be reloaded, `false` when nothing changed.
 */
export type ChildDialogResult = ChildDto | boolean;

/**
 * "Compte de mon enfant" dialog (design screens 03 and 10). A minor: editable
 * identity (one « Enregistrer »), access zone (each action in its own dialog),
 * read-only club information and parents, deletion in the menu. An adult
 * without access: name and birth date, « Donner l’accès » only.
 *
 * The child lives in a signal updated by each access action. A saved
 * identity closes the dialog with the child as saved, so the list replaces
 * it; otherwise it closes with `true` once anything changed on the server,
 * so the list reloads. A stale child (no longer linked, or its access
 * changed meanwhile, on any action) closes it the same way.
 */
@Component({
  selector: 'app-child-dialog',
  imports: [
    ReactiveFormsModule,
    DialogFrame,
    ContactDetailsFields,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTooltipModule,
  ],
  templateUrl: './child-dialog.html',
  styleUrl: './child-dialog.scss',
})
export class ChildDialog {
  protected readonly data = inject<ChildDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<ChildDialog, ChildDialogResult>>(MatDialogRef);
  private readonly children = inject(ChildrenService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);
  private readonly fb = inject(NonNullableFormBuilder);

  constructor() {
    // Opened with `disableClose`: Escape and backdrop clicks go through
    // `cancel()`, so every close path reports `changed` and none hides a
    // running request's outcome.
    this.ref
      .backdropClick()
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.cancel());
    this.ref
      .keydownEvents()
      .pipe(
        filter((e) => e.key === 'Escape'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.cancel());
  }

  /** Below 960 px: sub-dialogs open full screen as well. */
  private readonly compact = toSignal(
    inject(BreakpointObserver)
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected readonly child = signal(this.data.child);
  /** Something changed on the server: the close value. */
  private changed = false;
  /** A confirmation's request was refused on a stale state. */
  private stale: StaleChild | null = null;

  protected readonly saving = signal(false);
  /** Refusal without a field of its own. */
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    firstName: [this.data.child.firstName, [Validators.required, notBlank]],
    lastName: [this.data.child.lastName, [Validators.required, notBlank]],
    birthDate: [
      this.data.child.birthDate,
      [Validators.required, childBirthDateValidator],
    ],
    contactDetails: contactDetailsForm(this.fb, this.data.child.contactDetails),
  });

  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  private readonly valid = toSignal(
    this.form.statusChanges.pipe(map((status) => status === 'VALID')),
    { initialValue: this.form.valid },
  );
  /** Saved contacts coming from a parent: a contact added but not saved does not move them. */
  protected readonly parentContacts = computed(() =>
    parentContactsOf(this.child().contactDetails),
  );

  /** The typed contact details differ from the child's saved ones. */
  private readonly contactsEdited = computed(
    () =>
      !sameContactDetails(
        toContactDetails(this.value().contactDetails ?? {}),
        this.child().contactDetails ?? toContactDetails({}),
      ),
  );

  /** A field differs from the child's identity or contact details. */
  private readonly edited = computed(() => {
    const value = this.value();
    const child = this.child();
    return (
      value.firstName?.trim() !== child.firstName ||
      value.lastName?.trim() !== child.lastName ||
      value.birthDate !== child.birthDate ||
      this.contactsEdited()
    );
  });

  protected readonly meta = computed(() => {
    const child = this.child();
    return `${child.age} ans · ${child.minor ? 'Mineur' : 'Majeur'}`;
  });
  protected readonly birthDate = computed(() =>
    formatIsoDate(this.child().birthDate),
  );
  protected readonly teams = computed(() =>
    this.child()
      .teams.map((team) => team.name)
      .join(', '),
  );
  /** Last bureau admin with access: no access removal, no deletion. */
  protected readonly blockedReason = computed(() => {
    const child = this.child();
    return child.lastBureauAdmin ? lastBureauAdminReason(child) : null;
  });

  /** Cancel beside Save for a minor; an adult's sheet has no form. */
  protected readonly cancelAction = computed<DialogCancelAction | undefined>(
    () =>
      this.child().minor
        ? {
            testId: 'cancel',
            disabled: this.saving(),
            run: () => this.cancel(),
          }
        : undefined,
  );
  protected readonly primaryAction = computed<DialogAction | undefined>(() =>
    this.child().minor
      ? {
          label: 'Enregistrer',
          testId: 'save',
          disabled: !this.edited() || !this.valid() || this.saving(),
          busy: this.saving(),
          run: () => this.save(),
        }
      : undefined,
  );
  protected readonly menuActions = computed<readonly DialogAction[]>(() =>
    this.child().minor
      ? [
          {
            label: 'Supprimer le compte',
            testId: 'delete-child',
            icon: 'delete',
            danger: true,
            disabled: this.saving(),
            disabledReason: this.blockedReason(),
            run: () => this.askDelete(),
          },
        ]
      : [
          // Opens another screen: in the menu, not the primary.
          {
            label: 'Donner l’accès',
            testId: 'give-access',
            icon: 'key',
            run: () => this.openAccess('give'),
          },
        ],
  );

  /** The service, watched for a confirmation's stale state. */
  private readonly watchedChildren: Pick<
    ChildrenService,
    'remove' | 'removeAccess'
  > = {
    remove: (id) => this.children.remove(id).pipe(this.watchStale()),
    removeAccess: (id, body) =>
      this.children.removeAccess(id, body).pipe(this.watchStale()),
  };

  protected cancel(): void {
    if (!this.saving()) this.ref.close(this.changed);
  }

  protected openAccess(mode: 'give' | 'email'): void {
    openChildAccessDialog(this.dialog, this.compact(), {
      mode,
      child: this.child(),
    }).subscribe((result) => {
      if (!result) return;
      this.changed = true;
      if (result.child) this.child.set(result.child);
      else this.ref.close(true);
    });
  }

  protected askRemoveAccess(tooltip: MatTooltip): void {
    if (this.blockedReason()) {
      tooltip.show();
      return;
    }
    const child = this.child();
    openConfirmDialog(
      this.dialog,
      childAccessRemovalConfirmation(child, this.watchedChildren, (updated) => {
        this.changed = true;
        this.child.set(updated);
      }),
    ).subscribe((confirmed) => {
      if (!confirmed) return;
      if (this.stale) {
        this.closeStale(this.stale);
        return;
      }
      this.snack.show({
        kind: 'success',
        message: `Accès de ${child.firstName} retiré.`,
        duration: 4000,
      });
    });
  }

  /**
   * `contactDetails` is sent only when edited: absent leaves the stored group
   * alone (DT-070), so details entered meanwhile by the other parent or the
   * child are not overwritten by an untouched form.
   */
  protected save(): void {
    if (this.saving() || !this.edited() || this.form.invalid) return;
    const raw = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    this.children
      .update(this.child().id, {
        firstName: raw.firstName.trim(),
        lastName: raw.lastName.trim(),
        birthDate: raw.birthDate,
        ...(this.contactsEdited()
          ? { contactDetails: toContactDetails(raw.contactDetails) }
          : {}),
      })
      .subscribe({
        next: (child) => {
          this.saving.set(false);
          this.child.set(child);
          this.snack.show({
            kind: 'success',
            message: `Compte de ${child.firstName} enregistré.`,
            duration: 4000,
          });
          this.ref.close(child);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          if (!isUnauthorized(err)) this.showRefusal(err);
        },
      });
  }

  private askDelete(): void {
    const child = this.child();
    if (child.lastBureauAdmin) return;
    openConfirmDialog(
      this.dialog,
      childDeleteConfirmation(child, this.watchedChildren),
    ).subscribe((confirmed) => {
      if (!confirmed) return;
      if (this.stale) {
        this.closeStale(this.stale);
        return;
      }
      this.snack.show({
        kind: 'success',
        message: `Compte de ${child.firstName} supprimé.`,
        duration: 4000,
      });
      this.ref.close(true);
    });
  }

  /** The input is kept. */
  private showRefusal(err: unknown): void {
    const stale = staleChildOf(err);
    if (stale) {
      this.closeStale(stale);
      return;
    }
    switch (apiErrorCode(err)) {
      case AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN:
        flagField(this.form.controls.birthDate, 'adult');
        break;
      default:
        this.error.set('Enregistrement impossible, réessayez plus tard.');
    }
  }

  private closeStale(reason: StaleChild): void {
    showStaleChild(this.snack, this.child(), reason);
    this.ref.close(true);
  }

  private watchStale<T>(): MonoTypeOperatorFunction<T> {
    return tap({
      error: (err: unknown) => {
        this.stale = staleChildOf(err) ?? this.stale;
      },
    });
  }
}

/** Opens {@link ChildDialog}; emits its result, `false` if dismissed. */
export function openChildDialog(
  dialog: MatDialog,
  compact: boolean,
  data: ChildDialogData,
): Observable<ChildDialogResult> {
  const config: MatDialogConfig<ChildDialogData> = {
    ...frameDialogConfig(compact, '680px'),
    data,
    autoFocus: 'first-tabbable',
    // Escape / backdrop are handled by the dialog itself (they report `changed`).
    disableClose: true,
  };
  return dialog
    .open<ChildDialog, ChildDialogData, ChildDialogResult>(ChildDialog, config)
    .afterClosed()
    .pipe(map((result) => result ?? false));
}
