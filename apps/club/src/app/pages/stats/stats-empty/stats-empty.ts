import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { catchError, map, of } from 'rxjs';
import { StatsService } from '../../../core/stats/stats.service';
import { Page } from '../../../shared/page/page';

/** `/stats` without any destination, or when the destinations request failed. */
@Component({
  selector: 'app-stats-empty',
  imports: [Page, MatIconModule],
  template: `
    <app-page heading="Stats">
      @if (unavailable()) {
        <div class="stats-empty">
          <mat-icon aria-hidden="true">cloud_off</mat-icon>
          <strong>Statistiques indisponibles</strong>
        </div>
      } @else {
        <div class="stats-empty"><strong>Aucune statistique</strong></div>
      }
    </app-page>
  `,
  styles: `
    .stats-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 36px 28px;
      background: var(--white);
      border: 1px solid var(--grey-200);
      border-radius: var(--radius-card);
      color: var(--grey-700);
      strong {
        font-size: 16px;
        color: var(--ink);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsEmpty {
  protected readonly unavailable = toSignal(
    inject(StatsService)
      .destinations()
      .pipe(
        map(() => false),
        catchError(() => of(true)),
      ),
    { initialValue: false },
  );
}
