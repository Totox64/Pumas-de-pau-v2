import { Component } from '@angular/core';
import { NavCard } from '../../../shared/nav-card/nav-card';
import { type Crumb, Page } from '../../../shared/page/page';

/**
 * Navigation hub of the **reference data** (US-002): entry point
 * `/referentiel`, protected by `bureau-admin`, linking to the 3 management
 * screens (categories/teams/players) with the same card pattern as the
 * bureau admin hub. The roster view is reached from the teams screen (one
 * link per team), not from this hub.
 */
@Component({
  selector: 'app-reference-data-home',
  imports: [NavCard, Page],
  templateUrl: './reference-data-home.html',
  styleUrl: './reference-data-home.scss',
})
export class ReferenceDataHome {
  protected readonly breadcrumb: readonly Crumb[] = [
    { label: 'Bureau admin', link: '/bureau-admin' },
  ];
}
