import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { ticketCountLabel } from './expense-display';

/** Number of tickets of a report; a warning pill when there is none. */
@Component({
  selector: 'app-ticket-count',
  imports: [MatIconModule],
  template: `<mat-icon class="ticket-count__icon">{{
      count() === 0 ? 'warning' : 'attach_file'
    }}</mat-icon
    >{{ count() }}`,
  styleUrl: './ticket-count.scss',
  host: {
    role: 'img',
    '[attr.aria-label]': 'label()',
    '[class.ticket-count--none]': 'count() === 0',
  },
})
export class TicketCount {
  readonly count = input.required<number>();

  protected readonly label = computed(() => ticketCountLabel(this.count()));
}
