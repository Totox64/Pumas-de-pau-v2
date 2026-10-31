import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import {
  dateOf,
  formatDayFull,
  typeLabel,
  type PublicEventDto,
} from '@pumas/shared-contracts';
import { timeRange } from '../../shared/event-format';

@Component({
  selector: 'app-event-detail-dialog',
  imports: [MatDialogModule, MatButton, MatIcon],
  templateUrl: './event-detail-dialog.html',
  styleUrl: './event-detail-dialog.scss',
})
export class EventDetailDialog {
  protected readonly event = inject<PublicEventDto>(MAT_DIALOG_DATA);
  protected readonly typeLabel = typeLabel;
  protected readonly when = `${formatDayFull(dateOf(this.event.startsAt))} · ${timeRange(this.event.startsAt, this.event.endsAt)}`;
}
