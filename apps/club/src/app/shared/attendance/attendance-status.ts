import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import {
  attendanceStatus,
  type EventAttendanceSummaryDto,
} from '@pumas/shared-contracts';
import { MY_STATUS_ICONS } from '../officials/officials-display';
import { attendanceStatusLabel } from './attendance-display';

/**
 * Badge of the caller's attendance status (icon + label), in the semantic
 * colors shared with the officials badge. Hides itself without a status. With
 * a `qualifier` (the event also carries an officials badge for the reader),
 * the badge shows only the player ("Joueur", a child's first name, capped
 * width); the full label ("Présent · Joueur") stays in `title` and in a
 * visually hidden text.
 */
@Component({
  selector: 'app-attendance-status',
  imports: [MatIconModule],
  template: `@if (status(); as s) {
    <mat-icon class="status__icon">{{ icons[s] }}</mat-icon
    ><span
      class="status__label"
      [attr.title]="label()"
      [attr.aria-hidden]="shortLabel() ? 'true' : null"
      >{{ shortLabel() ?? label() }}</span
    >
    @if (shortLabel()) {
      <span class="status__sr">{{ label() }}</span>
    }
  }`,
  styleUrl: './attendance-status.scss',
  host: {
    '[attr.data-status]': 'status()',
    '[style.display]': "status() ? null : 'none'",
    '[class.status--short]': 'shortLabel() !== null',
  },
})
export class AttendanceStatus {
  readonly summary = input.required<EventAttendanceSummaryDto | null>();
  readonly qualifier = input<string | null>(null);

  protected readonly icons = MY_STATUS_ICONS;
  protected readonly status = computed(() => attendanceStatus(this.summary()));
  protected readonly label = computed(() => {
    const status = this.status();
    return status ? attendanceStatusLabel(status, this.qualifier()) : null;
  });
  protected readonly shortLabel = computed(() =>
    this.status() ? this.qualifier() || null : null,
  );
}
