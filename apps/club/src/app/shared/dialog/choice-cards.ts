import { Component, input, model } from '@angular/core';

export interface ChoiceCard {
  readonly key: string;
  readonly label: string;
  /** Line of explanation under the label; a short label may do without. */
  readonly sub?: string;
}

let nextGroup = 0;

/**
 * Radio cards: a choice shown as cards, each option with its label and an
 * optional line of explanation. Native radios, so keyboard navigation and
 * screen readers come for free.
 */
@Component({
  selector: 'app-choice-cards',
  template: `
    <div
      class="choice-cards"
      role="radiogroup"
      [attr.aria-label]="label()"
      [class.choice-cards--stacked]="stacked()"
    >
      @for (option of options(); track option.key) {
        <label
          class="choice-card"
          [class.choice-card--on]="option.key === value()"
        >
          <input
            type="radio"
            class="choice-card__radio"
            [name]="group"
            [value]="option.key"
            [checked]="option.key === value()"
            [attr.cdkFocusInitial]="
              initialFocus() && option.key === value() ? '' : null
            "
            [disabled]="disabled()"
            (change)="value.set(option.key)"
          />
          <span class="choice-card__text">
            <span class="choice-card__label">{{ option.label }}</span>
            @if (option.sub) {
              <span class="choice-card__sub">{{ option.sub }}</span>
            }
          </span>
        </label>
      }
    </div>
  `,
  styles: `
    .choice-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 10px;
    }
    .choice-cards--stacked {
      grid-template-columns: minmax(0, 1fr);
    }
    .choice-card {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px 14px;
      border: 1.5px solid var(--grey-200);
      border-radius: 3px;
      background: var(--mat-sys-surface);
      cursor: pointer;
    }
    .choice-card--on {
      border-color: var(--black);
      background: var(--pumas-gold-pale);
    }
    .choice-card:has(:focus-visible) {
      outline: 2px solid var(--pumas-gold);
      outline-offset: 2px;
    }
    .choice-card__radio {
      flex: none;
      appearance: none;
      box-sizing: border-box;
      width: 16px;
      height: 16px;
      margin: 2px 0 0;
      border: 1.5px solid var(--black);
      border-radius: 999px;
      background: var(--mat-sys-surface);
    }
    .choice-card__radio:checked {
      border-width: 5px;
    }
    .choice-card__text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .choice-card__label {
      font-size: 14.5px;
      font-weight: 600;
    }
    .choice-card__sub {
      font-size: 12.5px;
      color: var(--grey-700);
    }
  `,
})
export class ChoiceCards {
  readonly options = input.required<readonly ChoiceCard[]>();
  readonly value = model.required<string>();
  readonly label = input<string>();
  readonly stacked = input(false);
  readonly disabled = input(false);
  /** The checked radio takes a dialog's initial focus, as Tab would reach it. */
  readonly initialFocus = input(false);

  protected readonly group = `choice-cards-${nextGroup++}`;
}
