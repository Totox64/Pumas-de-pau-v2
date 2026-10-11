import { Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { RouterLink } from '@angular/router';
import { type Crumb, Page } from '../../../shared/page/page';

/**
 * Navigation hub of the **reference data** (US-002): entry point
 * `/referentiel`, protected by `bureau-admin`, linking to the 3 management
 * screens (categories/teams/players). The roster view is reached from the
 * teams screen (one link per team), not from this hub.
 */
@Component({
  selector: 'app-reference-data-home',
  imports: [Page, RouterLink, MatIconModule, MatListModule],
  templateUrl: './reference-data-home.html',
})
export class ReferenceDataHome {
  protected readonly breadcrumb: readonly Crumb[] = [
    { label: 'Bureau admin', link: '/bureau-admin' },
  ];
}
