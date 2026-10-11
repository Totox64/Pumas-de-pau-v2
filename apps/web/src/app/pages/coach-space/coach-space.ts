import { Component } from '@angular/core';
import { Page } from '../../shared/page/page';

/**
 * Protected demo page, reserved for the `coach` role, wired via
 * `roleGuard('coach')` (US-001). Carries no real business content: it only
 * proves the acceptance criterion "an account with the `coach` role can
 * access the team management screens".
 */
@Component({
  selector: 'app-coach-space',
  template: `
    <app-page kicker="Espace coach" heading="Mon équipe">
      <p pageSummary>
        Espace coach : gestion d'équipe (accès réservé au rôle coach).
      </p>
    </app-page>
  `,
  imports: [Page],
})
export class CoachSpace {}
