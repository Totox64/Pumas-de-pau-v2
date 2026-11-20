import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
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
import {
  AUTH_ERROR_CODES,
  type ChildDto,
  type PersonNameDto,
} from '@pumas/shared-contracts';
import { map, tap, type MonoTypeOperatorFunction, type Observable } from 'rxjs';
import { apiErrorCode, isUnauthorized } from '../../core/http/api-error';
import { ChildrenService } from '../../core/profile/children.service';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import { frameDialogConfig } from '../../shared/dialog/dialog-config';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { formatIsoDate } from '../../shared/officials/officials-display';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { openChildAccessDialog } from './child-access-dialog';
import { childBirthDateValidator, notBlank } from './child-add-dialog';
import {
  childAccessRemovalConfirmation,
  childDeleteConfirmation,
} from './child-confirmations';
import { flagField } from './server-refusal';

export interface ChildDialogData {
  readonly child: ChildDto;
  /** The signed-in parent, first of the "Parents" zone. */
  readonly parent: PersonNameDto;
}

const UNLINKED_MESSAGE = 'Ce compte n’est plus relié au vôtre.';

/**
 * "Compte de mon enfant" dialog (design screens 03 and 10). A minor: editable
 * identity (one « Enregistrer »), access zone (each action in its own dialog),
 * read-only club information and parents, deletion in the menu. An adult
 * without access: name and birth date, « Donner l’accès » only.
 *
 * The child lives in a signal updated by each access action; the dialog
 * closes with `true` once anything changed on the server, so the list
 * reloads. A child no longer linked (`USER_NOT_FOUND`, on any action) closes
 * it the same way.
 */
@Component({
  selector: 'app-child-dialog',
  imports: [
    ReactiveFormsModule,
    DialogFrame,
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
    inject<MatDialogRef<ChildDialog, boolean>>(MatDialogRef);
  private readonly children = inject(ChildrenService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);
  private readonly fb = inject(NonNullableFormBuilder);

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
  /** A confirmation's request was refused with `USER_NOT_FOUND`. */
  private unlinked = false;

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
  });

  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  private readonly valid = toSignal(
    this.form.statusChanges.pipe(map((status) => status === 'VALID')),
    { initialValue: this.form.valid },
  );
  /** A field differs from the child's identity. */
  private readonly edited = computed(() => {
    const value = this.value();
    const child = this.child();
    return (
      value.firstName?.trim() !== child.firstName ||
      value.lastName?.trim() !== child.lastName ||
      value.birthDate !== child.birthDate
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
    return child.lastBureauAdmin
      ? `${child.firstName} est le dernier bureau admin du club.`
      : null;
  });

  protected readonly exitAction = computed<DialogAction>(() => ({
    label: this.child().minor ? 'Annuler' : 'Fermer',
    testId: 'cancel',
    disabled: this.saving(),
    run: () => this.cancel(),
  }));
  protected readonly primaryAction = computed<DialogAction>(() =>
    this.child().minor
      ? {
          label: 'Enregistrer',
          testId: 'save',
          disabled: !this.edited() || !this.valid() || this.saving(),
          busy: this.saving(),
          run: () => this.save(),
        }
      : {
          label: 'Donner l’accès',
          testId: 'give-access',
          icon: 'key',
          run: () => this.openAccess('give'),
        },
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
      : [],
  );

  /** The service, watched for a confirmation's `USER_NOT_FOUND`. */
  private readonly watchedChildren: Pick<
    ChildrenService,
    'remove' | 'removeAccess'
  > = {
    remove: (id) => this.children.remove(id).pipe(this.watchUnlinked()),
    removeAccess: (id, body) =>
      this.children.removeAccess(id, body).pipe(this.watchUnlinked()),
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
      if (this.unlinked) {
        this.closeUnlinked();
        return;
      }
      this.snack.show({
        kind: 'success',
        message: `Accès de ${child.firstName} retiré.`,
        duration: 4000,
      });
    });
  }

  protected save(): void {
    if (this.saving() || !this.edited() || this.form.invalid) return;
    const raw = this.form.getRawValue();
    this.setSaving(true);
    this.error.set(null);
    this.children
      .update(this.child().id, {
        firstName: raw.firstName.trim(),
        lastName: raw.lastName.trim(),
        birthDate: raw.birthDate,
      })
      .subscribe({
        next: (child) => {
          this.setSaving(false);
          this.child.set(child);
          this.snack.show({
            kind: 'success',
            message: `Compte de ${child.firstName} enregistré.`,
            duration: 4000,
          });
          this.ref.close(true);
        },
        error: (err: unknown) => {
          this.setSaving(false);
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
      if (this.unlinked) {
        this.closeUnlinked();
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
    switch (apiErrorCode(err)) {
      case AUTH_ERROR_CODES.USER_NOT_FOUND:
        this.closeUnlinked();
        break;
      case AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN:
        flagField(this.form.controls.birthDate, 'adult');
        break;
      default:
        this.error.set('Enregistrement impossible, réessayez plus tard.');
    }
  }

  private closeUnlinked(): void {
    this.snack.show({
      kind: 'error',
      message: UNLINKED_MESSAGE,
      closable: true,
      duration: 8000,
    });
    this.ref.close(true);
  }

  private watchUnlinked<T>(): MonoTypeOperatorFunction<T> {
    return tap({
      error: (err: unknown) => {
        if (apiErrorCode(err) === AUTH_ERROR_CODES.USER_NOT_FOUND) {
          this.unlinked = true;
        }
      },
    });
  }

  /** While the request runs Escape and the backdrop cannot hide its outcome. */
  private setSaving(saving: boolean): void {
    this.saving.set(saving);
    this.ref.disableClose = saving;
  }
}

/** Opens {@link ChildDialog}; emits `true` if the list of children changed. */
export function openChildDialog(
  dialog: MatDialog,
  compact: boolean,
  data: ChildDialogData,
): Observable<boolean> {
  const config: MatDialogConfig<ChildDialogData> = {
    ...frameDialogConfig(compact, '680px'),
    data,
    autoFocus: 'first-tabbable',
  };
  return dialog
    .open<ChildDialog, ChildDialogData, boolean>(ChildDialog, config)
    .afterClosed()
    .pipe(map((changed) => changed === true));
}
