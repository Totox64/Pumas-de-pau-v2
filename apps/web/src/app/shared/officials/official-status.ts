import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { MatchOfficialsSummaryDto } from '@pumas/shared-contracts';
import { MY_STATUS_ICONS, myStatus, myStatusLabel } from './officials-display';

/**
 * Official's personal status chip (icon + label, solid background in the
 * semantic colours of the pages-officiels design). Shared by the events list,
 * the Month view day card (compact) and the consultation dialog for an
 * identical rendering.
 */
@Component({
  selector: 'app-official-status',
  imports: [MatIconModule],
  template: `@if (status(); as s) {
    <mat-icon class="status__icon">{{ icons[s] }}</mat-icon
    >{{ label() }}
  }`,
  styleUrl: './official-status.scss',
  // Without a status, the chip hides itself (no empty shell if a consumer
  // forgets the guard).
  host: {
    '[attr.data-status]': 'status()',
    '[style.display]': "status() ? null : 'none'",
  },
})
export class OfficialStatus {
  readonly officials = input.required<MatchOfficialsSummaryDto>();

  protected readonly icons = MY_STATUS_ICONS;
  protected readonly status = computed(() => myStatus(this.officials()));
  protected readonly label = computed(() => myStatusLabel(this.officials()));
}
