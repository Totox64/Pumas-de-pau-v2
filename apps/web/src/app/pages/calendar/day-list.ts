import { Component, computed, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import {
  formatDayTitle,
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
  readonly date = input.required<string>();
  readonly events = input.required<readonly PublicEventDto[]>();
  readonly isToday = input(false);
  readonly loading = input(false);

  readonly openEvent = output<PublicEventDto>();

  protected readonly title = computed(() => formatDayTitle(this.date()));
  protected readonly typeLabel = typeLabel;
  protected readonly timeRange = timeRange;
  protected readonly showTeam = showTeam;
}
