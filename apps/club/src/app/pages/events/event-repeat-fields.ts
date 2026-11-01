import { Component, computed, effect, input, model } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  seriesDates,
  seriesUntilMax,
  validLocalDate,
  weekdayOf,
} from '@pumas/shared-contracts';
import { formatDayMonthYear, formatDayShortYear } from './calendar';

/** Monday first; `value` is coded like `getUTCDay()`. */
const WEEK = [
  { value: 1, short: 'L', name: 'Lundi' },
  { value: 2, short: 'M', name: 'Mardi' },
  { value: 3, short: 'M', name: 'Mercredi' },
  { value: 4, short: 'J', name: 'Jeudi' },
  { value: 5, short: 'V', name: 'Vendredi' },
  { value: 6, short: 'S', name: 'Samedi' },
  { value: 0, short: 'D', name: 'Dimanche' },
] as const;

/**
 * "Repeat every week" block of the event dialog (DF-015): checked days, end date
 * and live count of the sessions, recomputed with the helper the API writes with.
 */
@Component({
  selector: 'app-event-repeat-fields',
  imports: [MatCheckboxModule],
  template: `
    <mat-checkbox [checked]="repeat()" (change)="toggleRepeat($event.checked)">
      <span class="repeat__title">Répéter chaque semaine</span>
      <span class="repeat__sub"
        >Mêmes horaires, même lieu, jusqu'à une date de fin.</span
      >
    </mat-checkbox>
    @if (repeat()) {
      <div class="repeat__fields">
        <div class="repeat__field">
          <span class="repeat__label" id="repeat-days">Jours *</span>
          <div class="repeat__days" role="group" aria-labelledby="repeat-days">
            @for (day of week; track day.value) {
              <button
                type="button"
                class="repeat__day"
                [class.repeat__day--on]="isChecked(day.value)"
                [attr.aria-label]="day.name"
                [attr.aria-pressed]="isChecked(day.value)"
                [title]="day.name"
                (click)="toggleDay(day.value)"
              >
                {{ day.short }}
              </button>
            }
          </div>
        </div>
        <div class="repeat__end">
          <div class="repeat__field repeat__until">
            <label class="repeat__label" for="repeat-until">Jusqu'au *</label>
            <input
              id="repeat-until"
              class="repeat__date"
              type="date"
              [class.repeat__date--error]="tooLong()"
              [min]="startDate()"
              [value]="until()"
              (input)="until.set($any($event.target).value)"
            />
            <span class="repeat__help">12 mois au plus après le début.</span>
          </div>
          @if (tooLong()) {
            <div
              class="repeat__count repeat__count--error"
              data-testid="series-count"
              role="status"
            >
              <span class="repeat__count-title">Série trop longue</span>
              <span class="repeat__count-text"
                >La date de fin doit tomber au plus tard le
                {{ maxLabel() }}.</span
              >
            </div>
          } @else if (validUntil()) {
            @if (dates().length > 0) {
              <div
                class="repeat__count"
                data-testid="series-count"
                role="status"
              >
                <span class="repeat__count-line">
                  <span class="repeat__number">{{ dates().length }}</span>
                  <strong>{{
                    dates().length > 1 ? 'séances' : 'séance'
                  }}</strong>
                </span>
                <span class="repeat__count-text"
                  >du {{ firstLabel() }} au {{ lastLabel() }}</span
                >
              </div>
            } @else {
              <div
                class="repeat__count repeat__count--none"
                data-testid="series-count"
                role="status"
              >
                <span class="repeat__number">0</span>
                <span class="repeat__count-text"
                  >Aucun jour coché ne tombe dans cette période.</span
                >
              </div>
            }
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      padding-top: var(--space-4);
      border-top: 1px solid var(--grey-200);
    }
    .repeat__title {
      display: block;
      font-size: 15px;
      font-weight: 600;
    }
    .repeat__sub,
    .repeat__help {
      display: block;
      font-size: 12.5px;
      color: var(--grey-700);
    }
    .repeat__fields {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      padding-left: 34px;
    }
    .repeat__field {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    .repeat__label {
      font-size: 13px;
      font-weight: 600;
      color: var(--grey-700);
    }
    .repeat__days {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .repeat__day {
      width: 44px;
      height: 44px;
      border: 1px solid var(--grey-200);
      border-radius: 3px;
      background: var(--mat-sys-surface);
      color: var(--grey-700);
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .repeat__day--on {
      border-color: var(--black);
      background: var(--black);
      color: var(--white);
    }
    .repeat__day:focus-visible {
      outline: 2px solid var(--pumas-gold);
      outline-offset: 2px;
    }
    .repeat__end {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--space-4);
    }
    .repeat__until {
      flex: 0 0 200px;
    }
    .repeat__date {
      padding: 11px 12px;
      border: 1px solid var(--grey-200);
      border-radius: 2px;
      background: var(--mat-sys-surface);
      color: var(--mat-sys-on-surface);
      font: inherit;
      font-size: 15px;
    }
    .repeat__date--error {
      border-color: var(--loss);
    }
    .repeat__count {
      flex: 1 1 220px;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 12px 16px;
      border: 1px solid var(--pumas-gold-light);
      border-radius: 4px;
      background: var(--pumas-gold-pale);
    }
    .repeat__count--none {
      border-color: var(--grey-200);
      background: var(--grey-50);
    }
    .repeat__count--none .repeat__number {
      color: var(--grey-400);
    }
    .repeat__count--error {
      border: 1.5px solid var(--loss);
      background: transparent;
    }
    .repeat__count-line {
      display: flex;
      align-items: baseline;
      gap: var(--space-2);
    }
    .repeat__number {
      font-size: 30px;
      font-weight: 700;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
    }
    .repeat__count-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--loss);
    }
    .repeat__count-text {
      font-size: 13px;
      color: var(--grey-700);
    }
    @media (max-width: 520px) {
      .repeat__fields {
        padding-left: 0;
      }
    }
  `,
})
export class EventRepeatFields {
  /** Date of the first day of the series (`YYYY-MM-DD`). */
  readonly startDate = input.required<string>();
  readonly repeat = model.required<boolean>();
  readonly weekdays = model.required<readonly number[]>();
  /** End date as typed (`YYYY-MM-DD`), empty until entered. */
  readonly until = model.required<string>();

