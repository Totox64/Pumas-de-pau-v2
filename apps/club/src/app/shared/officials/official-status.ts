import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { MatchOfficialsSummaryDto } from '@pumas/shared-contracts';
import { MY_STATUS_ICONS, myStatus, myStatusLabel } from './officials-display';

/**
 * Badge of the official's personal status (icon + label, solid background in
 * the semantic colors of the pages-officiels mockup). Shared by the events
 * list, the day card of the Month view (compact) and the consultation dialog
 * for an identical rendering. The optional `qualifier` ("Absent ·
 * Officiel") is added when no post is shown.
 */
@Component({
  selector: 'app-official-status',
  imports: [MatIconModule],
  template: `@if (status(); as s) {
    <mat-icon class="status__icon">{{ icons[s] }}</mat-icon
    ><span class="status__label" [attr.title]="label()">{{ label() }}</span>
  }`,
  styleUrl: './official-status.scss',
  // Without a status, the badge hides itself (no empty shell if a consumer
  // forgets the guard).
  host: {
    '[attr.data-status]': 'status()',
    '[style.display]': "status() ? null : 'none'",
  },
})
export class OfficialStatus {
  readonly officials = input.required<MatchOfficialsSummaryDto>();
  readonly qualifier = input<string | null>(null);

  protected readonly icons = MY_STATUS_ICONS;
  protected readonly status = computed(() => myStatus(this.officials()));
  protected readonly label = computed(() =>
    myStatusLabel(this.officials(), this.qualifier()),
  );
}
