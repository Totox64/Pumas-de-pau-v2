import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import {
  attendanceStatus,
  type EventAttendanceSummaryDto,
} from '@pumas/shared-contracts';
import { MY_STATUS_ICONS } from '../officials/officials-display';
import { ATTENDANCE_STATUS_LABELS } from './attendance-display';

/**
 * Badge of the caller's attendance status (icon + label), in the semantic
 * colors shared with the officials badge. Hides itself without a status.
 */
@Component({
  selector: 'app-attendance-status',
  imports: [MatIconModule],
  template: `@if (status(); as s) {
    <mat-icon class="status__icon">{{ icons[s] }}</mat-icon
    >{{ labels[s] }}
  }`,
  styleUrl: './attendance-status.scss',
  host: {
    '[attr.data-status]': 'status()',
    '[style.display]': "status() ? null : 'none'",
  },
})
export class AttendanceStatus {
  readonly summary = input.required<EventAttendanceSummaryDto | null>();

  protected readonly icons = MY_STATUS_ICONS;
  protected readonly labels = ATTENDANCE_STATUS_LABELS;
  protected readonly status = computed(() => attendanceStatus(this.summary()));
}