  /**
   * The preselected day follows the start date until a day is touched. Held by
   * the parent, like `weekdays`: this block is destroyed for a match.
   */
  readonly daysFollowStart = model(false);

  protected readonly week = WEEK;
  protected readonly validUntil = computed(() => validLocalDate(this.until()));
  private readonly maxDate = computed(() => seriesUntilMax(this.startDate()));
  protected readonly tooLong = computed(() => {
    const until = this.validUntil();
    return until !== null && until > this.maxDate();
  });
  protected readonly maxLabel = computed(() =>
    formatDayMonthYear(this.maxDate()),
  );
  protected readonly dates = computed(() => {
    const until = this.validUntil();
    return until && !this.tooLong()
      ? seriesDates(this.startDate(), until, this.weekdays())
      : [];
  });
  protected readonly firstLabel = computed(() =>
    formatDayShortYear(this.dates()[0] ?? this.startDate()),
  );
  protected readonly lastLabel = computed(() =>
    formatDayShortYear(
      this.dates()[this.dates().length - 1] ?? this.startDate(),
    ),
  );

  constructor() {
    effect(() => {
      if (this.daysFollowStart())
        this.weekdays.set([weekdayOf(this.startDate())]);
    });
  }

  protected isChecked(day: number): boolean {
    return this.weekdays().includes(day);
  }

  protected toggleDay(day: number): void {
    this.daysFollowStart.set(false);
    this.weekdays.update((days) =>
      days.includes(day) ? days.filter((d) => d !== day) : [...days, day],
    );
  }

  /** Activating selects the start day, unless days were already chosen. */
  protected toggleRepeat(checked: boolean): void {
    this.repeat.set(checked);
    if (checked && this.weekdays().length === 0) {
      this.daysFollowStart.set(true);
      this.weekdays.set([weekdayOf(this.startDate())]);
    }
  }
}
