import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
  type MatDialogConfig,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  AUTH_ERROR_CODES,
  MIN_PASSWORD_LENGTH,
  type ChildDto,
} from '@pumas/shared-contracts';
import { map, type Observable } from 'rxjs';
import { apiErrorCode, isUnauthorized } from '../../core/http/api-error';
import { ChildrenService } from '../../core/profile/children.service';
import type {
  DialogAction,
  DialogCancelAction,
} from '../../shared/dialog/dialog-action';
import { frameDialogConfig } from '../../shared/dialog/dialog-config';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { PasswordField } from '../../shared/password-field/password-field';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { showStaleChild, staleChildOf } from './child-feedback';
import { flagField } from './server-refusal';

export interface ChildAccessDialogData {
  /** `give`: a first login (email and password); `email`: a new email. */
  readonly mode: 'give' | 'email';
  readonly child: ChildDto;
}

/**
 * Close value: the updated child, or `null` once the child dialog is stale
 * (an adult given access, unlinked or its access changed meanwhile).
 */
export interface ChildAccessResult {
  readonly child: ChildDto | null;
}

/**
 * "Donner l’accès" and "Changer l’email" dialogs of a child (design screen
 * 04), both confirmed with the parent's current password, in a gold-pale
 * inset. Refusals stay on their field and the input is kept; the dialog
 * shows its own messages.
 */
