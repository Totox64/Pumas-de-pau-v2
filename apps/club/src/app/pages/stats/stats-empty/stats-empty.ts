import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Page } from '../../../shared/page/page';

/** `/stats` without any destination. */
@Component({
  selector: 'app-stats-empty',
  imports: [Page],
  template: `
    <app-page heading="Stats">
      <div class="stats-empty"><strong>Aucune statistique</strong></div>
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
export class StatsEmpty {}
