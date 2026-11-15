import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  ReactiveFormsModule,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { map, merge } from 'rxjs';
import {
  DIPLOMA_CODES,
  VALIDITY_YEARS_MAX,
  type DiplomaCode,
  type ValidityYears,
} from '@pumas/shared-contracts';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { OfficialsAdminService } from '../../core/officials/officials-admin.service';
import { diplomasByTrack } from '../../shared/officials/officials-display';

export interface ValidityYearsDialogData {
  readonly validityYears: ValidityYears;
}

/** Closing without a result means the dialog was cancelled. */
export type ValidityYearsDialogResult = {
  readonly validityYears: ValidityYears;
};

/**
 * Reads a typed duration: empty → `null` (no expiry), a whole number from 1
 * to {@link VALIDITY_YEARS_MAX} → that number, anything else → `undefined`
 * (invalid). Parsed by hand from a text field: a native number field reports
 * an unparsable entry (« 4a », « - », « 2e ») as empty, i.e. "no expiry".
 */
function parseYears(raw: string): number | null | undefined {
  const text = raw.trim();
  if (text === '') return null;
  if (!/^\d+$/.test(text)) return undefined;
  const years = Number(text);
  return years >= 1 && years <= VALIDITY_YEARS_MAX ? years : undefined;
}

function wholeYears(control: AbstractControl<string>): ValidationErrors | null {
  return parseYears(control.value) === undefined ? { years: true } : null;
}

/**
 * "Durées de validité" dialog: one validity duration in years per diploma,
 * empty meaning no expiry, saved by a single replacing
 * `PUT /officiels/durees-validite` (DF-011).
 */
@Component({
  selector: 'app-validity-years-dialog',
  imports: [
    ReactiveFormsModule,
    DialogFrame,
    MatFormFieldModule,
    MatInputModule,
    MatTooltipModule,
  ],
  template: `
    <app-dialog-frame
      kicker="Officiels"
      title="Durées de validité"
      [exitAction]="exitAction"
      [primaryAction]="primaryAction()"
      (closeRequested)="close()"
    >
      <div class="vy__content">
        @if (errorMessage()) {
          <p class="vy__error" role="alert">{{ errorMessage() }}</p>
        }
        @for (group of groups; track group.track; let firstGroup = $first) {
          <div class="vy__group" role="group" [attr.aria-label]="group.label">
            <span class="vy__track" aria-hidden="true">{{ group.label }}</span>
            @for (d of group.diplomas; track d.code; let firstRow = $first) {
              <div class="vy__row">
                <!-- Full name on hover / focus, and on tap: Material's touch
                   gestures (long press, touch-action: none) are off so the
                   code stays scrollable on touch screens. -->
                <button
                  type="button"
                  class="vy__short"
                  #tooltip="matTooltip"
                  [matTooltip]="d.label"
                  matTooltipTouchGestures="off"
                  [attr.data-testid]="'diploma-' + d.code"
                  (click)="tooltip.show()"
                >
                  {{ d.short }}
                </button>
                <mat-form-field
                  appearance="outline"
                  subscriptSizing="dynamic"
                  class="vy__years"
                >
                  <input
                    matInput
                    [attr.cdkFocusInitial]="firstGroup && firstRow ? '' : null"
                    type="text"
                    inputmode="numeric"
                    autocomplete="off"
                    [formControl]="controls[d.code]"
                    [errorStateMatcher]="liveErrors"
                    [attr.aria-label]="
                      'Durée de validité ' + d.short + ', ' + d.label
                    "
                    [attr.data-testid]="'years-' + d.code"
                  />
                  <span matTextSuffix class="vy__unit">ans</span>
                  <mat-error
                    >Un nombre entier de 1 à {{ yearsMax }} ans, ou
                    vide.</mat-error
                  >
                </mat-form-field>
              </div>
            }
          </div>
        }
      </div>
    </app-dialog-frame>
  `,
  styleUrl: './validity-years-dialog.scss',
})
export class ValidityYearsDialog {
  private readonly data = inject<ValidityYearsDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<ValidityYearsDialog, ValidityYearsDialogResult>>(
      MatDialogRef,
    );
  private readonly officials = inject(OfficialsAdminService);

  protected readonly groups = diplomasByTrack();
  protected readonly yearsMax = VALIDITY_YEARS_MAX;
  protected readonly controls = Object.fromEntries(
    DIPLOMA_CODES.map((code) => [
      code,
      new FormControl<string>(String(this.data.validityYears[code] ?? ''), {
        nonNullable: true,
        validators: wholeYears,
      }),
    ]),
  ) as Record<DiplomaCode, FormControl<string>>;
  /** Validation on typing, without waiting for the field to be touched. */
  protected readonly liveErrors: ErrorStateMatcher = {
    isErrorState: (control) => !!control?.invalid,
  };
  protected readonly saving = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly exitAction: DialogAction = {
    label: 'Annuler',
    run: () => this.close(),
  };
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: 'Enregistrer',
    testId: 'save',
    disabled: this.saving() || this.hasInvalid(),
    run: () => this.save(),
  }));

  protected close(): void {
    this.ref.close();
  }

  protected invalid(): boolean {
    return DIPLOMA_CODES.some((code) => this.controls[code].invalid);
  }

  /** Signal view of {@link invalid}: the action state follows each keystroke. */
  private readonly hasInvalid = toSignal(
    merge(...DIPLOMA_CODES.map((c) => this.controls[c].statusChanges)).pipe(
      map(() => this.invalid()),
    ),
    { initialValue: this.invalid() },
  );

  protected save(): void {
    if (this.invalid()) return;
    const validityYears = Object.fromEntries(
      DIPLOMA_CODES.map((code) => [
        code,
        parseYears(this.controls[code].value),
      ]),
    ) as ValidityYears;
    this.saving.set(true);
    this.errorMessage.set(null);
    this.officials.updateValidityYears(validityYears).subscribe({
      next: (saved) => this.ref.close({ validityYears: saved }),
      error: () => {
        this.saving.set(false);
        this.errorMessage.set("L'enregistrement a échoué. Réessayez.");
      },
    });
  }
}
