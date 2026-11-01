import {
  Component,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import {
  clubNow,
  clubToday,
  publicEventsWindow,
  typeLabel,
} from '@pumas/shared-contracts';
import { PublicEventsApi } from '../../core/api/public-events-api';
import { formatPeriod, groupByDay, type DayGroup } from './week-days';
import { showTeam, timeRange } from '../../shared/event-format';

type WeekState =
  | { kind: 'loading' }
  | { kind: 'ok'; days: readonly DayGroup[]; period: string }
  | { kind: 'empty'; period: string }
  | { kind: 'error'; period: string };

const SCROLL_STEP = 280;
const SKELETONS = [1, 2, 3, 4, 5];

@Component({
  selector: 'app-week-section',
  imports: [MatIcon, MatIconButton, RouterLink],
  templateUrl: './week-section.html',
  styleUrl: './week-section.scss',
})
export class WeekSection {
  protected readonly state = signal<WeekState>({ kind: 'loading' });
  protected readonly skeletons = SKELETONS;
  protected readonly typeLabel = typeLabel;
  protected readonly timeRange = timeRange;
  protected readonly showTeam = showTeam;
  protected readonly overflowing = signal(false);
  private readonly track = viewChild<ElementRef<HTMLElement>>('track');

  constructor() {
    effect((onCleanup) => {
      const track = this.track()?.nativeElement;
      if (!track) return;
      // Both widths are rounded: 1 px of difference may be nothing to scroll.
      const observer = new ResizeObserver(() =>
        this.overflowing.set(track.scrollWidth - track.clientWidth > 1),
      );
      observer.observe(track);
      onCleanup(() => observer.disconnect());
    });

    inject(PublicEventsApi)
      .thisWeek()
      .subscribe({
        next: ({ events, from, to }) => {
          const period = formatPeriod(from, to);
          this.state.set(
            events.length
              ? { kind: 'ok', days: groupByDay(events, clubToday()), period }
              : { kind: 'empty', period },
          );
        },
        error: () => {
          const window = publicEventsWindow(clubNow());
          this.state.set({
            kind: 'error',
            period: formatPeriod(window.from, window.to),
          });
        },
      });
  }

  protected scrollTrack(direction: -1 | 1): void {
    this.track()?.nativeElement.scrollBy({
      left: direction * SCROLL_STEP,
      behavior: 'smooth',
    });
  }
}
