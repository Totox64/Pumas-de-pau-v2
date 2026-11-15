import { Component, computed, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  OFFICIAL_DIPLOMAS,
  clubToday,
  validObtainedDate,
  type DiplomaCode,
  type HeldDiplomaDto,
} from '@pumas/shared-contracts';
import { diplomasByTrack } from './officials-display';

/** A filled obtained date that is not a real, non-future `YYYY-MM-DD` date. */
function invalidDate(value: string | null, today: string): boolean {
  return !!value && validObtainedDate(value, today) === null;
}

/**
 * Diploma checkboxes with their optional obtained date, grouped by track;
 * each row shows the short code, the full name in a tooltip (hover / focus,
 * and tap: Material's touch gestures are off so the code stays scrollable).
 * Shared by the Officials "Diplômes" dialog and the Accounts edit dialog.
 * Unchecking a diploma drops it with its date; the emitted list follows the
 * contract order.
 */
@Component({
  selector: 'app-diploma-fields',
  imports: [
    FormsModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatTooltipModule,
  ],
  template: `
    @for (group of groups; track group.track; let firstGroup = $first) {
      <div
        class="diploma-fields__group"
        role="group"
        [attr.aria-label]="group.label"
      >
        <span class="diploma-fields__track" aria-hidden="true">{{
          group.label
        }}</span>
        @for (d of group.diplomas; track d.code; let firstRow = $first) {
          <div class="diploma-fields__row">
            <mat-checkbox
              [attr.cdkFocusInitial]="
                focusFirst() && firstGroup && firstRow ? '' : null
              "
              [checked]="isHeld(d.code)"
              (change)="toggle(d.code, $event.checked)"
              [aria-label]="d.short + ', ' + d.label"
              [attr.data-code]="d.code"
            />
            <button
              type="button"
              class="diploma-fields__short"
              #tooltip="matTooltip"
              [matTooltip]="d.label"
              matTooltipTouchGestures="off"
              [attr.data-testid]="'diploma-' + d.code"
              (click)="tooltip.show()"
            >
              {{ d.short }}
            </button>
            @if (isHeld(d.code)) {
              <mat-form-field
                appearance="outline"
                subscriptSizing="dynamic"
                class="diploma-fields__date"
              >
                <input
                  #dateInput
                  matInput
                  type="date"
                  [max]="today()"
                  [ngModel]="obtainedAt(d.code) ?? ''"
                  (ngModelChange)="setDate(d.code, $event, dateInput)"
                  (blur)="syncOnBlur(d.code, dateInput)"
                  [errorStateMatcher]="dateErrors[d.code]"
                  [attr.aria-label]="'Date d’obtention ' + d.short"
                  [attr.data-testid]="'date-' + d.code"
                />
                <mat-error>{{
                  badInput().has(d.code)
                    ? 'Date incomplète ou invalide.'
                    : 'La date ne peut pas être dans le futur.'
                }}</mat-error>
              </mat-form-field>
            }
          </div>
        }
      </div>
    }
  `,
  styleUrl: './diploma-fields.scss',
})
export class DiplomaFields {
  readonly held = model<HeldDiplomaDto[]>([]);
  readonly today = input<string>(clubToday());
  /** Marks the first checkbox `cdkFocusInitial` (dialog opening on these fields). */
  readonly focusFirst = input(false);

  /**
   * Checked diplomas whose date field holds an incomplete or invalid entry
   * (native `validity.badInput`): the browser then reports an empty value,
   * which must neither erase the known date nor be saved as "no date".
   */
  protected readonly badInput = signal<ReadonlySet<DiplomaCode>>(new Set());

  /** At least one checked diploma carries a date after `today`, or an unreadable entry. */
  readonly hasInvalidDate = computed<boolean>(
    () =>
      this.badInput().size > 0 ||
      this.held().some((h) => invalidDate(h.obtainedAt, this.today())),
  );

  protected readonly groups = diplomasByTrack();
  protected readonly dateErrors = Object.fromEntries(
    OFFICIAL_DIPLOMAS.map(({ code }): [DiplomaCode, ErrorStateMatcher] => [
      code,
      {
        isErrorState: (control) =>
          this.badInput().has(code) ||
          invalidDate(control?.value ?? null, this.today()),
      },
    ]),
  ) as Record<DiplomaCode, ErrorStateMatcher>;

  protected isHeld(code: DiplomaCode): boolean {
    return this.held().some((h) => h.code === code);
  }

  protected obtainedAt(code: DiplomaCode): string | null {
    return this.held().find((h) => h.code === code)?.obtainedAt ?? null;
  }

  protected toggle(code: DiplomaCode, checked: boolean): void {
    if (checked === this.isHeld(code)) return;
    if (!checked) this.markBadInput(code, false);
    this.emit(
      checked
        ? [...this.held(), { code, obtainedAt: null }]
        : this.held().filter((h) => h.code !== code),
    );
  }

  /** An unreadable entry keeps the known date and is flagged instead. */
  protected setDate(
    code: DiplomaCode,
    value: string,
    field: HTMLInputElement,
  ): void {
    if (this.checkBadInput(code, field)) return;
    this.emit(
      this.held().map((h) =>
        h.code === code ? { code, obtainedAt: value || null } : h,
      ),
    );
  }

  /**
   * On blur, re-reads the field: a partial entry in an empty field fires no
   * value change, and clearing the last segments of a flagged field fires no
   * input event either, so an empty, valid field must clear the held date.
   */
  protected syncOnBlur(code: DiplomaCode, field: HTMLInputElement): void {
    if (this.checkBadInput(code, field)) return;
    if (field.value === '' && this.obtainedAt(code) !== null) {
      this.setDate(code, '', field);
    }
  }

  /**
   * Reads the field's native `validity.badInput` and records it.
   */
  protected checkBadInput(code: DiplomaCode, field: HTMLInputElement): boolean {
    const bad = field.validity.badInput;
    this.markBadInput(code, bad);
    return bad;
  }

  private markBadInput(code: DiplomaCode, bad: boolean): void {
    if (this.badInput().has(code) === bad) return;
    const next = new Set(this.badInput());
    if (bad) next.add(code);
    else next.delete(code);
    this.badInput.set(next);
  }

  /** Emits the list in contract order (`OFFICIAL_DIPLOMAS`), for a stable body. */
  private emit(list: readonly HeldDiplomaDto[]): void {
    this.held.set(
      OFFICIAL_DIPLOMAS.flatMap((d) => list.filter((h) => h.code === d.code)),
    );
  }
}
