import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import {
  MatDialog,
  MatDialogRef,
  type MatDialogConfig,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  AUTH_ERROR_CODES,
  ageAt,
  isMinorAt,
  validBirthDate,
  type ChildDto,
} from '@pumas/shared-contracts';
import { map, type Observable } from 'rxjs';
import { apiErrorCode, isUnauthorized } from '../../core/http/api-error';
import { ChildrenService } from '../../core/profile/children.service';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import { frameDialogConfig } from '../../shared/dialog/dialog-config';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { flagField } from './server-refusal';

/**
 * A minor child's birth date. UX validator; the server stays authoritative
 * (`CHILD_MUST_BE_MINOR` at creation, `MINOR_TO_ADULT_FORBIDDEN` on update).
 */
export function childBirthDateValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  if (!control.value) return null;
  if (validBirthDate(control.value) === null) return { birthDate: true };
  return isMinorAt(control.value) ? null : { adult: true };
}

/** `required` that also rejects whitespace-only input (the server trims). */
export function notBlank(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value.trim() === '' ? { required: true } : null;
}

const LIMIT_MESSAGE = 'Dix enfants au plus par compte.';

/**
 * "Ajouter un enfant" dialog (design screen 02): identity of a minor child,
 * created without access (`POST /profil/enfants`). Closes with the created
 * {@link ChildDto}. A refused date stays on its field and the input is kept.
 */
@Component({
  selector: 'app-child-add-dialog',
  imports: [
    ReactiveFormsModule,
    DialogFrame,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <app-dialog-frame
      kicker="Mes enfants"
      title="Ajouter un enfant"
      meta="Déjà un compte ? Demandez au bureau de le relier au vôtre."
      [closeDisabled]="saving()"
      [exitAction]="exitAction()"
      [primaryAction]="primaryAction()"
      (closeRequested)="cancel()"
    >
      <form
        [formGroup]="form"
        (ngSubmit)="submit()"
        novalidate
        class="child-add"
      >
        @if (error(); as message) {
          <div class="child-add__error" role="alert" data-testid="error">
            {{ message }}
          </div>
        }
        <mat-form-field appearance="outline">
          <mat-label>Prénom</mat-label>
          <input
            matInput
            formControlName="firstName"
            autocomplete="off"
            required
          />
          @if (form.controls.firstName.hasError('required')) {
            <mat-error>Le prénom est obligatoire.</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Nom</mat-label>
          <input
            matInput
            formControlName="lastName"
            autocomplete="off"
            required
          />
          @if (form.controls.lastName.hasError('required')) {
            <mat-error>Le nom est obligatoire.</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Date de naissance</mat-label>
          <input
            matInput
            type="date"
            formControlName="birthDate"
            autocomplete="off"
            required
          />
          @if (age() !== null) {
            <mat-hint>{{ age() }} ans</mat-hint>
          }
          @if (form.controls.birthDate.hasError('required')) {
            <mat-error>La date de naissance est obligatoire.</mat-error>
          } @else if (form.controls.birthDate.hasError('birthDate')) {
            <mat-error>Date invalide : date réelle, non future.</mat-error>
          } @else if (form.controls.birthDate.hasError('adult')) {
            <mat-error>Votre enfant doit avoir moins de 18 ans.</mat-error>
          }
        </mat-form-field>
      </form>
    </app-dialog-frame>
  `,
  styles: `
    .child-add {
      display: flex;
      flex-direction: column;
    }

    .child-add__error {
      margin-bottom: var(--space-4);
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--loss);
      border-radius: var(--radius-card);
      color: var(--loss);
    }

    mat-form-field {
      width: 100%;
    }
  `,
})
export class ChildAddDialog {
  private readonly ref =
    inject<MatDialogRef<ChildAddDialog, ChildDto>>(MatDialogRef);
  private readonly children = inject(ChildrenService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly saving = signal(false);
  /** Refusal without a field of its own. */
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    firstName: ['', [Validators.required, notBlank]],
    lastName: ['', [Validators.required, notBlank]],
    birthDate: ['', [Validators.required, childBirthDateValidator]],
  });

  private readonly birthDate = toSignal(
    this.form.controls.birthDate.valueChanges,
    { initialValue: '' },
  );
  /** Age hint, once the typed date is a valid one. */
  protected readonly age = computed(() => {
    const value = this.birthDate();
    return value && validBirthDate(value) !== null ? ageAt(value) : null;
  });

  protected readonly exitAction = computed<DialogAction>(() => ({
    label: 'Annuler',
    disabled: this.saving(),
    run: () => this.cancel(),
  }));
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: 'Créer le compte',
    testId: 'create-child',
    disabled: this.saving(),
    busy: this.saving(),
    run: () => this.submit(),
  }));

  protected cancel(): void {
    if (!this.saving()) this.ref.close();
  }

  protected submit(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    this.setSaving(true);
    this.error.set(null);
    this.children
      .create({
        firstName: raw.firstName.trim(),
        lastName: raw.lastName.trim(),
        birthDate: raw.birthDate,
      })
      .subscribe({
        next: (child) => {
          this.setSaving(false);
          this.ref.close(child);
        },
        error: (err: unknown) => {
          this.setSaving(false);
          if (!isUnauthorized(err)) this.showRefusal(err);
        },
      });
  }

  /** Nothing was created and the input is kept. */
  private showRefusal(err: unknown): void {
    switch (apiErrorCode(err)) {
      case AUTH_ERROR_CODES.CHILD_MUST_BE_MINOR:
        flagField(this.form.controls.birthDate, 'adult');
        break;
      case AUTH_ERROR_CODES.CHILDREN_LIMIT_REACHED:
        this.error.set(LIMIT_MESSAGE);
        break;
      default:
        this.error.set('Création impossible, réessayez plus tard.');
    }
  }

  /** While the request runs Escape and the backdrop cannot hide a creation. */
  private setSaving(saving: boolean): void {
    this.saving.set(saving);
    this.ref.disableClose = saving;
  }
}

/** Opens {@link ChildAddDialog}; emits the created child, `undefined` if dismissed. */
export function openChildAddDialog(
  dialog: MatDialog,
  compact: boolean,
): Observable<ChildDto | undefined> {
  const config: MatDialogConfig = {
    ...frameDialogConfig(compact, '600px'),
    autoFocus: 'first-tabbable',
  };
  return dialog
    .open<ChildAddDialog, undefined, ChildDto>(ChildAddDialog, config)
    .afterClosed()
    .pipe(map((child) => child ?? undefined));
}
