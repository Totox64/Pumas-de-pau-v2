import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import type { PersonNameDto } from '@pumas/shared-contracts';

/**
 * "Mes parents" card of a linked minor's profile (design screen 06): one
 * read-only « Parent » line per linked parent, in the style of the club
 * information card.
 */
@Component({
  selector: 'app-profile-parents',
  imports: [MatCardModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-card data-testid="parents">
      <h2 class="parents__title">
        <mat-icon class="parents__icon" aria-hidden="true"
          >family_restroom</mat-icon
        >
        Mes parents
      </h2>
      <dl class="parents__facts">
        @for (parent of parents(); track $index) {
          <div class="parents__fact">
            <dt>Parent</dt>
            <dd>{{ parent.firstName }} {{ parent.lastName }}</dd>
          </div>
        }
      </dl>
    </mat-card>
  `,
  styles: `
    .parents__title {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0;
      padding: 22px var(--space-6) var(--space-4);
      font-size: 18px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    .parents__icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
      color: var(--pumas-gold-text);
    }

    .parents__facts {
      margin: 0;
    }

    .parents__fact {
      display: grid;
      grid-template-columns: 132px minmax(0, 1fr);
      gap: var(--space-4);
      align-items: baseline;
      padding: 13px var(--space-6);
      border-top: 1px solid var(--grey-50);
    }

    .parents__fact dt {
      font-size: 13px;
      font-weight: 600;
      color: var(--grey-700);
    }

    .parents__fact dd {
      margin: 0;
      font-size: 15px;
    }

    @media (max-width: 959.98px) {
      .parents__title {
        padding: 18px var(--space-4) var(--space-3);
      }

      .parents__fact {
        grid-template-columns: minmax(0, 1fr);
        gap: 3px;
        padding: 11px var(--space-4);
      }
    }
  `,
})
export class ProfileParents {
  readonly parents = input.required<readonly PersonNameDto[]>();
}
