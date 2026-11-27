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
 * colors shared with the officials badge. Hides itself without a status. The
 * optional `qualifier` names the player ("Présent · Joueur") when the event
 * also carries an officials badge for the reader.
 */
@Component({
  selector: 'app-attendance-status',
  imports: [MatIconModule],
  template: `@if (status(); as s) {
    <mat-icon class="status__icon">{{ icons[s] }}</mat-icon
    ><span class="status__label" [attr.title]="label()">{{ label() }}</span>
  }`,
  styleUrl: './attendance-status.scss',
  host: {
    '[attr.data-status]': 'status()',
    '[style.display]': "status() ? null : 'none'",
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
}
