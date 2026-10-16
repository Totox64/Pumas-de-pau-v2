import { Component, computed, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  OFFICIAL_DIPLOMAS,
  validObtainedDate,
  type DiplomaCode,
  type HeldDiplomaDto,
} from '@pumas/shared-contracts';
import { diplomasByTrack } from './officials-display';

/**
 * Today's club date (`Europe/Paris`), `YYYY-MM-DD`: the date the API validates
 * obtained dates against, whatever the browser's time zone.
 */
function clubToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** A filled obtained date that is not a real, non-future `YYYY-MM-DD` date. */
function invalidDate(value: string | null, today: string): boolean {
  return !!value && validObtainedDate(value, today) === null;
}

/**
 * Diploma checkboxes with their optional obtained date, grouped by track.
 * Shared by the Accounts "Diplômes" dialog and the full account edit dialog.
 * Unchecking a diploma drops it with its date; the emitted list follows the
 * contract order.
 */
@Component({
  selector: 'app-diploma-fields',
  imports: [FormsModule, MatCheckboxModule, MatFormFieldModule, MatInputModule],
  template: `
    @for (group of groups; track group.track) {
      <div
        class="diploma-fields__group"
        role="group"
        [attr.aria-label]="group.label"
      >
        <span class="diploma-fields__track" aria-hidden="true">{{
          group.label
        }}</span>
        @for (d of group.diplomas; track d.code) {
          <div class="diploma-fields__row">
            <mat-checkbox
              class="diploma-fields__check"
              [checked]="isHeld(d.code)"
              (change)="toggle(d.code, $event.checked)"
              [attr.data-code]="d.code"
            >
              <span class="diploma-fields__text">
                <strong>{{ d.short }}</strong>
                <span class="diploma-fields__label">{{ d.label }}</span>
              </span>
            </mat-checkbox>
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
                  (blur)="checkBadInput(d.code, dateInput)"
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
  styles: `
    :host {
      display: flex;
      flex-direction: column;
    }
    .diploma-fields__group {
      display: flex;
      flex-direction: column;
      padding-top: var(--space-3);
    }
    .diploma-fields__track {
      padding-bottom: var(--space-1);
      font-family: var(--font-label);
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--grey-400);
    }
    .diploma-fields__row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1) var(--space-3);
      min-height: 44px;
    }
    .diploma-fields__row + .diploma-fields__row {
      border-top: 1px solid var(--grey-200);
    }
    .diploma-fields__check {
      flex: 1 1 220px;
      min-width: 0;
    }
    /* Fixed code column, wide enough for the longest short code
       (« UC Règles »): every label starts at the same x, in every group. */
    .diploma-fields__text {
      display: grid;
      grid-template-columns: 6rem minmax(0, 1fr);
      column-gap: var(--space-2);
      align-items: baseline;
    }
    .diploma-fields__label {
      color: var(--grey-700);
    }
    .diploma-fields__date {
      flex: 0 0 160px;
      margin-left: auto;
    }
  `,
})
export class DiplomaFields {
  readonly held = model<HeldDiplomaDto[]>([]);
  readonly today = input<string>(clubToday());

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
   * Reads the field's native `validity.badInput` (also on blur: a partial
   * entry in an empty field fires no value change) and records it.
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
