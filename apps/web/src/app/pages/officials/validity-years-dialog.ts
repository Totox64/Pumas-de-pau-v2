import { Component, inject, signal } from '@angular/core';
import {
  FormControl,
  ReactiveFormsModule,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  DIPLOMA_CODES,
  VALIDITY_YEARS_MAX,
  type DiplomaCode,
  type ValidityYears,
} from '@pumas/shared-contracts';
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
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTooltipModule,
  ],
  template: `
    <header class="vy__head">
      <div>
        <p class="vy__kicker">Officiels</p>
        <h2 mat-dialog-title class="vy__title">Durées de validité</h2>
      </div>
      <button
        mat-icon-button
        type="button"
        aria-label="Fermer"
        mat-dialog-close
      >
        <mat-icon>close</mat-icon>
      </button>
    </header>
    <mat-dialog-content class="vy__content">
      @if (errorMessage()) {
        <p class="vy__error" role="alert">{{ errorMessage() }}</p>
      }
      @for (group of groups; track group.track) {
        <div class="vy__group" role="group" [attr.aria-label]="group.label">
          <span class="vy__track" aria-hidden="true">{{ group.label }}</span>
          @for (d of group.diplomas; track d.code) {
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
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" mat-dialog-close>Annuler</button>
      <button
        mat-flat-button
        type="button"
        data-testid="save"
        [disabled]="saving() || invalid()"
        (click)="save()"
      >
        Enregistrer
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .vy__head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-4);
      padding: var(--space-6) var(--space-6) var(--space-4);
      border-bottom: 1px solid var(--grey-200);
    }
    .vy__kicker {
      margin: 0 0 var(--space-1);
      font-family: var(--font-label);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--pumas-gold-text);
    }
    .vy__title {
      margin: 0;
      padding: 0;
      white-space: normal;
      line-height: 1.3;
    }
    .vy__title::before {
      display: none;
    }
    .vy__content {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    /* Full-screen dialog (compact): the content grows so the actions reach
       the bottom of the screen. */
    @media (max-width: 959.98px) {
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
      }
      .vy__content {
        flex: 1 1 auto;
        max-height: none;
      }
    }
    .vy__group {
      display: flex;
      flex-direction: column;
      padding-top: var(--space-3);
    }
    .vy__track {
      padding-bottom: var(--space-1);
      font-family: var(--font-label);
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--grey-400);
    }
    /* Code column wide enough for « UC Règles », then the field: full width
       in compact, a fixed width at the end of the row on desktop. */
    .vy__row {
      display: grid;
      grid-template-columns: 6rem minmax(0, 1fr);
      align-items: center;
      column-gap: var(--space-3);
      min-height: 56px;
      padding: var(--space-1) 0;
    }
    .vy__row + .vy__row {
      border-top: 1px solid var(--grey-200);
    }
    .vy__short {
      all: unset;
      justify-self: start;
      font-size: 15px;
      font-weight: 700;
      white-space: nowrap;
      cursor: help;
      text-decoration: underline dotted var(--grey-400);
      text-underline-offset: 4px;
    }
    .vy__short:focus-visible {
      outline: var(--focus-ring);
    }
    /* 44 px field, right-aligned tabular figures next to a discreet unit. */
    .vy__years {
      width: 100%;
      --mat-form-field-container-height: 44px;
      --mat-form-field-container-vertical-padding: 10px;
      --mat-form-field-outlined-container-shape: 8px;
      --mat-form-field-outlined-outline-color: var(--grey-200);
    }
    @media (min-width: 960px) {
      .vy__years {
        width: 180px;
        justify-self: end;
      }
    }
    .vy__years input {
      text-align: right;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .vy__unit {
      padding-left: var(--space-1);
      font-size: 13px;
      color: var(--grey-700);
    }
    .vy__error {
      margin: 0;
      color: var(--mat-sys-error);
    }
  `,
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

  protected invalid(): boolean {
    return DIPLOMA_CODES.some((code) => this.controls[code].invalid);
  }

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
