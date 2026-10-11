import { Component } from '@angular/core';

/**
 * Protected demo page, reserved for the `coach` role, wired via
 * `roleGuard('coach')` (US-001). Carries no real business content: it only
 * proves the acceptance criterion "an account with the `coach` role can
 * access the team management screens".
 */
@Component({
  selector: 'app-coach-space',
  template: `<p>
    Espace coach : gestion d'équipe (accès réservé au rôle coach).
  </p>`,
})
export class CoachSpace {}
