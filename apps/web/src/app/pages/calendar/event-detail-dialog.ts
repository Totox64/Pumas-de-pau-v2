import { Component, inject, ViewEncapsulation } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogClose,
  type MatDialogConfig,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import {
  dateOf,
  formatDayPhrase,
  typeLabel,
  type PublicEventDto,
} from '@pumas/shared-contracts';
import { timeRange } from '../../shared/event-format';

const TITLE_ID = 'event-detail-title';
const PANEL_CLASS = 'event-detail-panel';

/** Centred dialog, or bottom sheet in the compact layout. */
export function eventDetailDialogConfig(
  event: PublicEventDto,
  compact: boolean,
): MatDialogConfig<PublicEventDto> {
  const shared = {
    data: event,
    ariaLabelledBy: TITLE_ID,
    backdropClass: 'event-detail-backdrop',
  };
  return compact
    ? {
        ...shared,
        width: '100%',
        maxWidth: '100%',
        position: { bottom: '0' },
        panelClass: [PANEL_CLASS, `${PANEL_CLASS}--sheet`],
      }
    : {
        ...shared,
        width: '480px',
        maxWidth: 'calc(100vw - 32px)',
        panelClass: PANEL_CLASS,
      };
}

/**
 * `ViewEncapsulation.None` (DT-022): the panel and its backdrop live in the
 * overlay, out of reach of emulated encapsulation; everything is prefixed.
 */
@Component({
  selector: 'app-event-detail-dialog',
  imports: [MatDialogClose, MatIcon, MatIconButton],
  templateUrl: './event-detail-dialog.html',
  styleUrl: './event-detail-dialog.scss',
  encapsulation: ViewEncapsulation.None,
})
export class EventDetailDialog {
  protected readonly event = inject<PublicEventDto>(MAT_DIALOG_DATA);
  protected readonly titleId = TITLE_ID;
  protected readonly typeLabel = typeLabel;
  protected readonly when = `${formatDayPhrase(dateOf(this.event.startsAt))} · ${timeRange(this.event.startsAt, this.event.endsAt)}`;
}
