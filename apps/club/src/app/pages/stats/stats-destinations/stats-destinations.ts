import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import type { StatsDestinationDto } from '@pumas/shared-contracts';
import { catchError, of } from 'rxjs';
import { StatsService } from '../../../core/stats/stats.service';

/**
 * Row of destination chips ("Moi", children, teams) switching between the
 * stats pages. Renders nothing with fewer than two destinations.
 */
@Component({
  selector: 'app-stats-destinations',
  imports: [RouterLink, MatIconModule],
  template: `
    @if (items().length > 1) {
      <div class="destinations">
        <div
          class="destinations__row"
          role="group"
          aria-label="Stats affichées"
        >
          @for (item of items(); track item.key) {
            <a
              class="destinations__chip"
              [routerLink]="item.commands"
              [attr.aria-current]="item.key === active() ? 'page' : null"
            >
              <mat-icon aria-hidden="true">{{ item.icon }}</mat-icon>
              {{ item.label }}
            </a>
          }
        </div>
      </div>
    }
  `,
  styleUrl: './stats-destinations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsDestinations {
  /** `'self'`, `'child:<id>'` or `'team:<id>'`. */
  readonly active = input<string | null>(null);

  /** A failed request means no destinations: the row stays hidden. */
  private readonly destinations = toSignal(
    inject(StatsService)
      .destinations()
      .pipe(catchError(() => of([] as StatsDestinationDto[]))),
    { initialValue: [] as StatsDestinationDto[] },
  );

  protected readonly items = computed(() =>
    this.destinations().map((destination) => ({
      key:
        destination.kind === 'self'
          ? 'self'
          : `${destination.kind}:${destination.id}`,
      label: destination.kind === 'self' ? 'Moi' : destination.label,
      icon: destination.kind === 'team' ? 'groups' : 'person',
      commands:
        destination.kind === 'team'
          ? ['/stats/equipe', destination.id]
          : ['/stats/joueur', destination.id],
    })),
  );
}
