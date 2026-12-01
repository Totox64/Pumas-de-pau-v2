import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { ExpenseState } from '@pumas/shared-contracts';
import { EXPENSE_STATE_LABELS } from './expense-display';

const ICONS: Readonly<Record<ExpenseState, string>> = {
  unpaid: 'schedule',
  paid: 'check',
};

/** Paid / unpaid pill, in the semantic colors of the status pills. */
@Component({
  selector: 'app-expense-state',
  imports: [MatIconModule],
  template: `<mat-icon class="status__icon">{{ icons[state()] }}</mat-icon
    ><span class="status__label">{{ labels[state()] }}</span>`,
  styleUrl: './expense-state.scss',
  host: {
    '[attr.data-status]': "state() === 'paid' ? 'present' : 'to-answer'",
  },
})
export class ExpenseStatePill {
  readonly state = input.required<ExpenseState>();

  protected readonly icons = ICONS;
  protected readonly labels = EXPENSE_STATE_LABELS;
}
