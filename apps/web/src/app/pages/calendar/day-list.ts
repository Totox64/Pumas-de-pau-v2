import { Component, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import {
  formatDayLong,
  typeLabel,
  type PublicEventDto,
} from '@pumas/shared-contracts';
import { showTeam, timeRange } from '../../shared/event-format';

@Component({
  selector: 'app-day-list',
  imports: [MatIcon],
  templateUrl: './day-list.html',
  styleUrl: './day-list.scss',
})
export class DayList {
  readonly date = input.required<string | null>();
  readonly events = input.required<readonly PublicEventDto[]>();

  readonly openEvent = output<PublicEventDto>();

  protected readonly formatDayLong = formatDayLong;
  protected readonly typeLabel = typeLabel;
  protected readonly timeRange = timeRange;
  protected readonly showTeam = showTeam;
}