@Component({
  selector: 'app-child-access-dialog',
  imports: [
    ReactiveFormsModule,
    DialogFrame,
    MatFormFieldModule,
    MatInputModule,
    PasswordField,
  ],
  template: `
    <app-dialog-frame
      [kicker]="'Accès de ' + data.child.firstName"
      [title]="title"
      [meta]="meta"
      [closeDisabled]="saving()"
      [cancelAction]="cancelAction()"
      [primaryAction]="primaryAction()"
      (closeRequested)="cancel()"
    >
      <form
        [formGroup]="form"
        (ngSubmit)="submit()"
        novalidate
        class="child-access"
      >
        @if (error(); as message) {
          <div class="child-access__error" role="alert" data-testid="error">
            {{ message }}
          </div>
        }
        <mat-form-field appearance="outline">
          <mat-label>{{ emailLabel }}</mat-label>
          <input
            matInput
            type="email"
            formControlName="email"
            autocomplete="off"
            required
          />
          @if (form.controls.email.hasError('taken')) {
            <mat-error>Cet email est déjà utilisé.</mat-error>
          } @else if (form.controls.email.hasError('required')) {
            <mat-error>L’email est requis.</mat-error>
          } @else if (form.controls.email.hasError('email')) {
            <mat-error>Format d’email invalide.</mat-error>
          }
        </mat-form-field>
        @if (data.mode === 'give') {
          <app-password-field
            [control]="form.controls.password"
            [label]="'Mot de passe de ' + data.child.firstName"
            autocomplete="new-password"
            [hint]="minLengthMessage"
            [errorMessages]="childPasswordErrors"
            testId="password"
          />
        }
        <div class="child-access__reauth">
          <app-password-field
            [control]="form.controls.currentPassword"
            label="Votre mot de passe actuel"
            autocomplete="current-password"
            [errorMessages]="currentPasswordErrors"
            testId="currentPassword"
          />
        </div>
      </form>
    </app-dialog-frame>
  `,
  styles: `
    .child-access {
      display: flex;
      flex-direction: column;
    }

    .child-access__error {
      margin-bottom: var(--space-4);
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--loss);
      border-radius: var(--radius-card);
      color: var(--loss);
    }

    .child-access__reauth {
      padding: var(--space-4) var(--space-4) var(--space-1);
      background: var(--pumas-gold-pale);
      border: 1px solid var(--pumas-gold-light);
      border-radius: var(--radius-card);
    }

    mat-form-field {
      width: 100%;
    }
  `,
})
export class ChildAccessDialog {
  protected readonly data = inject<ChildAccessDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<ChildAccessDialog, ChildAccessResult>>(MatDialogRef);
  private readonly children = inject(ChildrenService);
  private readonly snack = inject(SnackService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly minLengthMessage = `Au moins ${MIN_PASSWORD_LENGTH} caractères.`;
  protected readonly childPasswordErrors = {
    required: 'Le mot de passe est requis.',
    minlength: this.minLengthMessage,
  };
  protected readonly currentPasswordErrors = {
    incorrect: 'Mot de passe actuel incorrect.',
    required: 'Le mot de passe actuel est requis.',
  };
  private readonly give = this.data.mode === 'give';
  private readonly firstName = this.data.child.firstName;

  protected readonly title = this.give
    ? `Donner l’accès à ${this.firstName}`
    : `Changer l’email de ${this.firstName}`;
  protected readonly meta = this.give
    ? undefined
    : `Email actuel : ${this.data.child.email ?? ''}`;
  protected readonly emailLabel = this.give
    ? `Email de ${this.firstName}`
    : `Nouvel email de ${this.firstName}`;

  protected readonly saving = signal(false);
  /** Refusal without a field of its own. */
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: [
      '',
      this.give
        ? [Validators.required, Validators.minLength(MIN_PASSWORD_LENGTH)]
        : [],
    ],
    currentPassword: ['', [Validators.required]],
  });

  private readonly valid = toSignal(
    this.form.statusChanges.pipe(map((status) => status === 'VALID')),
    { initialValue: this.form.valid },
  );

  protected readonly cancelAction = computed<DialogCancelAction>(() => ({
    disabled: this.saving(),
    run: () => this.cancel(),
  }));
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: this.give ? 'Donner l’accès' : 'Changer l’email',
    testId: 'submit-access',
    disabled: !this.valid() || this.saving(),
    busy: this.saving(),
    run: () => this.submit(),
  }));

  protected cancel(): void {
    if (!this.saving()) this.ref.close();
  }

  protected submit(): void {
    if (this.saving() || this.form.invalid) return;
    const raw = this.form.getRawValue();
    const email = raw.email.trim();
    const request: Observable<ChildDto | null> = this.give
      ? this.children.giveAccess(this.data.child.id, {
          email,
          password: raw.password,
          currentPassword: raw.currentPassword,
        })
      : this.children.changeEmail(this.data.child.id, {
          email,
          currentPassword: raw.currentPassword,
        });
    this.setSaving(true);
    this.error.set(null);
    request.subscribe({
      next: (child) => {
        this.setSaving(false);
        this.snack.show({
          kind: 'success',
          message: this.give
            ? `Accès donné à ${this.firstName}.`
            : `Email de ${this.firstName} changé.`,
          duration: 4000,
        });
        this.ref.close({ child });
      },
      error: (err: unknown) => {
        this.setSaving(false);
        if (!isUnauthorized(err)) this.showRefusal(err);
      },
    });
  }

  /**
   * The parent's password is checked first: an email refusal implies a right
   * one. A stale child closes the dialog without a child, so the child dialog
   * closes and the list reloads.
   */
  private showRefusal(err: unknown): void {
    const stale = staleChildOf(err);
    if (stale) {
      showStaleChild(this.snack, this.data.child, stale);
      this.ref.close({ child: null });
      return;
    }
    switch (apiErrorCode(err)) {
      case AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD:
        flagField(this.form.controls.currentPassword, 'incorrect');
        break;
      case AUTH_ERROR_CODES.EMAIL_ALREADY_USED:
        flagField(this.form.controls.email, 'taken');
        break;
      default:
        this.error.set('Enregistrement impossible, réessayez plus tard.');
    }
  }

  /** While the request runs Escape and the backdrop cannot hide its outcome. */
  private setSaving(saving: boolean): void {
    this.saving.set(saving);
    this.ref.disableClose = saving;
  }
}

/** Opens {@link ChildAccessDialog}; emits its result, `undefined` if dismissed. */
export function openChildAccessDialog(
  dialog: MatDialog,
  compact: boolean,
  data: ChildAccessDialogData,
): Observable<ChildAccessResult | undefined> {
  const config: MatDialogConfig<ChildAccessDialogData> = {
    ...frameDialogConfig(compact, '500px'),
    data,
    autoFocus: 'first-tabbable',
  };
  return dialog
    .open<ChildAccessDialog, ChildAccessDialogData, ChildAccessResult>(
      ChildAccessDialog,
      config,
    )
    .afterClosed()
    .pipe(map((result) => result ?? undefined));
}
